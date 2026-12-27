// CTO 보고판 규칙 시험. 합친 규칙(cto-board/firestore.rules · storage.rules)을 CTO 에뮬레이터에 올려 확인한다.
// 이메일은 모두 지어낸 것이다(실제 허락 이메일은 리포에 적지 않는다).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { getBytes, getDownloadURL, listAll, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";

setLogLevel("error");
const ctoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const emu = JSON.parse(readFileSync(resolve(ctoDir, "firebase.json"), "utf8")).emulators;

const READER = { uid: "u-reader", email: "reader@cto.example" };
const READER2 = { uid: "u-reader2", email: "Second@CTO.example" }; // 명단에는 소문자로 들어 있다
const OTHER = { uid: "u-other", email: "someone@else.example" };
const BOARD_PERSON = { uid: "u-board", email: "a1@client.example" };
const BOARD_ADMIN = { uid: "u-admin", email: "admin@studio.example" };

let env: RulesTestEnvironment;

function as(u: { uid: string; email: string }, verified = true) {
  return env.authenticatedContext(u.uid, { email: u.email, email_verified: verified });
}
const fs = (c: ReturnType<RulesTestEnvironment["unauthenticatedContext"]>): Firestore => c.firestore() as unknown as Firestore;
const st = (c: ReturnType<RulesTestEnvironment["unauthenticatedContext"]>): FirebaseStorage => c.storage() as unknown as FirebaseStorage;

const ANSWER = { choice: "A", note: "", savedAt: "2026-12-22T01:00:00.000Z", seenByCto: false };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-kahnco-cto",
    firestore: { rules: readFileSync(resolve(ctoDir, "firestore.rules"), "utf8"), host: emu.firestore.host, port: emu.firestore.port },
    storage: { rules: readFileSync(resolve(ctoDir, "storage.rules"), "utf8"), host: emu.storage.host, port: emu.storage.port },
  });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = fs(c);
    await setDoc(doc(db, "cto_readers", READER.email), { note: "test" });
    await setDoc(doc(db, "cto_readers", READER2.email.toLowerCase()), { note: "test" });
    await setDoc(doc(db, "cto_items", "q1"), { title: "질문", project: "CTO", status: "open", options: [{ key: "A", label: "A" }] });
    await setDoc(doc(db, "cto_items", "w1"), { title: "한 일", project: "CTO", status: "done" });
    await setDoc(doc(db, "cto_entries", "e1"), { title: "보고", ts: "2026-12-22T00:00:00Z" });
    await setDoc(doc(db, "cto_meta", "status"), { lastCheck: "2026-12-22T00:00:00Z", running: [] });
    await setDoc(doc(db, "cto_answers", "q1"), ANSWER);
    await setDoc(doc(db, "cto_seen", "w1"), { at: Timestamp.now() });
    // 고객 현황판 사람 · 관리자 — 고객 현황판에서는 무엇이든 볼 수 있는 사람들
    await setDoc(doc(db, "boardPeople", BOARD_PERSON.email), { active: true, clientId: "c1", name: "가" });
    await setDoc(doc(db, "boardAdmins", BOARD_ADMIN.email), {});
    await uploadBytes(ref(st(c), "cto/proj/a.png"), new Uint8Array([1, 2, 3]), { contentType: "image/png" });
    await uploadBytes(ref(st(c), "elsewhere/b.png"), new Uint8Array([4]), { contentType: "image/png" });
  });
});

const READ_PATHS = [["cto_items", "q1"], ["cto_entries", "e1"], ["cto_meta", "status"], ["cto_answers", "q1"], ["cto_seen", "w1"]] as const;
const COLLS = ["cto_items", "cto_entries", "cto_meta", "cto_answers", "cto_seen"] as const;

describe("허락 이메일은 읽는다", () => {
  for (const u of [READER, READER2]) {
    test(`${u.email}: 문서 · 목록 · 파일`, async () => {
      const db = fs(as(u));
      for (const [c, id] of READ_PATHS) await assertSucceeds(getDoc(doc(db, c, id)));
      for (const c of COLLS) await assertSucceeds(getDocs(collection(db, c)));
      await assertSucceeds(getBytes(ref(st(as(u)), "cto/proj/a.png")));
      await assertSucceeds(getDownloadURL(ref(st(as(u)), "cto/proj/a.png")));
    });
  }
  test("자기 명단 자리는 읽고, 남의 자리 · 명단 목록은 못 읽는다", async () => {
    const db = fs(as(READER));
    await assertSucceeds(getDoc(doc(db, "cto_readers", READER.email)));
    await assertFails(getDoc(doc(db, "cto_readers", READER2.email.toLowerCase())));
    await assertFails(getDocs(collection(db, "cto_readers")));
  });
});

const DENIED: [string, () => ReturnType<RulesTestEnvironment["unauthenticatedContext"]>][] = [
  ["다른 이메일", () => as(OTHER)],
  ["이메일 인증 안 된 허락 이메일", () => as(READER, false)],
  ["비로그인", () => env.unauthenticatedContext()],
  ["고객 현황판 사람", () => as(BOARD_PERSON)],
  ["고객 현황판 관리자", () => as(BOARD_ADMIN)],
];

describe("그 밖의 사람은 아무것도 못 읽는다", () => {
  for (const [name, ctx] of DENIED) {
    test(name, async () => {
      const db = fs(ctx());
      for (const [c, id] of READ_PATHS) await assertFails(getDoc(doc(db, c, id)));
      for (const c of COLLS) await assertFails(getDocs(collection(db, c)));
      await assertFails(getBytes(ref(st(ctx()), "cto/proj/a.png")));
      await assertFails(getDownloadURL(ref(st(ctx()), "cto/proj/a.png")));
      await assertFails(setDoc(doc(db, "cto_answers", "q1"), ANSWER));
      await assertFails(setDoc(doc(db, "cto_seen", "q1"), { at: Timestamp.now() }));
      await assertFails(setDoc(doc(db, "cto_seen", "w1"), { at: Timestamp.now() }));
    });
  }
  test("남의 명단 자리도 못 본다(다른 이메일이 허락 이메일 자리를 물을 때)", async () => {
    await assertFails(getDoc(doc(fs(as(OTHER)), "cto_readers", READER.email)));
  });
});

test("이메일 인증을 마치지 않으면 자기 명단 자리도 못 본다", async () => {
  await assertFails(getDoc(doc(fs(as(READER, false)), "cto_readers", READER.email)));
});

describe("답 쓰기는 허락 필드만", () => {
  test("새 답 만들기 · 덮어쓰기(원본 화면처럼 set)", async () => {
    const db = fs(as(READER));
    await env.withSecurityRulesDisabled((c) => deleteDoc(doc(fs(c), "cto_answers", "q1")));
    await assertSucceeds(setDoc(doc(db, "cto_answers", "q1"), ANSWER));
    await assertSucceeds(setDoc(doc(db, "cto_answers", "q1"), { ...ANSWER, choice: "B", note: "메모" }));
    await assertSucceeds(updateDoc(doc(db, "cto_answers", "q1"), { note: "고침" }));
  });
  test("다른 필드 · seenByCto true · 빠진 필드 · 틀린 형 · 너무 긴 글은 거절", async () => {
    const db = fs(as(READER));
    const a = doc(db, "cto_answers", "q1");
    await assertFails(setDoc(a, { ...ANSWER, extra: 1 }));
    await assertFails(setDoc(a, { ...ANSWER, seenByCto: true }));
    await assertFails(setDoc(a, { choice: "A", note: "", savedAt: ANSWER.savedAt }));
    await assertFails(setDoc(a, { ...ANSWER, choice: 1 }));
    await assertFails(setDoc(a, { ...ANSWER, savedAt: 1734 }));
    await assertFails(setDoc(a, { ...ANSWER, note: "가".repeat(4001) }));
    await assertFails(updateDoc(a, { seenByCto: true }));
  });
  test("없는 항목에는 답하지 못하고, 답을 지우지 못한다", async () => {
    const db = fs(as(READER));
    await assertFails(setDoc(doc(db, "cto_answers", "no-such-item"), ANSWER));
    await assertFails(deleteDoc(doc(db, "cto_answers", "q1")));
  });
  test("items · entries · meta · readers 는 허락 이메일도 쓰지 못한다", async () => {
    const db = fs(as(READER));
    await assertFails(setDoc(doc(db, "cto_items", "q1"), { title: "x" }));
    await assertFails(setDoc(doc(db, "cto_items", "new"), { title: "x" }));
    await assertFails(updateDoc(doc(db, "cto_items", "q1"), { status: "done" }));
    await assertFails(setDoc(doc(db, "cto_entries", "e2"), { title: "x" }));
    await assertFails(setDoc(doc(db, "cto_meta", "status"), { running: [] }));
    await assertFails(deleteDoc(doc(db, "cto_items", "q1")));
    await assertFails(setDoc(doc(db, "cto_readers", OTHER.email), {}));
    await assertFails(deleteDoc(doc(db, "cto_readers", READER.email)));
  });
});

describe("본 시각(cto_seen)은 at 한 칸만", () => {
  test("있는 항목에 처음 적기 · 다시 적기", async () => {
    const db = fs(as(READER));
    await assertSucceeds(setDoc(doc(db, "cto_seen", "q1"), { at: Timestamp.now() }));
    await assertSucceeds(setDoc(doc(db, "cto_seen", "w1"), { at: Timestamp.now() }));
  });
  test("다른 칸 · 빈 것 · 시각이 아닌 것 · 먼 앞날은 거절", async () => {
    const a = doc(fs(as(READER)), "cto_seen", "w1");
    await assertFails(setDoc(a, { at: Timestamp.now(), by: "x" }));
    await assertFails(updateDoc(a, { note: "x" }));
    await assertFails(setDoc(a, {}));
    for (const at of ["2026-12-27T00:00:00Z", 1, null, true]) await assertFails(setDoc(a, { at }));
    await assertFails(setDoc(a, { at: Timestamp.fromMillis(Date.now() + 2 * 864e5) }));
  });
  test("없는 항목에는 적지 못하고, 지우지 못한다", async () => {
    const db = fs(as(READER));
    await assertFails(setDoc(doc(db, "cto_seen", "no-such-item"), { at: Timestamp.now() }));
    await assertFails(setDoc(doc(db, "cto_seen", "e1"), { at: Timestamp.now() })); // 보고(cto_entries)는 항목이 아니다
    await assertFails(deleteDoc(doc(db, "cto_seen", "w1")));
  });
});

describe("Storage", () => {
  test("허락 이메일도 올리기 · 목록 · cto/ 밖 파일은 안 된다", async () => {
    const s = st(as(READER));
    await assertFails(uploadBytes(ref(s, "cto/proj/new.png"), new Uint8Array([1]), { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(s, "cto/proj/a.png"), new Uint8Array([9]), { contentType: "image/png" }));
    await assertFails(listAll(ref(s, "cto/proj")));
    await assertFails(getBytes(ref(s, "elsewhere/b.png")));
  });
});
