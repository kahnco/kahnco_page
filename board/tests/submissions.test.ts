import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, SUBCOLLECTIONS } from "../model";
import { ADMIN, asAdmin, createEnv, dbAs, PEOPLE, PROJECT_A1, PROJECT_A2, PROJECT_B1, seedFirestore, STRANGER, type Who } from "./helpers";

// 고객이 「진행해 주실 절차」의 단계에서 글 · 「다 했습니다」를 보내는 규칙.
// A1 · B1 에는 글 칸 duns 와 다 했습니다 칸 duns-done 이 있고, A2 에는 없다.

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});
beforeEach(async () => {
  await seedFirestore(env);
  await asAdmin(env, async (db) => {
    for (const pid of [PROJECT_A1, PROJECT_B1]) await updateDoc(doc(db, COLLECTIONS.projects, pid), { submitKeys: ["duns", "duns-done"] });
  });
});
afterAll(async () => {
  await env.cleanup();
});

const subs = (who: Who, pid: string) => collection(dbAs(env, who), COLLECTIONS.projects, pid, SUBCOLLECTIONS.submissions);
const text = (who: Who & { name?: string }, over: Record<string, unknown> = {}) => ({
  stepKey: "duns",
  kind: "text",
  value: "123456789",
  note: "",
  byUid: who.uid,
  byEmail: who.email,
  byName: who.name ?? "",
  at: serverTimestamp(),
  ...over,
});
const done = (who: Who & { name?: string }, over: Record<string, unknown> = {}) => text(who, { stepKey: "duns-done", kind: "done", value: "", note: "신청했습니다", ...over });

describe("단계에서 보낸 글 · 다 했습니다 (Firestore)", () => {
  it("배정된 고객이 글과 다 했습니다를 만들고, 같은 프로젝트의 고객과 관리자가 읽는다. 다른 고객사는 읽지 못한다", async () => {
    await assertSucceeds(addDoc(subs(PEOPLE.a1, PROJECT_A1), text(PEOPLE.a1)));
    await assertSucceeds(addDoc(subs(PEOPLE.a1, PROJECT_A1), done(PEOPLE.a1)));
    await assertSucceeds(addDoc(subs(PEOPLE.a1, PROJECT_A1), done(PEOPLE.a1, { note: "" })));
    // 같은 칸에 다시 보내면 새 줄로 쌓인다.
    await assertSucceeds(addDoc(subs(PEOPLE.a2, PROJECT_A1), text(PEOPLE.a2, { value: "987654321" })));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      expect((await assertSucceeds(getDocs(subs(who, PROJECT_A1)))).size).toBe(4);
    }
    await assertFails(getDocs(subs(PEOPLE.b1, PROJECT_A1)));
    await assertFails(getDocs(subs(STRANGER, PROJECT_A1)));
  });

  it("관리자 · 다른 고객사 · 등록되지 않은 사람은 만들지 못한다", async () => {
    await assertFails(addDoc(subs(ADMIN, PROJECT_A1), text(ADMIN)));
    await assertFails(addDoc(subs(PEOPLE.b1, PROJECT_A1), text(PEOPLE.b1)));
    await assertFails(addDoc(subs(STRANGER, PROJECT_A1), text(STRANGER)));
  });

  it("남의 이름 · 지어낸 시각 · 판에 없는 칸 · 모르는 종류 · 빈 글 · 200자 넘는 글 · 모르는 필드는 거절된다", async () => {
    const a1 = PEOPLE.a1;
    for (const over of [
      { byUid: PEOPLE.a2.uid },
      { byEmail: PEOPLE.a2.email },
      { byName: "다른 이름" },
      { at: Timestamp.fromMillis(0) },
      { stepKey: "other" },
      { stepKey: 3 },
      { kind: "file" },
      { kind: "password" },
      { value: "" },
      { value: 123456789 },
      { value: "가".repeat(201) },
      { note: "메모" }, // 글 칸에는 메모가 없다
      { extra: true },
    ]) {
      await assertFails(addDoc(subs(a1, PROJECT_A1), text(a1, over)));
    }
    await assertSucceeds(addDoc(subs(a1, PROJECT_A1), text(a1, { value: "가".repeat(200) })));
    for (const over of [{ value: "123456789" }, { note: "가".repeat(201) }, { note: null }]) {
      await assertFails(addDoc(subs(a1, PROJECT_A1), done(a1, over)));
    }
    const { note: _, ...noNote } = text(a1);
    await assertFails(addDoc(subs(a1, PROJECT_A1), noNote));
    // 판에 글 칸이 없는 프로젝트.
    await assertFails(addDoc(subs(a1, PROJECT_A2), text(a1)));
  });

  it("카드 번호 · 주민번호처럼 긴 숫자와 비밀번호 낱말은 글에도 메모에도 거절된다", async () => {
    const a1 = PEOPLE.a1;
    for (const value of ["4111111111111111", "4111 1111 1111 1111", "4111-1111-1111-1111", "카드 5500.0000.0000.0004", "9001011234567", "비밀번호 1234", "비번은 abcd", "Password: x", "패스워드 qwer"]) {
      await assertFails(addDoc(subs(a1, PROJECT_A1), text(a1, { value })));
      await assertFails(addDoc(subs(a1, PROJECT_A1), done(a1, { note: value })));
    }
    // 짧은 숫자(전화 · D-U-N-S · 사업자번호)는 된다.
    for (const value of ["010-1234-5678", "12-345-6789", "123-45-67890"]) {
      await assertSucceeds(addDoc(subs(a1, PROJECT_A1), text(a1, { value })));
    }
  });

  it("한 번 만든 것은 고치거나 지울 수 없다(관리자도)", async () => {
    const made = await addDoc(subs(PEOPLE.a1, PROJECT_A1), text(PEOPLE.a1));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      const d = doc(dbAs(env, who), made.path);
      await assertFails(updateDoc(d, { value: "000000000" }));
      await assertFails(setDoc(d, text(PEOPLE.a1)));
      await assertFails(deleteDoc(d));
    }
  });
});
