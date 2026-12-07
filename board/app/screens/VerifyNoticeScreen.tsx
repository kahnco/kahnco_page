import { useState } from "react";
import { MSG_LATER } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { useTitleFocus } from "../useTitleFocus";

interface VerifyNoticeScreenProps {
  email: string;
  /** 메일을 다시 보낸다. 연결 문제면 false. */
  onResend: () => Promise<boolean>;
  /** 로그인 화면으로. */
  onLogin: () => void;
}

/**
 * 「이메일 인증」 안내. 가입한 직후와, 인증을 마치지 않은 채 로그인했을 때 같은 화면이다.
 * 이미 가입된 이메일로 가입하려 했을 때도 글자 하나 다르지 않은 이 화면을 본다.
 *
 * 메일의 링크는 이 앱이 아니라 Firebase 의 기본 화면에서 열린다. 그 화면이 「인증되었습니다」를 보여 주고,
 * 사용자는 그 화면의 버튼(돌아올 주소 = /login)이나 이 화면의 「로그인」으로 돌아와 로그인한다.
 */
export function VerifyNoticeScreen({ email, onResend, onLogin }: VerifyNoticeScreenProps) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "later">("idle");
  const titleRef = useTitleFocus<HTMLHeadingElement>(email);

  async function resend() {
    if (state === "busy") return;
    setState("busy");
    setState((await onResend()) ? "sent" : "later");
  }

  return (
    <AuthShell>
      <h1 tabIndex={-1} ref={titleRef}>
        이메일 인증
      </h1>
      <p className="say">
        <b>{email}</b>로 인증 메일을 보냈습니다. 메일의 링크를 누르면 인증 완료 안내가 나옵니다. 그 뒤 다시 로그인해
        주세요.
      </p>
      <button type="button" className="btn" onClick={onLogin}>
        로그인
      </button>
      <p className="auth-links">
        {state === "sent" ? (
          <span role="status">인증 메일을 다시 보냈습니다.</span>
        ) : (
          <button type="button" className="tlink" onClick={resend} disabled={state === "busy"}>
            인증 메일 다시 보내기
          </button>
        )}
      </p>
      {state === "later" && (
        <p className="err center" role="alert">
          {MSG_LATER}
        </p>
      )}
      <p className="fine">
        메일이 오지 않으면 스팸함을 확인해 주세요. 이미 가입된 이메일이면 인증 메일 대신 비밀번호 재설정 메일이
        갑니다.
      </p>
    </AuthShell>
  );
}
