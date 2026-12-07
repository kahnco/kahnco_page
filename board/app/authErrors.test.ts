import { describe, expect, it } from "vitest";
import {
  isWeakPassword,
  MSG_LATER,
  MSG_WRONG,
  resetCodeProblem,
  resetRequestOutcome,
  signInMessage,
} from "./authErrors";

const err = (code: string) => ({ code });

describe("로그인 실패 문구", () => {
  it.each([
    "auth/invalid-credential",
    "auth/user-not-found",
    "auth/wrong-password",
    "auth/invalid-email",
    "auth/user-disabled",
    "auth/invalid-login-credentials",
    "auth/operation-not-allowed",
    "auth/something-new",
  ])("%s → 이메일이 있는지 알 수 없는 같은 한 문장", (code) => {
    expect(signInMessage(err(code))).toBe(MSG_WRONG);
  });

  it("코드가 없는 오류도 같은 문장", () => {
    expect(signInMessage(new Error("x"))).toBe(MSG_WRONG);
    expect(signInMessage(undefined)).toBe(MSG_WRONG);
  });

  it.each(["auth/network-request-failed", "auth/too-many-requests"])("%s → 연결 문제 문장", (code) => {
    expect(signInMessage(err(code))).toBe(MSG_LATER);
  });
});

describe("비밀번호 설정 메일 요청", () => {
  it.each(["auth/user-not-found", "auth/invalid-email", "auth/user-disabled", "auth/admin-restricted-operation", ""])(
    "%s → 등록 여부와 상관없이 「보냈습니다」",
    (code) => {
      expect(resetRequestOutcome(err(code))).toBe("sent");
    },
  );

  it("연결 문제만 따로 알린다", () => {
    expect(resetRequestOutcome(err("auth/network-request-failed"))).toBe("later");
    expect(resetRequestOutcome(err("auth/too-many-requests"))).toBe("later");
  });
});

describe("비밀번호 설정 링크", () => {
  it("시간이 지난 코드", () => {
    expect(resetCodeProblem(err("auth/expired-action-code"))).toBe("expired");
  });
  it("이미 쓴 코드 · 잘못된 코드 · 그 밖", () => {
    expect(resetCodeProblem(err("auth/invalid-action-code"))).toBe("used");
    expect(resetCodeProblem(err("auth/user-not-found"))).toBe("used");
    expect(resetCodeProblem(new Error("x"))).toBe("used");
  });
  it("연결 문제", () => {
    expect(resetCodeProblem(err("auth/network-request-failed"))).toBe("later");
  });
  it("약한 비밀번호", () => {
    expect(isWeakPassword(err("auth/weak-password"))).toBe(true);
    expect(isWeakPassword(err("auth/password-does-not-meet-requirements"))).toBe(true);
    expect(isWeakPassword(err("auth/invalid-action-code"))).toBe(false);
  });
});
