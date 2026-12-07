import { describe, expect, it } from "vitest";
import {
  actionUrl,
  assertEmulatorsRunning,
  assertEmulatorTarget,
  continueUrlOf,
  createAccount,
  latestMail,
  patchDocument,
  readTarget,
  resetUrl,
  setEmailPrivacy,
  toFields,
  verifyUrl,
  type EmulatorTarget,
} from "./emulator.ts";
import { deactivate, register } from "./register.ts";

const good: EmulatorTarget = {
  projectId: "demo-kahnco-board",
  auth: { host: "127.0.0.1", port: 9942 },
  firestore: { host: "127.0.0.1", port: 8941 },
};

describe("에뮬레이터 잠금 장치", () => {
  it("demo- 프로젝트와 내 컴퓨터 주소는 통과", () => {
    expect(() => assertEmulatorTarget(good, {})).not.toThrow();
    expect(() =>
      assertEmulatorTarget(good, { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8941", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9942" }),
    ).not.toThrow();
  });

  it.each(["yourthoughts-5138d", "kahnco-board", "demo", "", "DEMO-x", "my-demo-project"])(
    "실제일 수 있는 프로젝트 이름 %j 은 거절",
    (projectId) => {
      expect(() => assertEmulatorTarget({ ...good, projectId }, {})).toThrow(/거절/);
    },
  );

  it.each(["firestore.googleapis.com", "identitytoolkit.googleapis.com", "10.0.0.5", "example.com"])(
    "내 컴퓨터가 아닌 주소 %s 는 거절",
    (host) => {
      expect(() => assertEmulatorTarget({ ...good, firestore: { host, port: 8941 } }, {})).toThrow(/거절/);
      expect(() => assertEmulatorTarget({ ...good, auth: { host, port: 9942 } }, {})).toThrow(/거절/);
    },
  );

  it("https · http 기본 포트는 거절", () => {
    expect(() => assertEmulatorTarget({ ...good, firestore: { host: "127.0.0.1", port: 443 } }, {})).toThrow(/거절/);
    expect(() => assertEmulatorTarget({ ...good, auth: { host: "127.0.0.1", port: 80 } }, {})).toThrow(/거절/);
  });

  it("에뮬레이터 주소 환경 변수가 바깥을 가리키면 거절", () => {
    expect(() => assertEmulatorTarget(good, { FIRESTORE_EMULATOR_HOST: "firestore.googleapis.com:443" })).toThrow(/거절/);
    expect(() => assertEmulatorTarget(good, { FIREBASE_AUTH_EMULATOR_HOST: "https://identitytoolkit.googleapis.com" })).toThrow(/거절/);
  });

  it("실제 서버 자격이 걸린 셸에서는 거절", () => {
    expect(() => assertEmulatorTarget(good, { GOOGLE_APPLICATION_CREDENTIALS: "/tmp/key.json" })).toThrow(/거절/);
  });

  it("환경 변수의 프로젝트 이름이 실제 것이면 대상부터 거절된다", () => {
    const target = readTarget({ GCLOUD_PROJECT: "yourthoughts-5138d" });
    expect(target.projectId).toBe("yourthoughts-5138d");
    expect(() => assertEmulatorTarget(target, {})).toThrow(/demo-/);
  });

  it("기본 대상은 board/firebase.json 의 에뮬레이터 포트", () => {
    const target = readTarget({});
    expect(target).toEqual({ ...good, storage: { host: "127.0.0.1", port: 9941 } });
  });

  it("에뮬레이터가 답하지 않으면 거절하고, 잘못된 대상이면 요청조차 보내지 않는다", async () => {
    const calls: string[] = [];
    const dead = async (url: string) => {
      calls.push(url);
      throw new Error("ECONNREFUSED");
    };
    await expect(assertEmulatorsRunning(good, dead)).rejects.toThrow(/Firestore 에뮬레이터가 답하지 않습니다/);
    expect(calls).toEqual(["http://127.0.0.1:8941/"]);

    calls.length = 0;
    await expect(assertEmulatorsRunning({ ...good, projectId: "yourthoughts-5138d" }, dead)).rejects.toThrow(/거절/);
    expect(calls).toEqual([]);
  });

  it("에뮬레이터가 아닌 것이 그 포트에서 답해도 거절", async () => {
    const notEmulator = async () => new Response("<html>hello</html>");
    await expect(assertEmulatorsRunning(good, notEmulator)).rejects.toThrow(/거절/);
  });

  it("둘 다 에뮬레이터답게 답하면 통과", async () => {
    const ok = async (url: string) =>
      url.endsWith(":8941/") ? new Response("Ok") : new Response(JSON.stringify({ signIn: {} }));
    await expect(assertEmulatorsRunning(good, ok)).resolves.toBeUndefined();
  });
});

describe("도우미", () => {
  it("Firestore 값 표기", () => {
    expect(
      toFields({ s: "가", n: 3, f: 1.5, b: true, z: null, skip: undefined, a: ["x"], m: { k: "v" }, t: new Date(0) }),
    ).toEqual({
      s: { stringValue: "가" },
      n: { integerValue: "3" },
      f: { doubleValue: 1.5 },
      b: { booleanValue: true },
      z: { nullValue: null },
      a: { arrayValue: { values: [{ stringValue: "x" }] } },
      m: { mapValue: { fields: { k: { stringValue: "v" } } } },
      t: { timestampValue: "1970-01-01T00:00:00.000Z" },
    });
  });

  it("메일 속 링크에 실린 돌아올 주소", () => {
    const link =
      "http://127.0.0.1:9942/emulator/action?mode=verifyEmail&lang=ko&oobCode=abc&apiKey=k&continueUrl=http%3A%2F%2F127.0.0.1%3A5941%2Flogin";
    expect(continueUrlOf(link)).toBe("http://127.0.0.1:5941/login");
    expect(continueUrlOf("http://127.0.0.1:9942/emulator/action?mode=verifyEmail&oobCode=abc")).toBeNull();
    expect(continueUrlOf("주소가 아님")).toBeNull();
  });

  it("코드를 이 앱에서 처리하는 주소(/reset)", () => {
    expect(resetUrl("http://127.0.0.1:5941", "a b")).toBe(
      "http://127.0.0.1:5941/reset?mode=resetPassword&oobCode=a%20b",
    );
    expect(verifyUrl("http://127.0.0.1:5941", "c")).toBe("http://127.0.0.1:5941/reset?mode=verifyEmail&oobCode=c");
    expect(actionUrl("http://x", "VERIFY_EMAIL", "c")).toBe(verifyUrl("http://x", "c"));
  });

  it("등록 · 끄기 · 그 밖의 쓰는 도우미도 실제일 수 있는 대상에는 요청을 보내지 않는다", async () => {
    const real: EmulatorTarget = { ...good, projectId: "yourthoughts-5138d" };
    const input = { email: "a@example.com", name: "가", clientId: "c", projectIds: ["p"] };
    await expect(register(real, input)).rejects.toThrow(/거절/);
    await expect(deactivate(real, "a@example.com")).rejects.toThrow(/거절/);
    await expect(patchDocument(real, "boardPeople/a@example.com", { active: false })).rejects.toThrow(/거절/);
    await expect(setEmailPrivacy(real, true)).rejects.toThrow(/거절/);
    await expect(latestMail(real, "a@example.com")).rejects.toThrow(/거절/);
    await expect(createAccount(real, { uid: "u", email: "a@example.com", password: "x" })).rejects.toThrow(/거절/);
  });
});
