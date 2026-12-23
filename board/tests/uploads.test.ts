import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { addDoc, arrayRemove, collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { deleteObject, getBytes, getMetadata, listAll, ref, updateMetadata, uploadBytes, type UploadMetadata } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, SUBCOLLECTIONS, uploadFilePath } from "../model";
import {
  ADMIN,
  asAdmin,
  createEnv,
  dbAs,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  seedFirestore,
  storageAnon,
  storageAs,
  STRANGER,
  type Who,
} from "./helpers";

// 고객이 「진행해 주실 절차」의 파일 받는 단계에 파일을 올리는 규칙.
// A1 · B1 에는 파일 받는 단계 brand-files 가 있고, A2 에는 없다.

const STEP = "brand-files";
// 시험마다 다른 시각을 쓴다(에뮬레이터의 저장소 비우기가 앞 시험의 파일을 남겨도 이름이 부딪히지 않게).
let base = 1766480000000;
let FILE = "";
const name = (n: number, rest: string) => `${base + n}-${rest}`;
const bytes = new Uint8Array([60, 115, 118, 103, 62]);

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});
beforeEach(async () => {
  base += 1000;
  FILE = name(0, "logo.svg");
  await env.clearStorage();
  await seedFirestore(env);
  await asAdmin(env, async (db) => {
    for (const pid of [PROJECT_A1, PROJECT_B1]) {
      await updateDoc(doc(db, COLLECTIONS.projects, pid), { uploadKeys: [STEP] });
    }
  });
});
afterAll(async () => {
  await env.clearStorage();
  await env.cleanup();
});

const meta = (who: Who, over: Partial<UploadMetadata> = {}): UploadMetadata => ({
  contentType: "application/octet-stream",
  contentDisposition: "attachment; filename*=UTF-8''%EB%A1%9C%EA%B3%A0.svg",
  customMetadata: { name: "로고.svg", byUid: who.uid },
  ...over,
});
const put = (who: Who, path: string, over: Partial<UploadMetadata> = {}, data: Uint8Array = bytes) =>
  uploadBytes(ref(storageAs(env, who), path), data, meta(who, over));
const at = (pid: string, file = FILE, step = STEP) => uploadFilePath(pid, step, file);

describe("파일 올리기 (Storage)", () => {
  it("배정된 고객은 파일 받는 단계에 올리고, 같은 프로젝트의 고객과 관리자가 받는다", async () => {
    await assertSucceeds(put(PEOPLE.a1, at(PROJECT_A1)));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      expect((await assertSucceeds(getBytes(ref(storageAs(env, who), at(PROJECT_A1))))).byteLength).toBe(bytes.length);
    }
    const m = await getMetadata(ref(storageAs(env, PEOPLE.a2), at(PROJECT_A1)));
    expect([m.contentType, m.contentDisposition?.startsWith("attachment")]).toEqual(["application/octet-stream", true]);
    // 다른 고객사 · 등록되지 않은 사람 · 로그인 없음은 받지 못한다.
    for (const s of [storageAs(env, PEOPLE.b1), storageAs(env, STRANGER), storageAnon(env)]) {
      await assertFails(getBytes(ref(s, at(PROJECT_A1))));
    }
  });

  it("허용한 형식은 모두 올라가고, 그 밖의 형식 · 이름 모양은 거절된다", async () => {
    for (const ext of ["pdf", "xlsx", "xls", "csv", "docx", "hwp", "png", "jpg", "jpeg", "svg", "ai", "eps", "zip"]) {
      await assertSucceeds(put(PEOPLE.a1, at(PROJECT_A1, name(0, `a.${ext}`))));
    }
    for (const bad of [name(0, "a.html"), name(0, "a.exe"), name(0, "a.js"), "1766480000000-a.PDF", "logo.pdf", name(0, "로고.pdf"), name(0, "a.pdf.html")]) {
      await assertFails(put(PEOPLE.a1, at(PROJECT_A1, bad)));
    }
  });

  it("50MB 까지만 받는다. 빈 파일도 받지 않는다", async () => {
    const limit = 50 * 1024 * 1024;
    await assertSucceeds(put(PEOPLE.a1, at(PROJECT_A1, name(0, "big.zip")), {}, new Uint8Array(limit)));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1, name(1, "big.zip")), {}, new Uint8Array(limit + 1)));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1, name(2, "empty.zip")), {}, new Uint8Array(0)));
  });

  it("화면 안에서 열리는 종류나 내려받기가 아닌 것으로는 올리지 못한다", async () => {
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { contentType: "image/svg+xml" }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { contentType: "text/html" }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { contentDisposition: "inline" }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { contentDisposition: undefined }));
  });

  it("올린 사람 표시는 본인이어야 하고, 정해 둔 것 밖의 정보는 붙이지 못한다", async () => {
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { customMetadata: { name: "로고.svg", byUid: PEOPLE.a2.uid } }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { customMetadata: { name: "로고.svg", byUid: PEOPLE.a1.uid, other: "x" } }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { customMetadata: { byUid: PEOPLE.a1.uid } }));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1), { customMetadata: { name: "가".repeat(201), byUid: PEOPLE.a1.uid } }));
  });

  it("파일 받는 단계가 아닌 곳, 다른 프로젝트, 판에 단계가 없는 프로젝트에는 올리지 못한다", async () => {
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1, FILE, "other-step")));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A2)));
    await assertFails(put(PEOPLE.a1, at(PROJECT_B1)));
    await assertFails(put(PEOPLE.b1, at(PROJECT_A1)));
    await assertFails(put(PEOPLE.a2, at(PROJECT_B1)));
    // 폴더를 더 깊이 파거나 media 폴더에 올리는 것도 안 된다.
    await assertFails(put(PEOPLE.a1, `${COLLECTIONS.projects}/${PROJECT_A1}/uploads/${STEP}/sub/${FILE}`));
    await assertFails(put(PEOPLE.a1, `${COLLECTIONS.projects}/${PROJECT_A1}/media/${FILE}`));
  });

  it("관리자 · 등록되지 않은 사람 · 인증 안 한 계정 · 로그인 없음은 올리지 못한다", async () => {
    await assertFails(put(ADMIN, at(PROJECT_A1)));
    await assertFails(put(STRANGER, at(PROJECT_A1)));
    await assertFails(put({ ...PEOPLE.a1, verified: false }, at(PROJECT_A1)));
    await assertFails(uploadBytes(ref(storageAnon(env), at(PROJECT_A1)), bytes, meta(PEOPLE.a1)));
  });

  it("목록에서 빠지거나 잠기거나 프로젝트를 지우면 그 순간부터 올리지 못한다", async () => {
    await assertSucceeds(put(PEOPLE.a2, at(PROJECT_A1, name(0, "a.pdf"))));
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, COLLECTIONS.projects, PROJECT_A1), { memberEmails: arrayRemove(PEOPLE.a2.email) });
      await updateDoc(doc(db, COLLECTIONS.people, PEOPLE.a1.email), { active: false });
      await updateDoc(doc(db, COLLECTIONS.projects, PROJECT_B1), { deletedAt: Timestamp.now() });
    });
    await assertFails(put(PEOPLE.a2, at(PROJECT_A1, name(1, "a.pdf"))));
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1, name(2, "a.pdf"))));
    await assertFails(put(PEOPLE.b1, at(PROJECT_B1, name(3, "a.pdf"))));
  });

  it("판에서 파일 받는 단계를 빼면 더 올리지 못한다(이미 올라온 파일은 그대로 받는다)", async () => {
    await assertSucceeds(put(PEOPLE.a1, at(PROJECT_A1)));
    await asAdmin(env, async (db) => {
      await updateDoc(doc(db, COLLECTIONS.projects, PROJECT_A1), { uploadKeys: [] });
    });
    await assertFails(put(PEOPLE.a1, at(PROJECT_A1, name(9, "b.pdf"))));
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.a2), at(PROJECT_A1))));
  });

  it("올린 파일은 누구도(올린 본인도) 덮어쓰거나 고치거나 지우지 못하고, 폴더 목록도 볼 수 없다", async () => {
    await assertSucceeds(put(PEOPLE.a1, at(PROJECT_A1)));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      const s = storageAs(env, who);
      await assertFails(uploadBytes(ref(s, at(PROJECT_A1)), new Uint8Array([1]), meta(who)));
      await assertFails(updateMetadata(ref(s, at(PROJECT_A1)), { contentDisposition: "inline" }));
      await assertFails(deleteObject(ref(s, at(PROJECT_A1))));
      await assertFails(listAll(ref(s, `${COLLECTIONS.projects}/${PROJECT_A1}/uploads/${STEP}`)));
      await assertFails(listAll(ref(s, `${COLLECTIONS.projects}/${PROJECT_A1}/uploads`)));
    }
    expect((await getBytes(ref(storageAs(env, PEOPLE.a1), at(PROJECT_A1)))).byteLength).toBe(bytes.length);
  });
});

describe("올린 파일의 정보 (Firestore)", () => {
  const uploads = (who: Who, pid: string) => collection(dbAs(env, who), COLLECTIONS.projects, pid, SUBCOLLECTIONS.uploads);
  const good = (who: Who & { name?: string }, over: Record<string, unknown> = {}) => ({
    stepKey: STEP,
    file: FILE,
    name: "로고.svg",
    size: 5,
    byUid: who.uid,
    byEmail: who.email,
    byName: who.name ?? "",
    at: serverTimestamp(),
    ...over,
  });

  it("배정된 고객이 만들고, 같은 프로젝트의 고객과 관리자가 읽는다. 다른 고객사는 읽지 못한다", async () => {
    await assertSucceeds(addDoc(uploads(PEOPLE.a1, PROJECT_A1), good(PEOPLE.a1)));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      expect((await assertSucceeds(getDocs(uploads(who, PROJECT_A1)))).size).toBe(1);
    }
    await assertFails(getDocs(uploads(PEOPLE.b1, PROJECT_A1)));
    await assertFails(getDocs(uploads(STRANGER, PROJECT_A1)));
  });

  it("관리자 · 다른 고객사 · 등록되지 않은 사람은 만들지 못한다", async () => {
    await assertFails(addDoc(uploads(ADMIN, PROJECT_A1), good(ADMIN)));
    await assertFails(addDoc(uploads(PEOPLE.b1, PROJECT_A1), good(PEOPLE.b1)));
    await assertFails(addDoc(uploads(STRANGER, PROJECT_A1), good(STRANGER)));
  });

  it("남의 이름 · 지어낸 시각 · 파일 받지 않는 단계 · 이상한 이름 · 한도 밖 크기 · 모르는 필드는 거절된다", async () => {
    const a1 = PEOPLE.a1;
    for (const over of [
      { byUid: PEOPLE.a2.uid },
      { byEmail: PEOPLE.a2.email },
      { byName: "다른 이름" },
      { at: Timestamp.fromMillis(0) },
      { stepKey: "other-step" },
      { file: name(0, "a.html") },
      { file: "../media/x.png" },
      { name: "" },
      { name: "가".repeat(201) },
      { size: 0 },
      { size: 50 * 1024 * 1024 + 1 },
      { size: 1.5 },
      { size: "5" },
      { extra: true },
    ]) {
      await assertFails(addDoc(uploads(a1, PROJECT_A1), good(a1, over)));
    }
    // 판에 파일 받는 단계가 없는 프로젝트.
    await assertFails(addDoc(uploads(a1, PROJECT_A2), good(a1)));
  });

  it("한 번 만든 정보는 고치거나 지울 수 없다(관리자도)", async () => {
    const made = await addDoc(uploads(PEOPLE.a1, PROJECT_A1), good(PEOPLE.a1));
    for (const who of [PEOPLE.a1, PEOPLE.a2, ADMIN]) {
      const d = doc(dbAs(env, who), made.path);
      await assertFails(updateDoc(d, { name: "바꾼.svg" }));
      await assertFails(setDoc(d, good(PEOPLE.a1)));
      await assertFails(deleteDoc(d));
    }
  });
});
