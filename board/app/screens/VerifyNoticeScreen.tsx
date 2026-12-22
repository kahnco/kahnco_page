import { useState } from "react";
import { MSG_LATER } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { useTitleFocus } from "../useTitleFocus";

interface VerifyNoticeScreenProps {
  email: string;
  /** 어디서 왔나. 가입 직후에는 메일이 막 갔고, 로그인해서 왔으면 메일을 보내지 않았다. */
  after: "signup" | "login";
  /** 메일을 다시 보낸다. 연결 문제면 false. */
  onResend: () => Promise<boolean>;
  /** 로그인 화면으로. */
  onLogin: () => void;
}

/**
 * 「이메일 인증」 안내.
 *
 * 가입 직후(signup): 새로 가입했든 이미 가입된 이메일이든 글자 하나 다르지 않은 화면이다. 실제로 가는 메일은
 * 서로 다르므로(인증 / 비밀번호 재설정) 두 가지를 다 말한다. 어느 쪽이 갔는지는 말하지 않는다.
 *
 * 인증하지 않은 채 로그인(login): 비밀번호를 맞힌 사람이라 계정이 있음을 숨길 것이 없고, 여기서 가는 메일은
 * 언제나 인증 메일이다. 로그인은 메일을 보내지 않으므로 「보냈습니다」라고 하지 않는다.
 *
 * 링크가 우리 화면에서 열리든 Firebase 의 기본 화면에서 열리든(README 「메일의 링크」) 맞는 말만 적는다.
 */
export function VerifyNoticeScreen({ email, after, onResend, onLogin }: VerifyNoticeScreenProps) {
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
      {after === "signup" ? (
        <>
          <p className="say">
            <b>{email}</b>로 인증 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.
          </p>
          <p className="say">
            이미 가입된 주소라면 인증 메일 대신 <b>비밀번호 재설정 메일</b>이 갑니다. 그 링크에서 비밀번호를 정한 뒤, 새
            비밀번호로 로그인해 주세요.
          </p>
        </>
      ) : (
        <p className="say">
          <b>{email}</b> 계정은 아직 이메일 인증을 마치지 않았습니다. 인증 메일의 링크를 누른 뒤 다시 로그인해 주세요.
        </p>
      )}
      <button type="button" className="btn" onClick={onLogin}>
        로그인
      </button>
      <p className="auth-links">
        {state === "sent" ? (
          <span role="status">{after === "signup" ? "메일을 다시 보냈습니다." : "인증 메일을 보냈습니다."}</span>
        ) : (
          <button type="button" className="tlink" onClick={resend} disabled={state === "busy"}>
            {after === "signup" ? "메일 다시 보내기" : "인증 메일 다시 받기"}
          </button>
        )}
      </p>
      {state === "later" && (
        <p className="err center" role="alert">
          {MSG_LATER}
        </p>
      )}
      <p className="fine">메일이 오지 않으면 스팸함을 확인해 주세요.</p>
    </AuthShell>
  );
}
