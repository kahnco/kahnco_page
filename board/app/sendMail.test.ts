import type { ActionCodeSettings } from "firebase/auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetRequestOutcome } from "./authErrors";
import { continueSettings, isContinueProblem, sendWithContinue } from "./sendMail";

const err = (code: string) => ({ code });
const ORIGIN = "https://board.example";
const settings = continueSettings(ORIGIN);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("메일의 돌아올 주소", () => {
  it("지금 열린 현황판의 /login. 앱 안에서 코드를 처리하겠다는 표시(handleCodeInApp)는 달지 않는다", () => {
    expect(settings).toEqual({ url: "https://board.example/login" });
    expect(continueSettings("http://127.0.0.1:5941")).toEqual({ url: "http://127.0.0.1:5941/login" });
  });

  it("origin 을 주지 않으면 지금 창의 주소를 쓴다", () => {
    vi.stubGlobal("window", { location: { origin: "https://kahnco-board.example" } });
    try {
      expect(continueSettings()).toEqual({ url: "https://kahnco-board.example/login" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["auth/unauthorized-continue-uri", "auth/invalid-continue-uri", "auth/missing-continue-uri"])(
    "%s → 돌아올 주소 때문에 생긴 거절",
    (code) => {
      expect(isContinueProblem(err(code))).toBe(true);
    },
  );

  it.each([
    "auth/user-not-found",
    "auth/network-request-failed",
    "auth/too-many-requests",
    "auth/unauthorized-domain",
    "auth/internal-error",
    "",
  ])("%s → 돌아올 주소 문제가 아니다", (code) => {
    expect(isContinueProblem(err(code))).toBe(false);
    expect(isContinueProblem(new Error("x"))).toBe(false);
    expect(isContinueProblem(undefined)).toBe(false);
  });
});

describe("돌아올 주소를 달아 보내기", () => {
  it("통하면 한 번만 보내고, 돌아올 주소가 실려 있다", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const calls: (ActionCodeSettings | undefined)[] = [];
    await sendWithContinue(async (s) => {
      calls.push(s);
    }, settings);
    expect(calls).toEqual([{ url: "https://board.example/login" }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["auth/unauthorized-continue-uri", "auth/invalid-continue-uri", "auth/missing-continue-uri"])(
    "%s 로 거절되면 주소 없이 한 번 더 보낸다. 메일은 간다",
    async (code) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const calls: (ActionCodeSettings | undefined)[] = [];
      await sendWithContinue(async (s) => {
        calls.push(s);
        if (s) throw err(code);
      }, settings);
      expect(calls).toEqual([{ url: "https://board.example/login" }, undefined]);
      // 콘솔에는 오류 코드만 남는다.
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain(code);
    },
  );

  it("그 밖의 오류는 다시 보내지 않고 그대로 던진다(화면이 예전처럼 다룬다)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const code of ["auth/network-request-failed", "auth/too-many-requests", "auth/user-not-found"]) {
      let calls = 0;
      const thrown = await sendWithContinue(async () => {
        calls += 1;
        throw err(code);
      }, settings).catch((e: unknown) => e);
      expect(thrown).toEqual(err(code));
      expect(calls).toBe(1);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("주소 없이 다시 보낸 것까지 실패하면 그 오류를 던진다. 연결 문제면 화면은 「잠시 후」를 말한다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const thrown = await sendWithContinue(async (s) => {
      throw err(s ? "auth/unauthorized-continue-uri" : "auth/network-request-failed");
    }, settings).catch((e: unknown) => e);
    expect(thrown).toEqual(err("auth/network-request-failed"));
    expect(resetRequestOutcome(thrown)).toBe("later");
  });
});
