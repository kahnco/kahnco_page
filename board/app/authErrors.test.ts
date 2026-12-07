import { describe, expect, it } from "vitest";
import {
  actionCodeProblem,
  isWeakPassword,
  MSG_LATER,
  MSG_WRONG,
  resetRequestOutcome,
  signInMessage,
  signUpProblem,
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

describe("비밀번호 재설정 메일 요청", () => {
  it.each(["auth/user-not-found", "auth/invalid-email", "auth/user-disabled", "auth/admin-restricted-operation", ""])(
    "%s → 계정이 있든 없든 「보냈습니다」",
    (code) => {
      expect(resetRequestOutcome(err(code))).toBe("sent");
    },
  );

  it("연결 문제만 따로 알린다", () => {
    expect(resetRequestOutcome(err("auth/network-request-failed"))).toBe("later");
    expect(resetRequestOutcome(err("auth/too-many-requests"))).toBe("later");
  });
});

describe("로그인 실패 문구의 글자", () => {
  it("흔히 보는 한 문장", () => {
    expect(MSG_WRONG).toBe("이메일 또는 비밀번호가 올바르지 않습니다.");
  });
});

describe("회원가입 실패", () => {
  it("이미 가입된 이메일은 따로 구분한다 (화면은 같은 안내를 보여 주고 재설정 메일을 보낸다)", () => {
    expect(signUpProblem(err("auth/email-already-in-use"))).toBe("exists");
  });
  it("서버의 비밀번호 정책 · 이메일 모양 · 연결 문제 · 그 밖", () => {
    expect(signUpProblem(err("auth/weak-password"))).toBe("weak");
    expect(signUpProblem(err("auth/password-does-not-meet-requirements"))).toBe("weak");
    expect(signUpProblem(err("auth/invalid-email"))).toBe("email");
    expect(signUpProblem(err("auth/network-request-failed"))).toBe("later");
    expect(signUpProblem(err("auth/too-many-requests"))).toBe("later");
    expect(signUpProblem(err("auth/operation-not-allowed"))).toBe("failed");
    expect(signUpProblem(err("auth/admin-restricted-operation"))).toBe("failed");
    expect(signUpProblem(new Error("x"))).toBe("failed");
  });
});

describe("메일 속 링크 (비밀번호 재설정 · 이메일 인증)", () => {
  it("시간이 지난 코드", () => {
    expect(actionCodeProblem(err("auth/expired-action-code"))).toBe("expired");
  });
  it("이미 쓴 코드 · 잘못된 코드 · 그 밖", () => {
    expect(actionCodeProblem(err("auth/invalid-action-code"))).toBe("invalid");
    expect(actionCodeProblem(err("auth/user-not-found"))).toBe("invalid");
    expect(actionCodeProblem(new Error("x"))).toBe("invalid");
  });
  it("연결 문제", () => {
    expect(actionCodeProblem(err("auth/network-request-failed"))).toBe("later");
  });
  it("약한 비밀번호", () => {
    expect(isWeakPassword(err("auth/weak-password"))).toBe(true);
    expect(isWeakPassword(err("auth/password-does-not-meet-requirements"))).toBe(true);
    expect(isWeakPassword(err("auth/invalid-action-code"))).toBe(false);
  });
});
