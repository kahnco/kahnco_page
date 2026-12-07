import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import { getBytes, getMetadata, ref } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, emailKey, isUsableEmailKey, mediaFilePath } from "../model";
import {
  ALL_PROJECTS,
  asAdmin,
  ASK_ITEM,
  CLIENT_A,
  CLIENT_B,
  createEnv,
  dbAs,
  dbNoEmail,
  INVITED,
  MEDIA_FILE,
  MEDIA_ID,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  seedFirestore,
  seedStorage,
  storageAs,
  STRANGER,
  type Who,
} from "./helpers";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
  await seedStorage(env);
});
beforeEach(async () => {
  await seedFirestore(env);
});
afterAll(async () => {
  await env.clearStorage();
  await env.cleanup();
});

const P = COLLECTIONS.projects;
const file = (pid: string) => mediaFilePath(pid, MEDIA_FILE);

function myProjects(db: Firestore, email: string, clientId: string) {
  return query(
    collection(db, P),
    where("memberEmails", "array-contains", email),
    where("clientId", "==", clientId),
  );
}

async function ids(q: ReturnType<typeof myProjects>) {
  return (await getDocs(q)).docs.map((d) => d.id).sort();
}

/** 이 사람은 Firestore 와 Storage 어디에서도 아무것도 얻지 못한다. */
async function expectNothing(who: Who, askAs: { email: string; clientId: string }) {
  const db = dbAs(env, who);
  // 자기 이메일이 등록되어 있는지조차 알 수 없다.
  await assertFails(getDoc(doc(db, COLLECTIONS.people, emailKey(who.email))));
  await assertFails(getDoc(doc(db, COLLECTIONS.people, who.email)));
  await assertFails(getDoc(doc(db, COLLECTIONS.people, askAs.email)));
  await assertFails(getDocs(collection(db, COLLECTIONS.people)));
  await assertFails(getDocs(myProjects(db, askAs.email, askAs.clientId)));
  await assertFails(getDocs(myProjects(db, emailKey(who.email), askAs.clientId)));
  await assertFails(getDocs(collection(db, P)));
  for (const pid of ALL_PROJECTS) {
    await assertFails(getDoc(doc(db, P, pid)));
    await assertFails(getDocs(collection(db, P, pid, "items")));
    await assertFails(getDocs(collection(db, P, pid, "answers")));
    await assertFails(getDoc(doc(db, P, pid, "media", MEDIA_ID)));
    await assertFails(
      addDoc(collection(db, P, pid, "answers"), {
        itemId: ASK_ITEM,
        choice: "30분 간격",
        memo: "",
        byUid: who.uid,
        byEmail: emailKey(who.email),
        byName: "아무개",
        at: serverTimestamp(),
      }),
    );
    await assertFails(
      addDoc(collection(db, P, pid, "events"), { type: "view", byUid: who.uid, at: serverTimestamp() }),
    );
  }
  const storage = storageAs(env, who);
  for (const pid of ALL_PROJECTS) {
    await assertFails(getBytes(ref(storage, file(pid))));
    await assertFails(getMetadata(ref(storage, file(pid))));
  }
}

describe("9. 이메일로 미리 등록한 사람은 가입하고 인증하면 바로 자기 프로젝트를 본다", () => {
  it("계정의 고유 번호가 무엇이든, 인증된 이메일이 등록된 이메일이면 본다", async () => {
    for (const uid of ["uid-made-at-signup", "another-uid-entirely"]) {
      const who = { uid, email: INVITED.email };
      const db = dbAs(env, who);
      const mine = await assertSucceeds(getDoc(doc(db, COLLECTIONS.people, INVITED.email)));
      expect(mine.data()?.clientId).toBe(CLIENT_A);
      expect(await ids(myProjects(db, INVITED.email, CLIENT_A))).toEqual([PROJECT_A1]);
      await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)));
      await assertSucceeds(getDocs(collection(db, P, PROJECT_A1, "items")));
      await assertSucceeds(getBytes(ref(storageAs(env, who), file(PROJECT_A1))));
      // 멤버가 아닌 프로젝트와 다른 고객사의 것은 그대로 막힌다.
      await assertFails(getDoc(doc(db, P, PROJECT_A2)));
      await assertFails(getDoc(doc(db, P, PROJECT_B1)));
      await assertFails(getBytes(ref(storageAs(env, who), file(PROJECT_B1))));
    }
  });

  it("답의 byUid 는 그 계정의 번호, byEmail 은 인증된 이메일이어야 한다", async () => {
    const who = { uid: "uid-made-at-signup", email: INVITED.email };
    const col = collection(dbAs(env, who), P, PROJECT_A1, "answers");
    const good = {
      itemId: ASK_ITEM,
      choice: "30분 간격",
      memo: "",
      byUid: who.uid,
      byEmail: INVITED.email,
      byName: INVITED.name,
      at: serverTimestamp(),
    };
    await assertSucceeds(addDoc(col, good));
    await assertFails(addDoc(col, { ...good, byUid: PEOPLE.a1.uid }));
    await assertFails(addDoc(col, { ...good, byEmail: PEOPLE.a1.email }));
    await assertFails(addDoc(col, { ...good, byName: PEOPLE.a1.name }));
  });
});

describe("10. 이메일 인증을 마치지 않은 계정은 등록된 이메일이어도 아무것도 얻지 못한다", () => {
  it("남의 등록 이메일로 먼저 가입하고 인증하지 않은 사람 (아직 가입하지 않은 등록자의 이메일)", async () => {
    await expectNothing({ uid: "uid-squatter", email: INVITED.email, verified: false }, INVITED);
  });

  it("이미 쓰고 있는 사람의 이메일을 단 인증 안 된 표 (고유 번호까지 같아도)", async () => {
    await expectNothing({ uid: "uid-squatter", email: PEOPLE.a1.email, verified: false }, PEOPLE.a1);
    await expectNothing({ ...PEOPLE.a1, verified: false }, PEOPLE.a1);
    await expectNothing({ ...PEOPLE.b1, verified: false }, PEOPLE.b1);
  });

  it("email_verified 가 없거나 true 가 아닌 다른 값이면 거절", async () => {
    for (const claims of [
      { email: PEOPLE.a1.email },
      { email: PEOPLE.a1.email, email_verified: "true" },
      { email: PEOPLE.a1.email, email_verified: 1 },
      { email: PEOPLE.a1.email, email_verified: null },
    ]) {
      const db = env.authenticatedContext(PEOPLE.a1.uid, claims as never).firestore() as unknown as Firestore;
      await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
      await assertFails(getDoc(doc(db, P, PROJECT_A1)));
      await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_A)));
      const storage = env.authenticatedContext(PEOPLE.a1.uid, claims as never).storage();
      await assertFails(getBytes(ref(storage as never, file(PROJECT_A1))));
    }
  });

  it("로그인 표에 이메일이 없는 계정은 번호가 멤버와 같아도 거절", async () => {
    const db = dbNoEmail(env, PEOPLE.a1.uid);
    await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_A)));
    const storage = env.authenticatedContext(PEOPLE.a1.uid, {}).storage();
    await assertFails(getBytes(ref(storage as never, file(PROJECT_A1))));
  });

  it("인증을 마치는 순간부터 본다 (같은 계정, 표만 새로 받음)", async () => {
    const before = { uid: "uid-made-at-signup", email: INVITED.email, verified: false };
    await assertFails(getDoc(doc(dbAs(env, before), P, PROJECT_A1)));
    await assertFails(getBytes(ref(storageAs(env, before), file(PROJECT_A1))));
    const after = { ...before, verified: true };
    await assertSucceeds(getDoc(doc(dbAs(env, after), P, PROJECT_A1)));
    await assertSucceeds(getBytes(ref(storageAs(env, after), file(PROJECT_A1))));
  });
});

describe("11. 인증은 마쳤지만 등록되지 않은 이메일은 아무것도 얻지 못한다", () => {
  it("프로젝트 · 목록 · 파일 전부 거절. 자기 이메일의 사람 문서는 물어볼 수 있지만 없다", async () => {
    const db = dbAs(env, STRANGER);
    const own = await assertSucceeds(getDoc(doc(db, COLLECTIONS.people, STRANGER.email)));
    expect(own.exists()).toBe(false);
    await assertFails(getDoc(doc(db, COLLECTIONS.people, INVITED.email)));
    await assertFails(getDocs(myProjects(db, STRANGER.email, CLIENT_A)));
    await assertFails(getDocs(myProjects(db, INVITED.email, CLIENT_A)));
    for (const pid of ALL_PROJECTS) {
      await assertFails(getDoc(doc(db, P, pid)));
      await assertFails(getDocs(collection(db, P, pid, "items")));
      await assertFails(getBytes(ref(storageAs(env, STRANGER), file(pid))));
    }
  });

  it("스스로 등록할 수 없다: 사람 문서 만들기 · 멤버 목록에 자기 이메일 넣기", async () => {
    const db = dbAs(env, STRANGER);
    await assertFails(
      setDoc(doc(db, COLLECTIONS.people, STRANGER.email), {
        email: STRANGER.email,
        name: "낯선 사람",
        clientId: CLIENT_A,
        active: true,
      }),
    );
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [STRANGER.email] }));
    await assertFails(deleteDoc(doc(db, COLLECTIONS.people, INVITED.email)));
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
  });

  it("사람 문서는 있지만 어느 프로젝트의 목록에도 없으면 프로젝트는 보지 못한다", async () => {
    await asAdmin(env, async (admin) => {
      await setDoc(doc(admin, COLLECTIONS.people, STRANGER.email), {
        email: STRANGER.email,
        name: "등록만 된 사람",
        clientId: CLIENT_A,
        active: true,
      });
    });
    const db = dbAs(env, STRANGER);
    expect(await ids(myProjects(db, STRANGER.email, CLIENT_A))).toEqual([]);
    for (const pid of ALL_PROJECTS) await assertFails(getDoc(doc(db, P, pid)));
  });

  it("멤버 목록에는 있지만 사람 문서가 없으면 보지 못한다", async () => {
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_A1), {
        memberEmails: [PEOPLE.a1.email, STRANGER.email],
      });
    });
    const db = dbAs(env, STRANGER);
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(myProjects(db, STRANGER.email, CLIENT_A)));
    await assertFails(getBytes(ref(storageAs(env, STRANGER), file(PROJECT_A1))));
  });
});

describe("12. 이메일의 대문자 · 소문자", () => {
  const upper = { uid: PEOPLE.a1.uid, email: "A1@Saebyeok.Example.COM" };

  it("로그인 표의 이메일에 대문자가 섞여 있어도 소문자로 등록된 사람으로 본다", async () => {
    expect(emailKey(upper.email)).toBe(PEOPLE.a1.email);
    const db = dbAs(env, upper);
    const mine = await assertSucceeds(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
    expect(mine.exists()).toBe(true);
    await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)));
    expect(await ids(myProjects(db, PEOPLE.a1.email, CLIENT_A))).toEqual([PROJECT_A1, PROJECT_A2]);
    await assertSucceeds(getBytes(ref(storageAs(env, upper), file(PROJECT_A1))));
    // 다른 고객사의 것은 여전히 막힌다.
    await assertFails(getDoc(doc(db, P, PROJECT_B1)));
    await assertFails(getBytes(ref(storageAs(env, upper), file(PROJECT_B1))));
  });

  it("질의와 문서 번호는 소문자로만 통한다", async () => {
    const db = dbAs(env, upper);
    await assertFails(getDocs(myProjects(db, upper.email, CLIENT_A)));
    await assertFails(getDoc(doc(db, COLLECTIONS.people, upper.email)));
    const lower = dbAs(env, PEOPLE.a1);
    await assertFails(getDocs(myProjects(lower, upper.email, CLIENT_A)));
    await assertFails(getDoc(doc(lower, COLLECTIONS.people, upper.email)));
  });

  it("답의 byEmail 도 소문자여야 한다", async () => {
    const col = collection(dbAs(env, upper), P, PROJECT_A1, "answers");
    const good = {
      itemId: ASK_ITEM,
      choice: "30분 간격",
      memo: "",
      byUid: upper.uid,
      byEmail: PEOPLE.a1.email,
      byName: PEOPLE.a1.name,
      at: serverTimestamp(),
    };
    await assertSucceeds(addDoc(col, good));
    await assertFails(addDoc(col, { ...good, byEmail: upper.email }));
  });

  it("실수로 대문자가 섞인 채 등록하면 열리지 않는다 (닫히는 쪽으로 틀린다)", async () => {
    const mixed = "Mixed@Saebyeok.Example.com";
    await asAdmin(env, async (admin) => {
      await setDoc(doc(admin, COLLECTIONS.people, mixed), {
        email: mixed,
        name: "대문자로 넣은 사람",
        clientId: CLIENT_A,
        active: true,
      });
      await updateDoc(doc(admin, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email, mixed] });
    });
    for (const email of [mixed, mixed.toLowerCase()]) {
      const who = { uid: "uid-mixed", email };
      const db = dbAs(env, who);
      await assertFails(getDoc(doc(db, P, PROJECT_A1)));
      await assertFails(getDocs(myProjects(db, email, CLIENT_A)));
      await assertFails(getDocs(myProjects(db, email.toLowerCase(), CLIENT_A)));
      await assertFails(getBytes(ref(storageAs(env, who), file(PROJECT_A1))));
    }
    // 등록 스크립트는 이런 값을 받지 않는다.
    expect(isUsableEmailKey(mixed)).toBe(false);
    expect(isUsableEmailKey(emailKey(` ${mixed} `))).toBe(true);
    expect(isUsableEmailKey("a/b@example.com")).toBe(false);
    expect(isUsableEmailKey("not-an-email")).toBe(false);
  });
});

describe("13. 계정의 이메일을 바꿔도 권한이 따라오지 않는다", () => {
  it("남의 등록 이메일로 바꾼 계정: 인증이 풀려 아무것도 얻지 못한다", async () => {
    // 고객 A 의 a2 가 계정의 이메일을 고객 B 사람의 것으로 바꿨다. 바꾸면 인증은 풀린다.
    await expectNothing({ uid: PEOPLE.a2.uid, email: PEOPLE.b1.email, verified: false }, PEOPLE.b1);
    // 아직 가입하지 않은 등록자의 이메일로 바꿔도 같다.
    await expectNothing({ uid: STRANGER.uid, email: INVITED.email, verified: false }, INVITED);
  });

  it("권한은 번호가 아니라 인증된 이메일을 따른다: 등록되지 않은 이메일로 바꾸면 예전 프로젝트도 닫힌다", async () => {
    const moved = { uid: PEOPLE.a1.uid, email: "moved@elsewhere.example.com" };
    for (const verified of [true, false]) {
      const db = dbAs(env, { ...moved, verified });
      await assertFails(getDoc(doc(db, P, PROJECT_A1)));
      await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
      await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_A)));
      await assertFails(getBytes(ref(storageAs(env, { ...moved, verified }), file(PROJECT_A1))));
    }
  });

  it("등록을 지우거나 끄면 다음 요청부터 닫힌다 (미리 등록한 사람도)", async () => {
    const who = { uid: "uid-made-at-signup", email: INVITED.email };
    const db = dbAs(env, who);
    await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)));
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.people, INVITED.email), { active: false });
    });
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(myProjects(db, INVITED.email, CLIENT_A)));
    await assertFails(getBytes(ref(storageAs(env, who), file(PROJECT_A1))));

    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.people, INVITED.email), { active: true });
      await updateDoc(doc(admin, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email] });
    });
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getBytes(ref(storageAs(env, who), file(PROJECT_A1))));
    expect(await ids(myProjects(db, INVITED.email, CLIENT_A))).toEqual([]);

    // 사람 문서를 아예 지워도 닫힌다.
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email, INVITED.email] });
      await deleteDoc(doc(admin, COLLECTIONS.people, INVITED.email));
    });
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(myProjects(db, INVITED.email, CLIENT_A)));
  });

  it("다른 고객사에 등록된 이메일을 실수로 목록에 넣어도 고객사가 다르면 닫힌다", async () => {
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_B1), { memberEmails: [PEOPLE.b1.email, INVITED.email] });
    });
    const who = { uid: "uid-made-at-signup", email: INVITED.email };
    const db = dbAs(env, who);
    await assertFails(getDoc(doc(db, P, PROJECT_B1)));
    await assertFails(getDocs(myProjects(db, INVITED.email, CLIENT_B)));
    await assertFails(getBytes(ref(storageAs(env, who), file(PROJECT_B1))));
  });
});
