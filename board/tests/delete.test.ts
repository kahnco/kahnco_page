import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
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
import { getBytes, ref } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, mediaFilePath } from "../model";
import {
  ADMIN,
  asAdmin,
  ASK_ITEM,
  CLIENT_A,
  CLIENT_B,
  createEnv,
  dbAnon,
  dbAs,
  DONE_ITEM,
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
  storageAnon,
  storageAs,
  STRANGER,
  type Who,
} from "./helpers";

// 지우기: 프로젝트는 「지움」 표시(deletedAt + 빈 명단), 사람과 고객사는 문서 지우기.
// 허용한 것마다 「되는 경우」와 「안 되는 경우」를 함께 본다.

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

const { clients: CLIENTS, people: PEOPLE_COL, projects: P } = COLLECTIONS;
const file = (pid: string) => mediaFilePath(pid, MEDIA_FILE);
const B_NAME = "느루서점";

/** 관리 화면이 프로젝트를 지울 때 보내는 모양: 명단을 비우고 지운 시각을 서버가 적는다. */
const mark = () => ({ memberEmails: [], deletedAt: serverTimestamp() });

const mine = (db: Firestore, email: string, clientId: string) =>
  query(collection(db, P), where("memberEmails", "array-contains", email), where("clientId", "==", clientId));

const answerBy = (who: { uid: string; email: string; name: string }) => ({
  itemId: ASK_ITEM,
  choice: "30분 간격",
  memo: "",
  byUid: who.uid,
  byEmail: who.email,
  byName: who.name,
  at: serverTimestamp(),
});

/** 이 사람은 그 프로젝트의 글 · 기록 · 파일 어느 것도 얻지 못하고, 답 · 열람 기록도 남기지 못한다. */
async function expectClosed(who: Who & { name?: string }, pid: string) {
  const db = dbAs(env, who);
  await assertFails(getDoc(doc(db, P, pid)));
  await assertFails(getDocs(collection(db, P, pid, "items")));
  await assertFails(getDoc(doc(db, P, pid, "items", ASK_ITEM)));
  await assertFails(getDoc(doc(db, P, pid, "media", MEDIA_ID)));
  await assertFails(getDocs(collection(db, P, pid, "answers")));
  await assertFails(getDoc(doc(db, P, pid, "answers", SEEDED_ANSWER)));
  await assertFails(addDoc(collection(db, P, pid, "answers"), answerBy({ uid: who.uid, email: who.email, name: who.name ?? "" })));
  await assertFails(addDoc(collection(db, P, pid, "events"), { type: "view", byUid: who.uid, at: serverTimestamp() }));
  await assertFails(getBytes(ref(storageAs(env, who), file(pid))));
}

async function projectData(pid: string): Promise<Record<string, unknown> | undefined> {
  let out: Record<string, unknown> | undefined;
  await asAdmin(env, async (db) => {
    out = (await getDoc(doc(db, P, pid))).data();
  });
  return out;
}

async function exists(path: string): Promise<boolean> {
  let out = false;
  await asAdmin(env, async (db) => {
    out = (await getDoc(doc(db, path))).exists();
  });
  return out;
}

describe("21. 프로젝트 지우기: 관리자가 「지움」 표시를 하면 그 순간부터 아무 고객에게도 보이지 않는다", () => {
  it("표시하기 전에는 멤버가 보고, 표시한 바로 다음 요청부터 글 · 기록 · 파일이 전부 닫힌다(같은 로그인 그대로)", async () => {
    const a1 = dbAs(env, PEOPLE.a1);
    const a1files = storageAs(env, PEOPLE.a1);
    await assertSucceeds(getDoc(doc(a1, P, PROJECT_A1)));
    await assertSucceeds(getBytes(ref(a1files, file(PROJECT_A1))));

    await assertSucceeds(updateDoc(doc(dbAs(env, ADMIN), P, PROJECT_A1), mark()));
    const after = await projectData(PROJECT_A1);
    expect(after?.memberEmails).toEqual([]);
    expect(after?.deletedAt).toBeInstanceOf(Timestamp);
    expect(after?.title).toBe("새벽꽃집 주문 앱");

    await assertFails(getDoc(doc(a1, P, PROJECT_A1)));
    await assertFails(getBytes(ref(a1files, file(PROJECT_A1))));
    for (const who of [PEOPLE.a1, PEOPLE.a2, { uid: "uid-invited", email: INVITED.email, name: INVITED.name }]) {
      await expectClosed(who, PROJECT_A1);
    }
  });

  it("목록 질의에도 걸리지 않는다. 지우지 않은 다른 프로젝트는 그대로 보인다", async () => {
    const a1 = dbAs(env, PEOPLE.a1);
    const before = await assertSucceeds(getDocs(mine(a1, PEOPLE.a1.email, CLIENT_A)));
    expect(before.docs.map((d) => d.id).sort()).toEqual([PROJECT_A1, PROJECT_A2]);
    await assertSucceeds(updateDoc(doc(dbAs(env, ADMIN), P, PROJECT_A1), mark()));
    const after = await assertSucceeds(getDocs(mine(a1, PEOPLE.a1.email, CLIENT_A)));
    expect(after.docs.map((d) => d.id)).toEqual([PROJECT_A2]);
    await assertSucceeds(getDoc(doc(a1, P, PROJECT_A2)));
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.a1), file(PROJECT_A2))));
    // 그 프로젝트 하나만 보던 사람은 빈 목록을 받는다.
    const a2 = await assertSucceeds(getDocs(mine(dbAs(env, PEOPLE.a2), PEOPLE.a2.email, CLIENT_A)));
    expect(a2.size).toBe(0);
    // 다른 고객사는 아무 영향이 없다.
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.b1), P, PROJECT_B1)));
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.b1), file(PROJECT_B1))));
  });

  it("표시의 모양은 하나뿐이다: 서버 시각 + 빈 명단. 명단을 남기거나, 시각을 지어내거나, 다른 필드를 함께 바꿀 수 없다", async () => {
    const db = dbAs(env, ADMIN);
    const p = doc(db, P, PROJECT_A1);
    await assertFails(updateDoc(p, { deletedAt: serverTimestamp() }));
    await assertFails(updateDoc(p, { deletedAt: serverTimestamp(), memberEmails: [PEOPLE.a1.email] }));
    await assertFails(updateDoc(p, { deletedAt: serverTimestamp(), memberEmails: [PEOPLE.b1.email] }));
    await assertFails(updateDoc(p, { deletedAt: Timestamp.fromMillis(0), memberEmails: [] }));
    await assertFails(updateDoc(p, { deletedAt: true, memberEmails: [] }));
    await assertFails(updateDoc(p, { deletedAt: null, memberEmails: [] }));
    await assertFails(updateDoc(p, { ...mark(), title: "바꾼 이름" }));
    await assertFails(updateDoc(p, { ...mark(), clientId: CLIENT_B }));
    await assertFails(updateDoc(p, { ...mark(), state: "끝남" }));
    await assertFails(updateDoc(p, { ...mark(), deletedBy: ADMIN.email }));
    // 표시 없이 명단만 통째로 비우는 것도 여전히 안 된다(해제는 한 명씩).
    await assertFails(updateDoc(p, { memberEmails: [] }));
    expect((await projectData(PROJECT_A1))?.memberEmails).toHaveLength(3);
    await assertSucceeds(updateDoc(p, mark()));
  });

  it("명단이 이미 빈 프로젝트(방금 만든 것)도 지울 수 있다", async () => {
    const db = dbAs(env, ADMIN);
    const pid = "newProject0000000009";
    await assertSucceeds(
      setDoc(doc(db, P, pid), {
        clientId: CLIENT_A,
        title: "새 프로젝트",
        state: "진행 중",
        headline: "프로젝트를 준비하고 있습니다",
        week: 0,
        weeksTotal: 0,
        askOpen: 0,
        updatedAt: serverTimestamp(),
        deliveredAt: null,
        memberEmails: [],
      }),
    );
    await assertSucceeds(updateDoc(doc(db, P, pid), mark()));
    expect((await projectData(pid))?.deletedAt).toBeInstanceOf(Timestamp);
    // 처음부터 지움 표시를 달고 만들 수는 없다.
    await assertFails(setDoc(doc(db, P, "newProject0000000008"), { clientId: CLIENT_A, title: "x", state: "진행 중", headline: "", week: 0, weeksTotal: 0, askOpen: 0, updatedAt: serverTimestamp(), deliveredAt: null, memberEmails: [], deletedAt: serverTimestamp() }));
  });

  it("표시한 뒤에는 화면 쪽에서 되돌릴 수 없다: 표시 떼기 · 다시 배정 · 시각 고치기 · 문서 지우기 전부 거절", async () => {
    const db = dbAs(env, ADMIN);
    const p = doc(db, P, PROJECT_A1);
    await assertSucceeds(updateDoc(p, mark()));
    const marked = (await projectData(PROJECT_A1))?.deletedAt;
    await assertFails(updateDoc(p, { deletedAt: deleteField() }));
    await assertFails(updateDoc(p, { deletedAt: deleteField(), memberEmails: [PEOPLE.a1.email] }));
    await assertFails(updateDoc(p, { memberEmails: arrayUnion(PEOPLE.a1.email) }));
    await assertFails(updateDoc(p, { memberEmails: [PEOPLE.a1.email] }));
    await assertFails(updateDoc(p, mark()));
    await assertFails(updateDoc(p, { deletedAt: serverTimestamp() }));
    await assertFails(updateDoc(p, { title: "되살린 이름" }));
    await assertFails(deleteDoc(p));
    // 새 사람을 만들면서 지운 프로젝트에 넣는 묶음도 거절된다.
    const batch = writeBatch(db);
    const email = "late@saebyeok.example.com";
    batch.set(doc(db, PEOPLE_COL, email), { email, name: "늦은사람", clientId: CLIENT_A, clientName: "새벽꽃집", active: true, createdAt: serverTimestamp() });
    batch.update(p, { memberEmails: arrayUnion(email) });
    await assertFails(batch.commit());
    expect((await projectData(PROJECT_A1))?.deletedAt).toEqual(marked);
    expect((await projectData(PROJECT_A1))?.memberEmails).toEqual([]);
    await expectClosed(PEOPLE.a1, PROJECT_A1);
  });

  it("관리자는 살아 있는 프로젝트의 답 · 열람 기록 · 항목 · 그림 정보 · 프로젝트 문서를 지우지 못한다. 지움 표시 뒤에도 못 지운다", async () => {
    const db = dbAs(env, ADMIN);
    const tryAll = async (pid: string) => {
      await assertFails(deleteDoc(doc(db, P, pid, "answers", SEEDED_ANSWER)));
      await assertFails(updateDoc(doc(db, P, pid, "answers", SEEDED_ANSWER), { choice: "1시간 간격" }));
      await assertFails(deleteDoc(doc(db, P, pid, "events", SEEDED_EVENT)));
      await assertFails(deleteDoc(doc(db, P, pid, "items", ASK_ITEM)));
      await assertFails(deleteDoc(doc(db, P, pid, "items", DONE_ITEM)));
      await assertFails(deleteDoc(doc(db, P, pid, "media", MEDIA_ID)));
      await assertFails(deleteDoc(doc(db, P, pid)));
    };
    await tryAll(PROJECT_A1);
    await tryAll(PROJECT_B1);
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A1), mark()));
    await tryAll(PROJECT_A1);
    for (const sub of ["answers", "events", "items", "media"]) {
      expect((await assertSucceeds(getDocs(collection(db, P, PROJECT_A1, sub)))).size).toBeGreaterThan(0);
    }
  });

  it("관리자가 아닌 사람은 지움 표시를 할 수 없다: 멤버 · 다른 고객 · 등록 안 된 사람 · 인증 전 관리자 이메일 · 로그인 없음", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.a2, PEOPLE.b1, STRANGER, { ...ADMIN, verified: false }, { uid: "x", email: "xadmin@studio.example" }]) {
      const db = dbAs(env, who);
      for (const pid of [PROJECT_A1, PROJECT_A2, PROJECT_B1]) {
        await assertFails(updateDoc(doc(db, P, pid), mark()));
        await assertFails(updateDoc(doc(db, P, pid), { deletedAt: serverTimestamp() }));
        await assertFails(deleteDoc(doc(db, P, pid)));
      }
    }
    await assertFails(updateDoc(doc(dbAnon(env), P, PROJECT_A1), mark()));
    await assertFails(deleteDoc(doc(dbAnon(env), P, PROJECT_A1)));
    for (const pid of [PROJECT_A1, PROJECT_A2, PROJECT_B1]) expect((await projectData(pid))?.deletedAt).toBeUndefined();
  });

  it("관리자는 지움 표시가 붙은 프로젝트를 Firestore 에서 읽는다(목록에서 걸러 내고 정리 전까지 확인할 수 있게). 파일은 관리자도 받지 못한다", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A1))));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_A1), mark()));
    expect((await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)))).data()?.deletedAt).toBeInstanceOf(Timestamp);
    const ofA = await assertSucceeds(getDocs(query(collection(db, P), where("clientId", "==", CLIENT_A))));
    expect(ofA.docs.map((d) => d.id).sort()).toEqual([PROJECT_A1, PROJECT_A2]);
    await assertFails(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A1))));
    await assertSucceeds(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A2))));
    await assertFails(getBytes(ref(storageAnon(env), file(PROJECT_A1))));
  });

  it("표시가 붙었는데 명단이 남아 있어도(서버 쪽에서 잘못 고친 경우) 문서 · 항목 · 답 · 파일은 닫힌다", async () => {
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, P, PROJECT_A1), { deletedAt: Timestamp.now() });
    });
    expect((await projectData(PROJECT_A1))?.memberEmails).toHaveLength(3);
    await expectClosed(PEOPLE.a1, PROJECT_A1);
    await expectClosed(PEOPLE.a2, PROJECT_A1);
    // 표시가 null 로 적혀 있어도(필드가 있기만 하면) 닫힌다. 닫히는 쪽으로 틀린다.
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, P, PROJECT_A2), { deletedAt: null });
    });
    await expectClosed(PEOPLE.a1, PROJECT_A2);
    await assertFails(getBytes(ref(storageAs(env, ADMIN), file(PROJECT_A2))));
  });
});

describe("22. 사람 지우기: 지운 사람은 아무것도 보지 못하고, 다른 고객사로 다시 등록해도 예전 고객사의 것은 열리지 않는다", () => {
  it("관리자가 사람을 지우면 그 사람은 바로 막힌다(같은 로그인 그대로). 자기 자리를 물으면 빈 답이 온다", async () => {
    const a2 = dbAs(env, PEOPLE.a2);
    await assertSucceeds(getDoc(doc(a2, P, PROJECT_A1)));
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.a2), file(PROJECT_A1))));
    await assertSucceeds(deleteDoc(doc(dbAs(env, ADMIN), PEOPLE_COL, PEOPLE.a2.email)));
    expect(await exists(`${PEOPLE_COL}/${PEOPLE.a2.email}`)).toBe(false);

    // 명단에는 아직 이메일이 남아 있다(가장 나쁜 경우). 그래도 닫힌다.
    expect((await projectData(PROJECT_A1))?.memberEmails).toContain(PEOPLE.a2.email);
    await expectClosed(PEOPLE.a2, PROJECT_A1);
    await assertFails(getDocs(mine(a2, PEOPLE.a2.email, CLIENT_A)));
    expect((await assertSucceeds(getDoc(doc(a2, PEOPLE_COL, PEOPLE.a2.email)))).exists()).toBe(false);
    // 다른 사람은 그대로 본다.
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.a1), P, PROJECT_A1)));
  });

  it("관리자가 아닌 사람은 사람 문서를 지울 수 없다: 본인 · 같은 고객사 · 다른 고객 · 등록 안 된 사람 · 인증 전 관리자 이메일 · 로그인 없음", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.a2, PEOPLE.b1, STRANGER, { ...ADMIN, verified: false }]) {
      const db = dbAs(env, who);
      for (const email of [PEOPLE.a1.email, PEOPLE.a2.email, PEOPLE.b1.email]) await assertFails(deleteDoc(doc(db, PEOPLE_COL, email)));
    }
    await assertFails(deleteDoc(doc(dbAnon(env), PEOPLE_COL, PEOPLE.a1.email)));
    for (const p of Object.values(PEOPLE)) expect(await exists(`${PEOPLE_COL}/${p.email}`)).toBe(true);
  });

  it("관리 화면이 보내는 모양: 배정된 모든 프로젝트에서 빼기 + 사람 문서 지우기를 한 묶음으로. 전부 되거나 전부 안 된다", async () => {
    const db = dbAs(env, ADMIN);
    const email = PEOPLE.a1.email;
    // 틀린 묶음(빼면서 다른 고객사의 사람을 끼워 넣음)은 통째로 거절되고 사람 문서도 그대로다.
    const bad = writeBatch(db);
    bad.update(doc(db, P, PROJECT_A1), { memberEmails: arrayRemove(email) });
    bad.update(doc(db, P, PROJECT_A2), { memberEmails: [PEOPLE.b1.email] });
    bad.delete(doc(db, PEOPLE_COL, email));
    await assertFails(bad.commit());
    expect(await exists(`${PEOPLE_COL}/${email}`)).toBe(true);
    expect((await projectData(PROJECT_A1))?.memberEmails).toContain(email);

    const batch = writeBatch(db);
    batch.update(doc(db, P, PROJECT_A1), { memberEmails: arrayRemove(email) });
    batch.update(doc(db, P, PROJECT_A2), { memberEmails: arrayRemove(email) });
    batch.delete(doc(db, PEOPLE_COL, email));
    await assertSucceeds(batch.commit());
    expect((await projectData(PROJECT_A1))?.memberEmails).toEqual([PEOPLE.a2.email, INVITED.email]);
    expect((await projectData(PROJECT_A2))?.memberEmails).toEqual([]);
    expect(await exists(`${PEOPLE_COL}/${email}`)).toBe(false);
    await expectClosed(PEOPLE.a1, PROJECT_A1);
    await expectClosed(PEOPLE.a1, PROJECT_A2);
  });

  it("지운 이메일을 다른 고객사의 사람으로 다시 등록해도 예전 고객사의 프로젝트는 열리지 않는다(명단에 이메일이 남아 있어도)", async () => {
    const db = dbAs(env, ADMIN);
    const email = PEOPLE.a2.email;
    // 지우기 전에는 다른 고객사로 옮길 길이 없다.
    await assertFails(setDoc(doc(db, PEOPLE_COL, email), { email, name: "도하늘", clientId: CLIENT_B, clientName: B_NAME, active: true, createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, PEOPLE_COL, email), { clientId: CLIENT_B }));

    // 명단은 일부러 그대로 둔 채 사람 문서만 지우고, 고객 B 의 사람으로 다시 만든다.
    await assertSucceeds(deleteDoc(doc(db, PEOPLE_COL, email)));
    await assertSucceeds(setDoc(doc(db, PEOPLE_COL, email), { email, name: "도하늘", clientId: CLIENT_B, clientName: B_NAME, active: true, createdAt: serverTimestamp() }));
    expect((await projectData(PROJECT_A1))?.memberEmails).toContain(email);

    const who = PEOPLE.a2;
    await expectClosed(who, PROJECT_A1);
    await expectClosed(who, PROJECT_A2);
    const me = dbAs(env, who);
    // 예전 고객사를 적은 목록 질의는 거절되고, 새 고객사를 적은 질의에는 예전 프로젝트가 없다.
    await assertFails(getDocs(mine(me, email, CLIENT_A)));
    expect((await assertSucceeds(getDocs(mine(me, email, CLIENT_B)))).size).toBe(0);
    // 아직 고객 B 의 프로젝트에 배정되지 않았으므로 B 의 것도 보이지 않는다.
    await expectClosed(who, PROJECT_B1);

    // 고객 B 의 프로젝트에 배정하면 그 프로젝트만 본다. 고객 A 의 프로젝트에는 배정할 수 없다.
    await assertFails(updateDoc(doc(db, P, PROJECT_A2), { memberEmails: arrayUnion(email) }));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_B1), { memberEmails: arrayUnion(email) }));
    await assertSucceeds(getDoc(doc(me, P, PROJECT_B1)));
    await assertSucceeds(getBytes(ref(storageAs(env, who), file(PROJECT_B1))));
    expect((await assertSucceeds(getDocs(mine(me, email, CLIENT_B)))).docs.map((d) => d.id)).toEqual([PROJECT_B1]);
    await expectClosed(who, PROJECT_A1);
  });

  it("남는 틈을 그대로 적어 둔다: 명단에 이메일을 남긴 채 같은 고객사로 다시 등록하면 예전 배정이 되살아난다(그래서 화면은 한 묶음으로 뺀다)", async () => {
    const db = dbAs(env, ADMIN);
    const email = PEOPLE.a2.email;
    await assertSucceeds(deleteDoc(doc(db, PEOPLE_COL, email)));
    await expectClosed(PEOPLE.a2, PROJECT_A1);
    await assertSucceeds(setDoc(doc(db, PEOPLE_COL, email), { email, name: "도하늘", clientId: CLIENT_A, clientName: "새벽꽃집", active: true, createdAt: serverTimestamp() }));
    // 같은 고객사 · 같은 이메일이므로 고객사 사이의 벽은 그대로다. 다만 예전 배정이 다시 살아난다.
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.a2), P, PROJECT_A1)));
    await assertFails(getDoc(doc(dbAs(env, PEOPLE.a2), P, PROJECT_B1)));
  });
});

describe("23. 고객사 지우기: 관리자만. 지운 고객사에는 사람도 프로젝트도 만들 수 없다", () => {
  const empty = "client-empty";
  beforeEach(async () => {
    await asAdmin(env, async (db) => {
      await setDoc(doc(db, CLIENTS, empty), { name: "빈 고객사", active: true, createdAt: Timestamp.now() });
    });
  });

  it("관리자는 고객사 문서를 지운다. 고치기는 여전히 없다", async () => {
    const db = dbAs(env, ADMIN);
    await assertFails(updateDoc(doc(db, CLIENTS, empty), { name: "바꾼 이름" }));
    await assertFails(updateDoc(doc(db, CLIENTS, empty), { active: false }));
    await assertSucceeds(deleteDoc(doc(db, CLIENTS, empty)));
    expect(await exists(`${CLIENTS}/${empty}`)).toBe(false);
    expect((await assertSucceeds(getDocs(collection(db, CLIENTS)))).size).toBe(2);
  });

  it("관리자가 아닌 사람은 고객사를 지울 수 없다: 그 고객사의 사람 · 다른 고객 · 등록 안 된 사람 · 인증 전 관리자 이메일 · 로그인 없음", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.b1, STRANGER, { ...ADMIN, verified: false }, { uid: "x", email: "xadmin@studio.example" }]) {
      const db = dbAs(env, who);
      for (const id of [CLIENT_A, CLIENT_B, empty]) await assertFails(deleteDoc(doc(db, CLIENTS, id)));
    }
    await assertFails(deleteDoc(doc(dbAnon(env), CLIENTS, empty)));
    for (const id of [CLIENT_A, CLIENT_B, empty]) expect(await exists(`${CLIENTS}/${id}`)).toBe(true);
  });

  it("지운 고객사에는 사람도 프로젝트도 만들 수 없다(닫히는 쪽으로 틀린다)", async () => {
    const db = dbAs(env, ADMIN);
    await assertSucceeds(deleteDoc(doc(db, CLIENTS, empty)));
    const email = "new@empty.example.com";
    await assertFails(setDoc(doc(db, PEOPLE_COL, email), { email, name: "새사람", clientId: empty, clientName: "빈 고객사", active: true, createdAt: serverTimestamp() }));
    await assertFails(
      setDoc(doc(db, P, "newProject0000000007"), {
        clientId: empty,
        title: "새 프로젝트",
        state: "진행 중",
        headline: "",
        week: 0,
        weeksTotal: 0,
        askOpen: 0,
        updatedAt: serverTimestamp(),
        deliveredAt: null,
        memberEmails: [],
      }),
    );
  });

  it("남는 틈을 그대로 적어 둔다: 규칙은 「비어 있는 고객사인가」를 확인하지 못한다. 그래도 고객사 사이의 벽은 그대로다", async () => {
    // 관리 화면은 지우기 직전에 프로젝트와 사람을 다시 읽어 남아 있으면 지우지 않는다. 여기서는 화면을 거치지 않고 지운다.
    await assertSucceeds(deleteDoc(doc(dbAs(env, ADMIN), CLIENTS, CLIENT_B)));
    // 그 고객사의 사람은 자기 프로젝트를 여전히 보고, 다른 고객사의 것은 여전히 보지 못한다.
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.b1), P, PROJECT_B1)));
    await expectClosed(PEOPLE.b1, PROJECT_A1);
    await expectClosed(PEOPLE.a1, PROJECT_B1);
    // 관리자는 그 프로젝트를 여전히 읽고, 배정을 해제하거나 지움 표시를 할 수 있다(접근을 끊을 길이 남아 있다).
    const db = dbAs(env, ADMIN);
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_B1), { memberEmails: arrayRemove(PEOPLE.b1.email) }));
    await assertSucceeds(updateDoc(doc(db, P, PROJECT_B1), mark()));
    await expectClosed(PEOPLE.b1, PROJECT_B1);
  });
});
