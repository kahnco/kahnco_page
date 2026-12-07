import type { ActionCodeSettings } from "firebase/auth";

// 인증 메일 · 비밀번호 재설정 메일을 보낼 때 「돌아올 주소」를 함께 보낸다.
//
// 메일의 링크는 Firebase 의 기본 화면(…firebaseapp.com/__/auth/action)에서 열린다(README 「메일의 링크」).
// 돌아올 주소를 보내면 그 화면에 현황판 로그인으로 돌아오는 버튼이 생긴다.
// 이 파일은 firebase.ts 를 들이지 않는다(단위 시험이 에뮬레이터 없이 돈다).

/** 기본 화면에서 돌아올 주소: 지금 열려 있는 현황판의 로그인 화면. */
export function continueSettings(origin: string = window.location.origin): ActionCodeSettings {
  return { url: `${origin}/login` };
}

function codeOf(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    return String((err as { code: unknown }).code);
  }
  return "";
}

/**
 * 돌아올 주소 때문에 생긴 거절. 이메일과는 상관없고 우리 설정의 문제다
 * (그 주소의 도메인이 인증의 「승인된 도메인」에 없음 등).
 */
const CONTINUE_PROBLEMS = new Set([
  "auth/unauthorized-continue-uri",
  "auth/invalid-continue-uri",
  "auth/missing-continue-uri",
]);

export function isContinueProblem(err: unknown): boolean {
  return CONTINUE_PROBLEMS.has(codeOf(err));
}

/**
 * 돌아올 주소를 달아 메일을 보낸다. 서버가 그 주소를 이유로 거절하면 주소 없이 한 번 더 보낸다.
 * 그러면 메일은 가고, 기본 화면에 돌아오는 버튼만 없다. 사용자가 오지 않는 메일을 기다리는 일이 없다.
 *
 * 그 밖의 오류와 두 번째 시도의 오류는 그대로 던진다. 화면이 예전과 같은 방법으로 다룬다(authErrors.ts).
 * 콘솔에 남기는 것은 오류 코드뿐이다. 코드는 우리 설정에 대한 것이라 그 이메일로 만든 계정이 있는지는 드러나지 않는다.
 */
export async function sendWithContinue(
  send: (settings?: ActionCodeSettings) => Promise<void>,
  settings: ActionCodeSettings = continueSettings(),
): Promise<void> {
  try {
    await send(settings);
  } catch (err) {
    if (!isContinueProblem(err)) throw err;
    console.warn(`[현황판] 메일의 돌아올 주소가 거절되어 주소 없이 다시 보냅니다: ${codeOf(err)}`);
    await send();
  }
}
