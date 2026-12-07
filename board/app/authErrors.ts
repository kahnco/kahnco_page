// Firebase 인증 오류를 화면의 말로 바꾼다.
// 원칙: 화면만 보고는 그 이메일로 만든 계정이 있는지 알 수 없어야 한다.

function codeOf(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    return String((err as { code: unknown }).code);
  }
  return "";
}

/** 이메일과 상관없이 생기는 문제. 이것만 따로 알려 준다. */
const NOT_ABOUT_EMAIL = new Set([
  "auth/network-request-failed",
  "auth/too-many-requests",
  "auth/quota-exceeded",
  "auth/internal-error",
  "auth/timeout",
]);

export const MSG_WRONG = "이메일 또는 비밀번호가 올바르지 않습니다.";
export const MSG_LATER = "지금은 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.";

/**
 * 로그인 실패 문구. 없는 이메일 · 틀린 비밀번호 · 잠긴 계정 · 그 밖의 무엇이든
 * 같은 한 문장이다. 연결 문제만 다른 문장이다.
 */
export function signInMessage(err: unknown): string {
  return NOT_ABOUT_EMAIL.has(codeOf(err)) ? MSG_LATER : MSG_WRONG;
}

/**
 * 비밀번호 재설정 메일 요청의 결과.
 * "sent" 면 「메일을 보냈습니다」 화면으로 간다. 계정이 없는 이메일이라 서버가
 * 거절해도 "sent" 다. 연결 문제일 때만 "later".
 */
export function resetRequestOutcome(err: unknown): "sent" | "later" {
  return NOT_ABOUT_EMAIL.has(codeOf(err)) ? "later" : "sent";
}

/**
 * 회원가입 실패의 종류.
 *   exists  이미 그 이메일로 만든 계정이 있다. 화면은 새로 가입했을 때와 똑같은 안내를 보여 준다.
 *   weak    서버의 비밀번호 정책에 걸렸다.
 *   email   이메일 모양이 아니다.
 *   later   연결 문제.
 *   failed  그 밖(가입이 꺼져 있음 등).
 */
export type SignUpProblem = "exists" | "weak" | "email" | "later" | "failed";

export function signUpProblem(err: unknown): SignUpProblem {
  const code = codeOf(err);
  if (NOT_ABOUT_EMAIL.has(code)) return "later";
  if (code === "auth/email-already-in-use") return "exists";
  if (isWeakPassword(err)) return "weak";
  if (code === "auth/invalid-email") return "email";
  return "failed";
}

export const MSG_SIGNUP_FAILED = "회원가입을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.";

export type ActionCodeProblem = "expired" | "invalid" | "later";

/** 메일 속 링크가 통하지 않을 때. 시간이 지남 / 이미 썼거나 잘못된 링크 / 연결 문제. */
export function actionCodeProblem(err: unknown): ActionCodeProblem {
  const code = codeOf(err);
  if (NOT_ABOUT_EMAIL.has(code)) return "later";
  if (code === "auth/expired-action-code") return "expired";
  return "invalid";
}

export function isWeakPassword(err: unknown): boolean {
  const code = codeOf(err);
  return code === "auth/weak-password" || code === "auth/password-does-not-meet-requirements";
}
