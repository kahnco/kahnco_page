/**
 * 비밀번호 최소 규칙: 10자 이상. 글자 종류(대문자 · 숫자 · 기호)는 강제하지 않는다.
 * 종류를 강제하면 외우기 어려운 짧은 비밀번호가 늘 뿐이고, 길이가 가장 효과가 크다
 * (NIST SP 800-63B 의 방향). Firebase 기본 하한은 6자라 그보다 높게 잡았다.
 * 실제 프로젝트의 비밀번호 정책은 콘솔에서 같은 값으로 맞춰야 한다(README).
 */
export const PASSWORD_MIN = 10;
/** 너무 긴 입력으로 요청이 커지지 않게 하는 상한. */
export const PASSWORD_MAX = 128;

export const PASSWORD_HINT = `${PASSWORD_MIN}자 이상`;
export const MSG_PASSWORD_SHORT = `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.`;
export const MSG_PASSWORD_MISMATCH = "비밀번호가 일치하지 않습니다.";
export const MSG_EMAIL_SHAPE = "이메일 주소를 확인해 주세요.";

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return MSG_PASSWORD_SHORT;
  if (password.length > PASSWORD_MAX) return `비밀번호는 ${PASSWORD_MAX}자 이하여야 합니다.`;
  return null;
}

/** 「비밀번호 확인」 칸의 문제. 아직 적지 않았으면 문제 삼지 않는다. */
export function confirmProblem(password: string, confirm: string): string | null {
  if (confirm === "") return null;
  return password === confirm ? null : MSG_PASSWORD_MISMATCH;
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
