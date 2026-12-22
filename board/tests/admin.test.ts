import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { deleteObject, getBytes, listAll, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, LEGACY_COLLECTIONS, mediaFilePath } from "../model";
import {
  ADMIN,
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
  SEEDED_ANSWER,
  SEEDED_EVENT,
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

const { admins: ADMINS, clients: CLIENTS, people: PEOPLE_COL, projects: P } = COLLECTIONS;
const file = (pid: string) => mediaFilePath(pid, MEDIA_FILE);

/** 관리 화면이 새 고객사를 만들 때 쓰는 모양. */
const newClient = (name = "달빛공방") => ({ name, active: true, createdAt: serverTimestamp() });

/** 관리 화면이 새 사람을 만들 때 쓰는 모양. */
const newPerson = (email: string, clientId: string, clientName: string, name = "새사람") => ({
  email,
  name,
  clientId,
  clientName,
  active: true,
  createdAt: serverTimestamp(),
});

/** 관리 화면이 새 프로젝트를 만들 때 쓰는 모양. */
const newProject = (clientId: string, title = "새 프로젝트") => ({
  clientId,
  title,
  state: "진행 중",
  headline: "프로젝트를 준비하고 있습니다",
  week: 0,
  weeksTotal: 0,
  askOpen: 0,
  updatedAt: serverTimestamp(),
  deliveredAt: null,
  memberEmails: [],
});

const NEW_PID = "newProject0000000001";
const A_NAME = "새벽꽃집";
const B_NAME = "느루서점";

async function members(pid: string): Promise<string[]> {
  let out: string[] = [];
  await asAdmin(env, async (db) => {
    out = (await getDoc(doc(db, P, pid))).data()?.memberEmails ?? [];
  });
  return out;
}

/** 이 사람은 관리에 쓰는 어떤 읽기 · 쓰기도 하지 못한다. */
async function expectNoAdminPowers(who: Who, db: Firestore = dbAs(env, who)) {
  // 읽기
  await assertFails(getDocs(collection(db, CLIENTS)));
  await assertFails(getDoc(doc(db, CLIENTS, CLIENT_A)));
  await assertFails(getDoc(doc(db, CLIENTS, CLIENT_B)));
  await assertFails(getDocs(collection(db, PEOPLE_COL)));
  await assertFails(getDocs(query(collection(db, PEOPLE_COL), where("clientId", "==", CLIENT_A))));
  await assertFails(getDoc(doc(db, PEOPLE_COL, PEOPLE.b1.email)));
  await assertFails(getDocs(collection(db, ADMINS)));
  if (who.email.toLowerCase() === ADMIN.email && who.verified !== false) {
    // 명단에서 빠진 관리자: 자기 자리는 물어볼 수 있지만 비어 있다.
    expect((await getDoc(doc(db, ADMINS, ADMIN.email)).catch(() => null))?.exists() ?? false).toBe(false);
  } else {
    await assertFails(getDoc(doc(db, ADMINS, ADMIN.email)));
  }
  await assertFails(getDocs(collection(db, P)));
  await assertFails(getDocs(query(collection(db, P), where("clientId", "==", CLIENT_A))));
  await assertFails(getDoc(doc(db, P, PROJECT_B1)));
  await assertFails(getDocs(collection(db, P, PROJECT_B1, "answers")));
  for (const pid of ALL_PROJECTS) await assertFails(getDocs(collection(db, P, pid, "events")));
  // 쓰기
  await assertFails(addDoc(collection(db, CLIENTS), newClient()));
  await assertFails(setDoc(doc(db, PEOPLE_COL, "new@saebyeok.example.com"), newPerson("new@saebyeok.example.com", CLIENT_A, A_NAME)));
  await assertFails(setDoc(doc(db, P, NEW_PID), newProject(CLIENT_A)));
  await assertFails(updateDoc(doc(db, P, PROJECT_B1), { memberEmails: arrayUnion(who.email.toLowerCase()) }));
  await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.a2.email) }));
  await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: arrayRemove(PEOPLE.a2.email) }));
  await assertFails(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a2.email), { active: false }));
  await assertFails(setDoc(doc(db, ADMINS, who.email.toLowerCase()), { email: who.email.toLowerCase(), createdAt: serverTimestamp() }));
}

describe("14. 관리자는 boardAdmins 에 이메일이 있는, 인증을 마친 계정이다", () => {
  it("관리자는 고객사 · 사람 · 프로젝트 · 항목 · 답 · 열람 기록을 읽는다", async () => {
    const db = dbAs(env, ADMIN);
    expect((await assertSucceeds(getDocs(collection(db, CLIENTS)))).size).toBe(2);
    expect((await assertSucceeds(getDoc(doc(db, CLIENTS, CLIENT_B)))).data()?.name).toBe(B_NAME);
    expect((await assertSucceeds(getDocs(collection(db, PEOPLE_COL)))).size).toBe(4);
    const ofA = await assertSucceeds(getDocs(query(collection(db, PEOPLE_COL), where("clientId", "==", CLIENT_A))));
    expect(ofA.docs.map((d) => d.id).sort()).toEqual([PEOPLE.a1.email, PEOPLE.a2.email, INVITED.email].sort());
    expect((await assertSucceeds(getDocs(collection(db, P)))).size).toBe(3);
    const pjOfA = await assertSucceeds(getDocs(query(collection(db, P), where("clientId", "==", CLIENT_A))));
    expect(pjOfA.docs.map((d) => d.id).sort()).toEqual([PROJECT_A1, PROJECT_A2]);
    for (const pid of ALL_PROJECTS) {
      await assertSucceeds(getDoc(doc(db, P, pid)));
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "items")))).size).toBe(2);
      await assertSucceeds(getDoc(doc(db, P, pid, "media", MEDIA_ID)));
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "answers")))).size).toBe(1);
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "events")))).size).toBe(1);
    }
  });

  it("관리자 이메일로 가입만 하고 인증하지 않은 계정은 관리자가 아니다", async () => {
    await expectNoAdminPowers({ ...ADMIN, verified: false });
    await expectNoAdminPowers({ uid: "someone-else", email: ADMIN.email, verified: false });
    // 자기 자리도 읽지 못한다(관리자 이메일인지조차 알 수 없다).
    await assertFails(getDoc(doc(dbAs(env, { ...ADMIN, verified: false }), ADMINS, ADMIN.email)));
  });

  it("email_verified 가 없거나 true 가 아닌 값이면 관리자가 아니다", async () => {
    const noClaim = env.authenticatedContext(ADMIN.uid, { email: ADMIN.email }).firestore() as unknown as Firestore;
    await expectNoAdminPowers(ADMIN, noClaim);
    const stringClaim = env
      .authenticatedContext(ADMIN.uid, { email: ADMIN.email, email_verified: "true" as unknown as boolean })
      .firestore() as unknown as Firestore;
    await expectNoAdminPowers(ADMIN, stringClaim);
    await assertFails(getDocs(collection(dbNoEmail(env, ADMIN.uid), CLIENTS)));
  });

  it("로그인 표의 이메일에 대문자가 섞여도 소문자 명단과 맞는다", async () => {
    const db = dbAs(env, { uid: ADMIN.uid, email: "Admin@Studio.EXAMPLE" });
    await assertSucceeds(getDocs(collection(db, CLIENTS)));
    await assertSucceeds(addDoc(collection(db, CLIENTS), newClient()));
  });

  it("명단에 대문자로 잘못 넣은 이메일은 관리자가 되지 못한다(닫히는 쪽으로 틀린다)", async () => {
    await asAdmin(env, async (db) => {
      await setDoc(doc(db, ADMINS, "Boss@Studio.Example"), { email: "Boss@Studio.Example", createdAt: Timestamp.now() });
    });
    await expectNoAdminPowers({ uid: "uid-boss", email: "Boss@Studio.Example" });
    await expectNoAdminPowers({ uid: "uid-boss", email: "boss@studio.example" });
  });

  it("명단에서 빼면 다음 요청부터 관리자가 아니다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(getDocs(collection(db, CLIENTS)));
    await assertSucceeds(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A1))));
    await asAdmin(env, async (adminDb) => {
      await deleteDoc(doc(adminDb, ADMINS, ADMIN.email));
    });
    // 같은 로그인(같은 표) 그대로.
    await expectNoAdminPowers(ADMIN, db);
    await assertFails(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A1))));
  });

  it("다른 이메일의 인증된 계정은 관리자가 아니다. 비슷한 이메일도 아니다", async () => {
    await expectNoAdminPowers(STRANGER);
    await expectNoAdminPowers({ uid: ADMIN.uid, email: "admin@studio.example.com" });
    await expectNoAdminPowers({ uid: ADMIN.uid, email: "xadmin@studio.example" });
  });
});

describe("15. 관리자 명단은 화면 쪽에서 아무도 쓰지 못한다", () => {
  it("관리자 자신도 명단에 넣거나 고치거나 뺄 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(setDoc(doc(db, ADMINS, "friend@studio.example"), { email: "friend@studio.example", createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, ADMINS, ADMIN.email), { note: "x" }));
    await assertFails(deleteDoc(doc(db, ADMINS, ADMIN.email)));
  });

  it("고객 · 등록되지 않은 사람 · 인증 전 계정은 스스로 관리자가 될 수 없다", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.b1, STRANGER, { ...STRANGER, verified: false }]) {
      const db = dbAs(env, who);
      await assertFails(setDoc(doc(db, ADMINS, who.email), { email: who.email, createdAt: serverTimestamp() }));
      await assertFails(setDoc(doc(db, ADMINS, who.email), {}));
      await assertFails(updateDoc(doc(db, ADMINS, ADMIN.email), { email: who.email }));
      await assertFails(deleteDoc(doc(db, ADMINS, ADMIN.email)));
    }
  });

  it("명단은 누구도 훑어볼 수 없고, 남의 자리는 읽지 못한다", async () => {
    await assertFails(getDocs(collection(dbAs(env, ADMIN), ADMINS)));
    for (const who of [PEOPLE.a1, STRANGER]) {
      const db = dbAs(env, who);
      await assertFails(getDocs(collection(db, ADMINS)));
      await assertFails(getDoc(doc(db, ADMINS, ADMIN.email)));
      // 자기 이메일의 자리는 물어볼 수 있지만 문서가 없다. 알게 되는 것은 「나는 관리자가 아니다」뿐이다.
      const own = await assertSucceeds(getDoc(doc(db, ADMINS, who.email)));
      expect(own.exists()).toBe(false);
    }
    const mine = await assertSucceeds(getDoc(doc(dbAs(env, ADMIN), ADMINS, ADMIN.email)));
    expect(mine.exists()).toBe(true);
  });
});

describe("16. 고객은 관리자용 규칙으로 아무것도 더 얻지 못한다", () => {
  it("인증된 고객은 관리자 명단 · 고객사 · 남의 사람 문서를 읽지 못하고 새로 쓸 수 있는 것도 없다", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.a2]) await expectNoAdminPowers(who);
  });

  it("고객은 같은 고객사 사람의 문서도, 자기 고객사 문서도 읽지 못한다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(getDoc(doc(db, PEOPLE_COL, PEOPLE.a2.email)));
    await assertFails(getDoc(doc(db, CLIENTS, CLIENT_A)));
    // 자기 문서는 여전히 읽는다.
    await assertSucceeds(getDoc(doc(db, PEOPLE_COL, PEOPLE.a1.email)));
  });

  it("고객은 자기 사람 문서를 고칠 수 없고, 자기 프로젝트의 명단도 고칠 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a1.email), { active: true }));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a1.email), { clientId: CLIENT_B }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.a2.email) }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: arrayRemove(PEOPLE.a2.email) }));
    await assertFails(setDoc(doc(db, P, NEW_PID), newProject(CLIENT_A)));
  });
});

describe("17. 관리자는 고객사 · 사람 · 프로젝트를 정해진 모양으로만 만든다", () => {
  it("고객사: 이름만 받아 만든다. 고치기는 없다(지우기는 delete.test.ts 의 23)", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(addDoc(collection(db, CLIENTS), newClient()));
    await assertFails(addDoc(collection(db, CLIENTS), newClient("")));
    await assertFails(addDoc(collection(db, CLIENTS), newClient("가".repeat(61))));
    await assertFails(addDoc(collection(db, CLIENTS), { ...newClient(), active: false }));
    await assertFails(addDoc(collection(db, CLIENTS), { ...newClient(), extra: 1 }));
    await assertFails(addDoc(collection(db, CLIENTS), { name: "달빛공방", active: true }));
    await assertFails(addDoc(collection(db, CLIENTS), { ...newClient(), createdAt: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(doc(db, CLIENTS, CLIENT_A), { name: "바꾼 이름" }));
    await assertFails(updateDoc(doc(db, CLIENTS, CLIENT_A), { active: false }));
  });

  it("사람: 문서 번호는 소문자 이메일, 고객사는 실제로 있는 것, 고객사 이름은 그 문서의 이름", async () => {
    const db = dbAs(env, ADMIN);
    const email = "new@saebyeok.example.com";
    await assertSucceeds(setDoc(doc(db, PEOPLE_COL, email), newPerson(email, CLIENT_A, A_NAME)));
    const more = "more@saebyeok.example.com";
    await assertFails(setDoc(doc(db, PEOPLE_COL, "More@saebyeok.example.com"), newPerson("More@saebyeok.example.com", CLIENT_A, A_NAME)));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), newPerson("other@saebyeok.example.com", CLIENT_A, A_NAME)));
    await assertFails(setDoc(doc(db, PEOPLE_COL, "not-an-email"), newPerson("not-an-email", CLIENT_A, A_NAME)));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), newPerson(more, "client-none", A_NAME)));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), newPerson(more, CLIENT_A, B_NAME)));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), newPerson(more, CLIENT_A, A_NAME, "")));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), { ...newPerson(more, CLIENT_A, A_NAME), active: false }));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), { ...newPerson(more, CLIENT_A, A_NAME), role: "admin" }));
    await assertFails(setDoc(doc(db, PEOPLE_COL, more), { ...newPerson(more, CLIENT_A, A_NAME), createdAt: Timestamp.fromMillis(0) }));
  });

  it("사람: 한 사람은 한 고객사에만. 이미 있는 사람을 다른 고객사로 옮기거나 덮어쓸 수 없다(지운 뒤 다시 등록하는 경우는 delete.test.ts 의 22)", async () => {
    const db = dbAs(env, ADMIN);
    const a2 = PEOPLE.a2.email;
    await assertFails(setDoc(doc(db, PEOPLE_COL, a2), newPerson(a2, CLIENT_B, B_NAME)));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, a2), { clientId: CLIENT_B }));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, a2), { clientId: CLIENT_B, clientName: B_NAME }));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, a2), { email: "x@neuru.example.com" }));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, a2), { name: "다른 이름" }));
    await assertFails(setDoc(doc(db, PEOPLE_COL, a2), newPerson(a2, CLIENT_A, A_NAME, "덮어쓴 이름")));
  });

  it("사람: 사용/중지만 바꾼다. 중지하면 그 사람은 바로 막히고, 다시 사용하면 다시 본다", async () => {
    const db = dbAs(env, ADMIN);
    const a2db = dbAs(env, PEOPLE.a2);
    await assertSucceeds(getDoc(doc(a2db, P, PROJECT_A1)));
    await assertSucceeds(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a2.email), { active: false }));
    await assertFails(getDoc(doc(a2db, P, PROJECT_A1)));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a2.email), { active: "yes" }));
    await assertSucceeds(updateDoc(doc(db, PEOPLE_COL, PEOPLE.a2.email), { active: true }));
    await assertSucceeds(getDoc(doc(a2db, P, PROJECT_A1)));
  });

  it("프로젝트: 빈 명단으로, 실제로 있는 고객사에, 20자 번호로 만든다. 고객사를 바꾸거나 문서를 지울 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(setDoc(doc(db, P, NEW_PID), newProject(CLIENT_A)));
    const other = "newProject0000000002";
    await assertFails(setDoc(doc(db, P, "short"), newProject(CLIENT_A)));
    await assertFails(setDoc(doc(db, P, other), newProject("client-none")));
    await assertFails(setDoc(doc(db, P, other), newProject(CLIENT_A, "")));
    await assertFails(setDoc(doc(db, P, other), { ...newProject(CLIENT_A), memberEmails: [PEOPLE.a1.email] }));
    await assertFails(setDoc(doc(db, P, other), { ...newProject(CLIENT_A), memberEmails: [PEOPLE.b1.email] }));
    await assertFails(setDoc(doc(db, P, other), { ...newProject(CLIENT_A), askOpen: 3 }));
    await assertFails(setDoc(doc(db, P, other), { ...newProject(CLIENT_A), extra: true }));
    await assertFails(setDoc(doc(db, P, other), { ...newProject(CLIENT_A), updatedAt: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { clientId: CLIENT_B }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { title: "바꾼 이름" }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { askOpen: 0 }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1)));
    await assertFails(deleteDoc(doc(db, P, NEW_PID)));
  });
});

// faq 는 이제 쓰지 않는 필드다(「자주 묻는 질문」은 화면에 든 공용 글). 예전 문서에 남아 있어도 읽기 · 쓰기가 똑같이 잠겨 있는지 본다.
describe("17-2. 「진행해 주실 절차」와 예전 faq 필드는 판 올리기(서버)만 쓴다", () => {
  const guide = [{ title: "서명", body: "링크를 열어 서명합니다." }];
  const faq = [{ q: "언제 끝나나요?", a: "6주차입니다." }];

  it("그 프로젝트의 고객과 관리자는 읽고, 다른 고객사 · 등록되지 않은 사람 · 인증 전 계정은 읽지 못한다", async () => {
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, P, PROJECT_A1), { guide, faq });
    });
    for (const who of [PEOPLE.a1, ADMIN]) {
      const snap = await assertSucceeds(getDoc(doc(dbAs(env, who), P, PROJECT_A1)));
      expect(snap.data()).toMatchObject({ guide, faq });
    }
    for (const who of [PEOPLE.b1, STRANGER, { ...PEOPLE.a1, verified: false }]) {
      await assertFails(getDoc(doc(dbAs(env, who), P, PROJECT_A1)));
    }
  });

  it("고객도 관리자도 화면 쪽에서는 넣거나 고치거나 지우지 못한다", async () => {
    const write = async () => {
      for (const who of [PEOPLE.a1, PEOPLE.b1, ADMIN]) {
        const ref = doc(dbAs(env, who), P, PROJECT_A1);
        await assertFails(updateDoc(ref, { guide: [] }));
        await assertFails(updateDoc(ref, { stages: [{ title: "계약", now: true }] }));
        await assertFails(updateDoc(ref, { faq: [{ q: "가?", a: "바꿈" }] }));
        await assertFails(updateDoc(ref, { faq: [], memberEmails: arrayUnion(INVITED.email) }));
      }
    };
    await write(); // 아직 없을 때
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, P, PROJECT_A1), { guide, faq });
    });
    await write(); // 이미 있을 때
    for (const who of [PEOPLE.a1, ADMIN]) await assertFails(updateDoc(doc(dbAs(env, who), P, PROJECT_A1), { faq: deleteField() }));
    // 새 프로젝트를 만들면서 끼워 넣을 수도 없다.
    await assertFails(setDoc(doc(dbAs(env, ADMIN), P, "newProject0000000003"), { ...newProject(CLIENT_A), guide }));
    await assertFails(setDoc(doc(dbAs(env, ADMIN), P, "newProject0000000003"), { ...newProject(CLIENT_A), faq }));
  });

  it("이 칸이 있는 프로젝트에도 배정 · 해제는 예전처럼 된다", async () => {
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, P, PROJECT_A2), { guide, faq });
    });
    const ref = doc(dbAs(env, ADMIN), P, PROJECT_A2);
    await assertSucceeds(updateDoc(ref, { memberEmails: arrayUnion(PEOPLE.a2.email) }));
    await assertSucceeds(updateDoc(ref, { memberEmails: arrayRemove(PEOPLE.a2.email) }));
  });
});

describe("18. 배정은 한 명씩, 같은 고객사의 사람만", () => {
  it("같은 고객사의 사람을 배정하면 그 사람이 바로 본다. 해제하면 바로 막힌다", async () => {
    const db = dbAs(env, ADMIN);
    const a2db = dbAs(env, PEOPLE.a2);
    await assertFails(getDoc(doc(a2db, P, PROJECT_A2)));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.a2.email) }));
    expect(await members(PROJECT_A2)).toEqual([PEOPLE.a1.email, PEOPLE.a2.email]);
    await assertSucceeds(getDoc(doc(a2db, P, PROJECT_A2)));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayRemove(PEOPLE.a2.email) }));
    expect(await members(PROJECT_A2)).toEqual([PEOPLE.a1.email]);
    await assertFails(getDoc(doc(a2db, P, PROJECT_A2)));
  });

  it("방금 만든 빈 프로젝트에 첫 사람을 배정한다. 첫 사람도 같은 고객사여야 한다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(setDoc(doc(db, P, NEW_PID), newProject(CLIENT_A)));
    await assertFails(updateDoc(doc(db, P, NEW_PID), { memberEmails: arrayUnion(PEOPLE.b1.email) }));
    await assertFails(updateDoc(doc(db, P, NEW_PID), { memberEmails: [PEOPLE.a1.email, PEOPLE.a2.email] }));
    await assertSucceeds(updateDoc(doc(db, P, NEW_PID), { memberEmails: arrayUnion(PEOPLE.a2.email) }));
    await assertSucceeds(updateDoc(doc(db, P, NEW_PID), { memberEmails: arrayUnion(PEOPLE.a1.email) }));
    expect(await members(NEW_PID)).toEqual([PEOPLE.a2.email, PEOPLE.a1.email]);
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.a2), P, NEW_PID)));
    // 마지막 한 명을 빼서 다시 빈 목록으로.
    await assertSucceeds(updateDoc(doc(db, P, NEW_PID), { memberEmails: arrayRemove(PEOPLE.a1.email) }));
    await assertSucceeds(updateDoc(doc(db, P, NEW_PID), { memberEmails: arrayRemove(PEOPLE.a2.email) }));
    expect(await members(NEW_PID)).toEqual([]);
  });

  it("목록을 통째로 적어 보내도 맨 뒤에 한 명을 붙인 것이면 된다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.a1.email, INVITED.email] }));
  });

  it("다른 고객사의 사람은 배정할 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: arrayUnion(PEOPLE.b1.email) }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.a1.email, PEOPLE.b1.email] }));
    await assertFails(updateDoc(doc(db, P, PROJECT_B1), { memberEmails: arrayUnion(PEOPLE.a1.email) }));
    expect(await members(PROJECT_A1)).not.toContain(PEOPLE.b1.email);
    expect(await members(PROJECT_B1)).toEqual([PEOPLE.b1.email]);
  });

  it("등록되지 않은 이메일, 대문자가 섞인 이메일, 글자가 아닌 값은 배정할 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion("nobody@saebyeok.example.com") }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion("A2@saebyeok.example.com") }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.a1.email, 7] }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: "a2@saebyeok.example.com" }));
  });

  it("한 번에 두 명을 넣거나, 같은 고객사 사람 뒤에 다른 고객사 사람을 끼워 넣을 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.a2.email, INVITED.email) }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.a2.email, PEOPLE.b1.email) }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(PEOPLE.b1.email, PEOPLE.a2.email) }));
    // 앞사람을 다른 고객사 사람으로 바꿔치고 뒤에 같은 고객사 사람을 붙이는 꼴.
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.b1.email, PEOPLE.a2.email] }));
    // 한 명을 빼면서 다른 고객사 사람을 넣는 꼴(길이는 그대로).
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.b1.email] }));
    // 이미 있는 사람을 또 넣는 꼴.
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.a1.email, PEOPLE.a1.email] }));
    expect(await members(PROJECT_A2)).toEqual([PEOPLE.a1.email]);
  });

  it("해제도 한 명씩. 빼면서 남은 자리를 다른 이메일로 채울 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    // A1 의 명단: a1, a2, invited
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email] }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [] }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email, PEOPLE.b1.email] }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email, PEOPLE.a1.email] }));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email, INVITED.email] }));
  });

  it("새 사람을 만들면서 한 번에 배정할 수 있다. 그 사람이 가입 · 인증하면 그 프로젝트만 본다", async () => {
    const db = dbAs(env, ADMIN);
    const email = "fresh@saebyeok.example.com";
    const batch = writeBatch(db);
    batch.set(doc(db, PEOPLE_COL, email), newPerson(email, CLIENT_A, A_NAME, "갓들어온"));
    batch.update(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(email) });
    await assertSucceeds(batch.commit());

    const fresh = dbAs(env, { uid: "uid-fresh", email });
    await assertSucceeds(getDoc(doc(fresh, P, PROJECT_A2)));
    await assertFails(getDoc(doc(fresh, P, PROJECT_A1)));
    await assertFails(getDoc(doc(fresh, P, PROJECT_B1)));
    const list = await assertSucceeds(
      getDocs(query(collection(fresh, P), where("memberEmails", "array-contains", email), where("clientId", "==", CLIENT_A))),
    );
    expect(list.docs.map((d) => d.id)).toEqual([PROJECT_A2]);
  });

  it("새 사람을 다른 고객사로 만들면서 이 프로젝트에 배정하는 묶음은 통째로 거절된다", async () => {
    const db = dbAs(env, ADMIN);
    const email = "sneak@neuru.example.com";
    const batch = writeBatch(db);
    batch.set(doc(db, PEOPLE_COL, email), newPerson(email, CLIENT_B, B_NAME));
    batch.update(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(email) });
    await assertFails(batch.commit());
    expect(await members(PROJECT_A2)).toEqual([PEOPLE.a1.email]);
    await asAdmin(env, async (adminDb) => {
      expect((await getDoc(doc(adminDb, PEOPLE_COL, email))).exists()).toBe(false);
    });
  });

  it("새 프로젝트를 만들면서 같은 묶음에서 다른 고객사 사람을 넣을 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    const batch = writeBatch(db);
    batch.set(doc(db, P, NEW_PID), newProject(CLIENT_A));
    batch.update(doc(db, P, NEW_PID), { memberEmails: arrayUnion(PEOPLE.b1.email) });
    await assertFails(batch.commit());
  });
});

describe("19. 관리자도 기록은 고치지 못하고, 예전 자료와 규칙에 없는 경로는 여전히 닫혀 있다", () => {
  it("관리자는 고객의 답을 만들거나 고치거나 지울 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    for (const pid of ALL_PROJECTS) {
      await assertSucceeds(getDoc(doc(db, P, pid, "answers", SEEDED_ANSWER)));
      await assertFails(updateDoc(doc(db, P, pid, "answers", SEEDED_ANSWER), { choice: "1시간 간격" }));
      await assertFails(deleteDoc(doc(db, P, pid, "answers", SEEDED_ANSWER)));
      await assertFails(
        addDoc(collection(db, P, pid, "answers"), {
          itemId: ASK_ITEM,
          choice: "30분 간격",
          memo: "",
          byUid: ADMIN.uid,
          byEmail: ADMIN.email,
          byName: "관리자",
          at: serverTimestamp(),
        }),
      );
      // 고객의 이름으로 답을 지어낼 수도 없다.
      await assertFails(
        addDoc(collection(db, P, pid, "answers"), {
          itemId: ASK_ITEM,
          choice: "30분 간격",
          memo: "",
          byUid: PEOPLE.a1.uid,
          byEmail: PEOPLE.a1.email,
          byName: PEOPLE.a1.name,
          at: serverTimestamp(),
        }),
      );
    }
  });

  it("관리자는 열람 기록을 읽기만 한다. 만들거나 고치거나 지울 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(getDoc(doc(db, P, PROJECT_A1, "events", SEEDED_EVENT)));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1, "events", SEEDED_EVENT), { type: "media" }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "events", SEEDED_EVENT)));
    await assertFails(addDoc(collection(db, P, PROJECT_A1, "events"), { type: "view", byUid: ADMIN.uid, at: serverTimestamp() }));
  });

  it("관리자는 화면 쪽에서 항목 · 그림 정보를 쓸 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(setDoc(doc(db, P, PROJECT_A1, "items", "x"), { kind: "done", title: "x" }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1, "items", ASK_ITEM), { title: "x" }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "items", ASK_ITEM)));
    await assertFails(setDoc(doc(db, P, PROJECT_A1, "media", "x"), { path: "x" }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "media", MEDIA_ID)));
  });

  it("예전 컬렉션 · 규칙에 없는 경로 · 컬렉션 그룹 질의는 관리자에게도 거절된다", async () => {
    const db = dbAs(env, ADMIN);
    for (const name of LEGACY_COLLECTIONS) {
      await assertFails(getDocs(collection(db, name)));
      await assertFails(getDoc(doc(db, name, "legacy-1")));
      await assertFails(setDoc(doc(db, name, "x"), { v: 1 }));
      await assertFails(deleteDoc(doc(db, name, "legacy-1")));
    }
    await assertFails(getDoc(doc(db, "somethingElse", "x")));
    await assertFails(setDoc(doc(db, "somethingElse", "y"), { v: 1 }));
    await assertFails(getDocs(collectionGroup(db, "items")));
    await assertFails(getDocs(collectionGroup(db, "answers")));
    await assertFails(getDocs(collectionGroup(db, "events")));
  });
});

describe("20. 그림 · 영상: 관리자는 어느 프로젝트의 파일이든 받기만 한다", () => {
  const bytes = new Uint8Array([1, 2, 3]);

  it("관리자는 모든 프로젝트의 파일을 받는다", async () => {
    const storage = storageAs(env, ADMIN);
    for (const pid of ALL_PROJECTS) {
      expect((await assertSucceeds(getBytes(ref(storage, file(pid))))).byteLength).toBe(8);
    }
    await assertSucceeds(getBytes(ref(storageAs(env, { uid: ADMIN.uid, email: "ADMIN@studio.example" }), file(PROJECT_B1))));
  });

  it("인증하지 않은 관리자 이메일 계정, 관리자가 아닌 사람은 받지 못한다", async () => {
    for (const who of [{ ...ADMIN, verified: false }, STRANGER, { uid: "x", email: "xadmin@studio.example" }]) {
      for (const pid of ALL_PROJECTS) await assertFails(getBytes(ref(storageAs(env, who), file(pid))));
    }
    // 고객은 여전히 자기 것만.
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.a1), file(PROJECT_A1))));
    await assertFails(getBytes(ref(storageAs(env, PEOPLE.a1), file(PROJECT_B1))));
  });

  it("관리자도 폴더 목록 보기 · 올리기 · 지우기는 못 한다. 규칙에 없는 경로도 못 받는다", async () => {
    const storage = storageAs(env, ADMIN);
    await assertFails(listAll(ref(storage, `${P}/${PROJECT_A1}/media`)));
    await assertFails(uploadBytes(ref(storage, mediaFilePath(PROJECT_A1, "new.png")), bytes));
    await assertFails(uploadBytes(ref(storage, file(PROJECT_A1)), bytes));
    await assertFails(deleteObject(ref(storage, file(PROJECT_A1))));
    await assertFails(getBytes(ref(storage, "public/open.png")));
  });

  it("관리자이면서 그 프로젝트의 명단에 든 이메일은 사람 쪽 조건(켜져 있음 · 같은 고객사)을 따른다", async () => {
    // Storage 규칙은 문서를 2개까지만 읽으므로 「명단에 있으면 사람 문서, 없으면 관리자 명단」 한쪽만 본다.
    await asAdmin(env, async (db) => {
      await setDoc(doc(db, ADMINS, PEOPLE.a1.email), { email: PEOPLE.a1.email, createdAt: Timestamp.now() });
    });
    const storage = storageAs(env, PEOPLE.a1);
    await assertSucceeds(getBytes(ref(storage, file(PROJECT_A1))));
    await assertSucceeds(getBytes(ref(storage, file(PROJECT_B1))));
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, PEOPLE_COL, PEOPLE.a1.email), { active: false });
    });
    await assertFails(getBytes(ref(storage, file(PROJECT_A1))));
    await assertSucceeds(getBytes(ref(storage, file(PROJECT_B1))));
  });
});
