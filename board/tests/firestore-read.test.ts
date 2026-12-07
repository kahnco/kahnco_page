import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  arrayRemove,
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, LEGACY_COLLECTIONS, SUBCOLLECTIONS } from "../model";
import {
  ALL_PROJECTS,
  asAdmin,
  ASK_ITEM,
  CLIENT_A,
  CLIENT_B,
  createEnv,
  dbAnon,
  dbAs,
  MEDIA_ID,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  SEEDED_ANSWER,
  SEEDED_EVENT,
  seedFirestore,
  STRANGER,
} from "./helpers";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});
beforeEach(async () => {
  await seedFirestore(env);
});
afterAll(async () => {
  await env.cleanup();
});

const P = COLLECTIONS.projects;
const SUBS = Object.values(SUBCOLLECTIONS);

/** 화면이 쓰는 올바른 목록 질의: 내가 들어 있고, 내 고객사의 프로젝트. */
function myProjects(db: Firestore, email: string, clientId: string) {
  return query(
    collection(db, P),
    where("memberEmails", "array-contains", email),
    where("clientId", "==", clientId),
  );
}

async function ids(q: ReturnType<typeof myProjects>) {
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.id).sort();
}

describe("1. 로그인하지 않은 사람은 아무것도 읽지 못한다", () => {
  it("프로젝트 목록 · 프로젝트 문서 · 항목 · 답 · 그림 정보 · 열람 기록", async () => {
    const db = dbAnon(env);
    await assertFails(getDocs(collection(db, P)));
    await assertFails(
      getDocs(query(collection(db, P), where("memberEmails", "array-contains", PEOPLE.a1.email))),
    );
    for (const pid of ALL_PROJECTS) {
      await assertFails(getDoc(doc(db, P, pid)));
      for (const sub of SUBS) {
        await assertFails(getDocs(collection(db, P, pid, sub)));
      }
      await assertFails(getDoc(doc(db, P, pid, "items", ASK_ITEM)));
      await assertFails(getDoc(doc(db, P, pid, "answers", SEEDED_ANSWER)));
      await assertFails(getDoc(doc(db, P, pid, "media", MEDIA_ID)));
      await assertFails(getDoc(doc(db, P, pid, "events", SEEDED_EVENT)));
    }
  });

  it("사람 · 고객사 문서", async () => {
    const db = dbAnon(env);
    await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
    await assertFails(getDocs(collection(db, COLLECTIONS.people)));
    await assertFails(getDoc(doc(db, COLLECTIONS.clients, CLIENT_A)));
    await assertFails(getDocs(collection(db, COLLECTIONS.clients)));
  });
});

describe("2. 고객 A 의 사람은 고객 B 의 프로젝트를 어떤 길로도 읽지 못한다", () => {
  it("번호로 직접 읽기: 프로젝트 문서 · 항목 · 답 · 그림 정보 · 열람 기록", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(getDoc(doc(db, P, PROJECT_B1)));
    await assertFails(getDoc(doc(db, P, PROJECT_B1, "items", ASK_ITEM)));
    await assertFails(getDoc(doc(db, P, PROJECT_B1, "answers", SEEDED_ANSWER)));
    await assertFails(getDoc(doc(db, P, PROJECT_B1, "media", MEDIA_ID)));
    await assertFails(getDoc(doc(db, P, PROJECT_B1, "events", SEEDED_EVENT)));
  });

  it("컬렉션 질의: 고객 B 프로젝트 아래의 목록", async () => {
    const db = dbAs(env, PEOPLE.a1);
    for (const sub of SUBS) {
      await assertFails(getDocs(collection(db, P, PROJECT_B1, sub)));
      await assertFails(getDocs(query(collection(db, P, PROJECT_B1, sub), limit(1))));
    }
  });

  it("컬렉션 그룹 질의: 조건이 있든 없든, 자기 것을 달라고 해도 전부 거절", async () => {
    for (const who of [PEOPLE.a1, PEOPLE.b1]) {
      const db = dbAs(env, who);
      for (const sub of SUBS) {
        await assertFails(getDocs(collectionGroup(db, sub)));
        await assertFails(getDocs(query(collectionGroup(db, sub), limit(1))));
      }
      await assertFails(
        getDocs(query(collectionGroup(db, "answers"), where("byUid", "==", who.uid))),
      );
      await assertFails(
        getDocs(query(collectionGroup(db, "events"), where("byUid", "==", who.uid))),
      );
      await assertFails(
        getDocs(
          query(
            collectionGroup(db, P),
            where("memberEmails", "array-contains", who.email),
            where("clientId", "==", who.clientId),
          ),
        ),
      );
    }
  });

  it("같은 고객사여도 목록에 없는 프로젝트는 읽지 못한다", async () => {
    const db = dbAs(env, PEOPLE.a2);
    await assertFails(getDoc(doc(db, P, PROJECT_A2)));
    await assertFails(getDocs(collection(db, P, PROJECT_A2, "items")));
    await assertFails(getDocs(collection(db, P, PROJECT_A2, "answers")));
    await assertFails(getDocs(collection(db, P, PROJECT_A2, "media")));
  });

  it("실수로 다른 고객사 사람을 목록에 넣어도 고객사가 다르면 읽지 못한다", async () => {
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_B1), {
        memberEmails: [PEOPLE.b1.email, PEOPLE.a1.email],
      });
    });
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(getDoc(doc(db, P, PROJECT_B1)));
    await assertFails(getDocs(collection(db, P, PROJECT_B1, "items")));
    await assertFails(getDocs(collection(db, P, PROJECT_B1, "answers")));
    await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_B)));
    expect(await ids(myProjects(db, PEOPLE.a1.email, CLIENT_A))).toEqual([PROJECT_A1, PROJECT_A2]);
  });

  it("로그인은 했지만 등록되지 않은 사람은 아무 프로젝트도 읽지 못한다", async () => {
    const db = dbAs(env, STRANGER);
    for (const pid of ALL_PROJECTS) {
      await assertFails(getDoc(doc(db, P, pid)));
      await assertFails(getDocs(collection(db, P, pid, "items")));
    }
    await assertFails(getDocs(myProjects(db, STRANGER.email, CLIENT_A)));
    // 자기 이메일의 사람 문서는 물어볼 수 있지만, 등록이 없으니 빈 결과다.
    const own = await assertSucceeds(getDoc(doc(db, COLLECTIONS.people, STRANGER.email)));
    expect(own.exists()).toBe(false);
    await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
  });
});

describe("3. 자기 프로젝트만 정확히 보인다", () => {
  it("프로젝트가 둘인 사람은 둘 다, 하나인 사람은 하나만", async () => {
    expect(await ids(myProjects(dbAs(env, PEOPLE.a1), PEOPLE.a1.email, CLIENT_A))).toEqual([
      PROJECT_A1,
      PROJECT_A2,
    ]);
    expect(await ids(myProjects(dbAs(env, PEOPLE.a2), PEOPLE.a2.email, CLIENT_A))).toEqual([
      PROJECT_A1,
    ]);
    expect(await ids(myProjects(dbAs(env, PEOPLE.b1), PEOPLE.b1.email, CLIENT_B))).toEqual([
      PROJECT_B1,
    ]);
  });

  it("자기 프로젝트의 문서 · 항목 · 답 · 그림 정보를 읽는다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    for (const pid of [PROJECT_A1, PROJECT_A2]) {
      const snap = await assertSucceeds(getDoc(doc(db, P, pid)));
      expect(snap.exists()).toBe(true);
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "items")))).size).toBe(2);
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "answers")))).size).toBe(1);
      expect((await assertSucceeds(getDocs(collection(db, P, pid, "media")))).size).toBe(1);
      await assertSucceeds(getDoc(doc(db, P, pid, "items", ASK_ITEM)));
    }
  });

  it("자기 사람 문서는 읽고, 남의 사람 문서와 사람 목록은 읽지 못한다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const mine = await assertSucceeds(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
    expect(mine.data()?.clientId).toBe(CLIENT_A);
    await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.a2.email)));
    await assertFails(getDoc(doc(db, COLLECTIONS.people, PEOPLE.b1.email)));
    await assertFails(getDocs(collection(db, COLLECTIONS.people)));
    await assertFails(
      getDocs(query(collection(db, COLLECTIONS.people), where("clientId", "==", CLIENT_A))),
    );
  });

  it("목록에서 빠지면 같은 로그인으로도 바로 읽지 못한다", async () => {
    const db = dbAs(env, PEOPLE.a2);
    await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)));
    await assertSucceeds(getDocs(collection(db, P, PROJECT_A1, "items")));

    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_A1), { memberEmails: arrayRemove(PEOPLE.a2.email) });
    });

    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(collection(db, P, PROJECT_A1, "items")));
    await assertFails(getDocs(collection(db, P, PROJECT_A1, "answers")));
    await assertFails(getDoc(doc(db, P, PROJECT_A1, "media", MEDIA_ID)));
    expect(await ids(myProjects(db, PEOPLE.a2.email, CLIENT_A))).toEqual([]);
    // 남아 있는 사람은 그대로 본다.
    await assertSucceeds(getDoc(doc(dbAs(env, PEOPLE.a1), P, PROJECT_A1)));
  });

  it("사람을 잠그면(active=false) 목록에 남아 있어도 바로 읽지 못한다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertSucceeds(getDoc(doc(db, P, PROJECT_A1)));
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.people, PEOPLE.a1.email), { active: false });
    });
    await assertFails(getDoc(doc(db, P, PROJECT_A1)));
    await assertFails(getDocs(collection(db, P, PROJECT_A2, "items")));
    await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_A)));
  });
});

describe("7. 예전 컬렉션과 규칙에 없는 경로는 누구에게나 거절된다", () => {
  const contexts = (): Array<[string, Firestore]> => [
    ["로그인 안 함", dbAnon(env)],
    ["고객 A 의 사람", dbAs(env, PEOPLE.a1)],
    ["등록되지 않은 사람", dbAs(env, STRANGER)],
  ];

  it("예전 컬렉션 4개: 읽기 · 목록 · 쓰기", async () => {
    for (const [, db] of contexts()) {
      for (const name of LEGACY_COLLECTIONS) {
        await assertFails(getDoc(doc(db, name, "legacy-1")));
        await assertFails(getDocs(collection(db, name)));
        await assertFails(getDocs(query(collection(db, name), limit(1))));
        await assertFails(setDoc(doc(db, name, "new-doc"), { keyword: "x" }));
        await assertFails(setDoc(doc(db, name, "legacy-1"), { keyword: "x" }));
        await assertFails(getDoc(doc(db, name, "legacy-1", "sub", "x")));
      }
    }
  });

  it("규칙에 없는 경로와 고객사 문서: 읽기 · 목록 · 쓰기", async () => {
    for (const [, db] of contexts()) {
      await assertFails(getDoc(doc(db, "somethingElse", "x")));
      await assertFails(getDocs(collection(db, "somethingElse")));
      await assertFails(setDoc(doc(db, "somethingElse", "y"), { v: 1 }));
      await assertFails(setDoc(doc(db, "projects", "y"), { v: 1 }));
      await assertFails(getDoc(doc(db, P, PROJECT_A1, "secrets", "x")));
      await assertFails(setDoc(doc(db, P, PROJECT_A1, "secrets", "x"), { v: 1 }));
      await assertFails(getDoc(doc(db, COLLECTIONS.clients, CLIENT_A)));
      await assertFails(getDocs(collection(db, COLLECTIONS.clients)));
      await assertFails(setDoc(doc(db, COLLECTIONS.clients, "new"), { name: "x" }));
    }
  });
});

describe("8. 목록 질의는 조건이 맞아야만 통과한다", () => {
  it("조건 없는 프로젝트 목록은 거절", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(getDocs(collection(db, P)));
    await assertFails(getDocs(query(collection(db, P), limit(1))));
  });

  it("조건이 하나만 있으면 거절", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(
      getDocs(query(collection(db, P), where("memberEmails", "array-contains", PEOPLE.a1.email))),
    );
    await assertFails(getDocs(query(collection(db, P), where("clientId", "==", CLIENT_A))));
  });

  it("남의 이메일이나 남의 고객사로 묻는 목록은 거절", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertFails(getDocs(myProjects(db, PEOPLE.b1.email, CLIENT_B)));
    await assertFails(getDocs(myProjects(db, PEOPLE.b1.email, CLIENT_A)));
    await assertFails(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_B)));
    await assertFails(getDocs(myProjects(db, PEOPLE.a2.email, CLIENT_A)));
    await assertFails(
      getDocs(
        query(
          collection(db, P),
          where("memberEmails", "array-contains-any", [PEOPLE.a1.email, PEOPLE.b1.email]),
          where("clientId", "==", CLIENT_A),
        ),
      ),
    );
    await assertFails(
      getDocs(
        query(
          collection(db, P),
          where("memberEmails", "array-contains", PEOPLE.a1.email),
          where("clientId", "in", [CLIENT_A, CLIENT_B]),
        ),
      ),
    );
  });

  it("올바른 조건이면 통과", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertSucceeds(getDocs(myProjects(db, PEOPLE.a1.email, CLIENT_A)));
  });
});
