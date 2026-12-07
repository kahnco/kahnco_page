import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../model";
import {
  asAdmin,
  ASK_ITEM,
  CLIENT_B,
  createEnv,
  dbAnon,
  dbAs,
  DONE_ITEM,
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

/** 고객 A 의 a1 이 쓰는 올바른 답. */
function goodAnswer(who: { uid: string; email: string; name: string } = PEOPLE.a1) {
  return {
    itemId: ASK_ITEM,
    choice: "30분 간격",
    memo: "",
    byUid: who.uid,
    byEmail: who.email,
    byName: who.name,
    at: serverTimestamp(),
  };
}

function goodEvent(uid: string = PEOPLE.a1.uid) {
  return { type: "view", byUid: uid, at: serverTimestamp() };
}

describe("4. 답은 자기 프로젝트의 질문에 만들기만 된다", () => {
  it("자기 프로젝트의 질문에 답을 만든다. 시각은 서버 시각으로 남는다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const ref = doc(db, P, PROJECT_A1, "answers", "answer-new");
    await assertSucceeds(setDoc(ref, goodAnswer()));
    const saved = (await getDoc(ref)).data();
    expect(saved?.byUid).toBe(PEOPLE.a1.uid);
    expect(saved?.at).toBeInstanceOf(Timestamp);
    // 메모만 적은 답도 된다.
    await assertSucceeds(
      addDoc(collection(db, P, PROJECT_A1, "answers"), {
        ...goodAnswer(),
        choice: "",
        memo: "다른 방식으로 해 주세요",
      }),
    );
  });

  it("한 번 만든 답은 다시 쓰거나 고치거나 지울 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const ref = doc(db, P, PROJECT_A1, "answers", "answer-new");
    await assertSucceeds(setDoc(ref, goodAnswer()));
    await assertFails(setDoc(ref, goodAnswer()));
    await assertFails(setDoc(ref, { ...goodAnswer(), choice: "1시간 간격" }));
    await assertFails(updateDoc(ref, { choice: "1시간 간격" }));
    await assertFails(updateDoc(ref, { memo: "고침" }));
    await assertFails(deleteDoc(ref));
    // 남이 쓴 답도 마찬가지.
    const other = doc(db, P, PROJECT_A1, "answers", SEEDED_ANSWER);
    await assertFails(updateDoc(other, { choice: "1시간 간격" }));
    await assertFails(deleteDoc(other));
    expect((await getDoc(ref)).data()?.choice).toBe("30분 간격");
  });

  it("다른 프로젝트에는 답을 쓸 수 없다", async () => {
    // 다른 고객사의 프로젝트.
    await assertFails(
      setDoc(doc(dbAs(env, PEOPLE.a1), P, PROJECT_B1, "answers", "x"), goodAnswer()),
    );
    // 같은 고객사지만 목록에 없는 프로젝트.
    await assertFails(
      setDoc(doc(dbAs(env, PEOPLE.a2), P, PROJECT_A2, "answers", "x"), goodAnswer(PEOPLE.a2)),
    );
    // 로그인 안 함, 등록되지 않은 사람.
    await assertFails(
      setDoc(doc(dbAnon(env), P, PROJECT_A1, "answers", "x"), goodAnswer()),
    );
    await assertFails(
      setDoc(doc(dbAs(env, STRANGER), P, PROJECT_A1, "answers", "x"), {
        ...goodAnswer(),
        byUid: STRANGER.uid,
        byEmail: STRANGER.email,
      }),
    );
  });

  it("목록에서 빠진 직후에는 답을 쓸 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a2);
    await assertSucceeds(
      setDoc(doc(db, P, PROJECT_A1, "answers", "before"), goodAnswer(PEOPLE.a2)),
    );
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, P, PROJECT_A1), { memberEmails: [PEOPLE.a1.email] });
    });
    await assertFails(setDoc(doc(db, P, PROJECT_A1, "answers", "after"), goodAnswer(PEOPLE.a2)));
  });

  it("남의 번호 · 이메일 · 이름으로는 쓸 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const col = collection(db, P, PROJECT_A1, "answers");
    await assertFails(addDoc(col, { ...goodAnswer(), byUid: PEOPLE.a2.uid }));
    await assertFails(addDoc(col, { ...goodAnswer(), byEmail: PEOPLE.a2.email }));
    await assertFails(addDoc(col, { ...goodAnswer(), byEmail: "someone@example.com" }));
    await assertFails(addDoc(col, { ...goodAnswer(), byName: PEOPLE.a2.name }));
    await assertFails(addDoc(col, { ...goodAnswer(), byName: "칸코테크" }));
  });

  it("로그인 표의 이메일이 등록된 이메일과 다르면 쓸 수 없다", async () => {
    const db = dbAs(env, { uid: PEOPLE.a1.uid, email: "changed@example.com" });
    const col = collection(db, P, PROJECT_A1, "answers");
    await assertFails(addDoc(col, { ...goodAnswer(), byEmail: "changed@example.com" }));
    await assertFails(addDoc(col, goodAnswer()));
  });

  it("이메일 인증을 마치지 않은 계정은 답도 열람 기록도 쓸 수 없다", async () => {
    const db = dbAs(env, { ...PEOPLE.a1, verified: false });
    await assertFails(addDoc(collection(db, P, PROJECT_A1, "answers"), goodAnswer()));
    await assertFails(addDoc(collection(db, P, PROJECT_A1, "events"), goodEvent()));
  });

  it("시각을 지어낼 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const col = collection(db, P, PROJECT_A1, "answers");
    await assertFails(addDoc(col, { ...goodAnswer(), at: Timestamp.fromDate(new Date("2026-01-01")) }));
    await assertFails(addDoc(col, { ...goodAnswer(), at: Timestamp.fromMillis(Date.now() + 86400000) }));
    await assertFails(addDoc(col, { ...goodAnswer(), at: "2026-12-07" }));
    const { at: _at, ...withoutAt } = goodAnswer();
    await assertFails(addDoc(col, withoutAt));
  });

  it("정해진 필드와 길이를 벗어나면 쓸 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const col = collection(db, P, PROJECT_A1, "answers");
    await assertFails(addDoc(col, { ...goodAnswer(), approved: true }));
    await assertFails(addDoc(col, { ...goodAnswer(), choice: "", memo: "" }));
    await assertFails(addDoc(col, { ...goodAnswer(), memo: "가".repeat(2001) }));
    await assertFails(addDoc(col, { ...goodAnswer(), choice: "가".repeat(201) }));
    await assertFails(addDoc(col, { ...goodAnswer(), choice: 1 }));
    const { memo: _memo, ...withoutMemo } = goodAnswer();
    await assertFails(addDoc(col, withoutMemo));
  });

  it("질문이 아닌 항목이나 없는 항목에는 답할 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const col = collection(db, P, PROJECT_A1, "answers");
    await assertFails(addDoc(col, { ...goodAnswer(), itemId: DONE_ITEM }));
    await assertFails(addDoc(col, { ...goodAnswer(), itemId: "no-such-item" }));
    await assertFails(addDoc(col, { ...goodAnswer(), itemId: "" }));
  });

  it("프로젝트 · 항목 · 그림 정보 · 사람 · 고객사는 전혀 쓸 수 없다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    // 프로젝트 문서.
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { headline: "바꿈" }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1), { memberEmails: arrayUnion("friend@example.com") }));
    await assertFails(updateDoc(doc(db, P, PROJECT_B1), { memberEmails: arrayUnion(PEOPLE.a1.email) }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1)));
    await assertFails(
      setDoc(doc(db, P, "projNEWxxxxxxxxxxxxx"), {
        clientId: PEOPLE.a1.clientId,
        title: "내가 만든 프로젝트",
        memberEmails: [PEOPLE.a1.email],
      }),
    );
    // 항목.
    await assertFails(setDoc(doc(db, P, PROJECT_A1, "items", "item-new"), { kind: "ask", title: "x" }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1, "items", ASK_ITEM), { title: "바꿈" }));
    await assertFails(updateDoc(doc(db, P, PROJECT_A1, "items", DONE_ITEM), { kind: "ask" }));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "items", ASK_ITEM)));
    // 그림 정보.
    await assertFails(setDoc(doc(db, P, PROJECT_A1, "media", "media-new"), { path: "x" }));
    await assertFails(
      updateDoc(doc(db, P, PROJECT_A1, "media", MEDIA_ID), {
        path: `${P}/${PROJECT_B1}/media/media-1.png`,
      }),
    );
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "media", MEDIA_ID)));
    // 사람: 자기 문서도 고칠 수 없다(고객사 바꾸기, 다시 살리기).
    await assertFails(updateDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email), { clientId: CLIENT_B }));
    await assertFails(updateDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email), { name: "다른 이름" }));
    await assertFails(deleteDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email)));
    // 고객사.
    await assertFails(setDoc(doc(db, COLLECTIONS.clients, "client-new"), { name: "x", active: true }));
  });

  it("등록되지 않은 사람이 스스로 사람 문서를 만들어 들어올 수 없다", async () => {
    const db = dbAs(env, STRANGER);
    await assertFails(
      setDoc(doc(db, COLLECTIONS.people, STRANGER.email), {
        email: STRANGER.email,
        name: "낯선 사람",
        clientId: CLIENT_B,
        active: true,
      }),
    );
    await assertFails(getDoc(doc(db, P, PROJECT_B1)));
  });
});

describe("5. 열람 기록은 자기 번호로, 자기 프로젝트에, 만들기만 된다", () => {
  it("자기 프로젝트에 열람 기록을 만든다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    await assertSucceeds(addDoc(collection(db, P, PROJECT_A1, "events"), goodEvent()));
    await assertSucceeds(
      addDoc(collection(db, P, PROJECT_A2, "events"), { ...goodEvent(), type: "media" }),
    );
  });

  it("남의 번호로는 만들 수 없다", async () => {
    const col = collection(dbAs(env, PEOPLE.a1), P, PROJECT_A1, "events");
    await assertFails(addDoc(col, goodEvent(PEOPLE.a2.uid)));
    await assertFails(addDoc(col, goodEvent(PEOPLE.b1.uid)));
  });

  it("다른 프로젝트에는 만들 수 없다", async () => {
    await assertFails(
      addDoc(collection(dbAs(env, PEOPLE.a1), P, PROJECT_B1, "events"), goodEvent()),
    );
    await assertFails(
      addDoc(collection(dbAs(env, PEOPLE.a2), P, PROJECT_A2, "events"), goodEvent(PEOPLE.a2.uid)),
    );
    await assertFails(
      addDoc(collection(dbAnon(env), P, PROJECT_A1, "events"), goodEvent()),
    );
    await assertFails(
      addDoc(collection(dbAs(env, STRANGER), P, PROJECT_A1, "events"), goodEvent(STRANGER.uid)),
    );
  });

  it("시각 · 종류 · 필드를 지어낼 수 없다", async () => {
    const col = collection(dbAs(env, PEOPLE.a1), P, PROJECT_A1, "events");
    await assertFails(addDoc(col, { ...goodEvent(), at: Timestamp.fromDate(new Date("2026-01-01")) }));
    await assertFails(addDoc(col, { ...goodEvent(), type: "login" }));
    await assertFails(addDoc(col, { ...goodEvent(), note: "덧붙임" }));
    await assertFails(addDoc(col, { type: "view", byUid: PEOPLE.a1.uid }));
  });

  it("읽기 · 고치기 · 지우기는 자기 프로젝트의 것이어도 안 된다", async () => {
    const db = dbAs(env, PEOPLE.a1);
    const mine = doc(db, P, PROJECT_A1, "events", "event-mine");
    await assertSucceeds(setDoc(mine, goodEvent()));
    await assertFails(getDoc(mine));
    await assertFails(getDocs(collection(db, P, PROJECT_A1, "events")));
    await assertFails(setDoc(mine, goodEvent()));
    await assertFails(updateDoc(mine, { type: "media" }));
    await assertFails(deleteDoc(mine));
    await assertFails(getDoc(doc(db, P, PROJECT_A1, "events", SEEDED_EVENT)));
    await assertFails(deleteDoc(doc(db, P, PROJECT_A1, "events", SEEDED_EVENT)));
  });
});
