import { sendPasswordResetEmail } from "firebase/auth";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MSG_LATER, resetRequestOutcome } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { Field } from "../components/Field";
import { auth } from "../firebase";
import { looksLikeEmail, MSG_EMAIL_SHAPE, PASSWORD_MIN } from "../password";
import { sendWithContinue } from "../sendMail";
import { useTitleFocus } from "../useTitleFocus";

/** 메일을 보낸다. 계정이 없는 이메일이어도 결과는 같다(authErrors.ts). */
async function request(email: string): Promise<"sent" | "later"> {
  try {
    await sendWithContinue((settings) => sendPasswordResetEmail(auth, email, settings));
    return "sent";
  } catch (err) {
    return resetRequestOutcome(err);
  }
}

/**
 * 비밀번호 찾기. 이메일을 받아 재설정 메일을 보낸다. 계정이 있든 없든 화면은 같다.
 *
 * 새 비밀번호는 이 앱이 아니라 메일의 링크가 여는 Firebase 의 기본 화면에서 정한다. 그 화면의 길이 하한은
 * 서버의 비밀번호 정책을 따르므로(이 앱의 10자 규칙이 아니다) 안내는 「권장」이라고만 말한다.
 */
export function FindPasswordScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleRef = useTitleFocus<HTMLHeadingElement>(sentTo, sentTo !== null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!looksLikeEmail(value)) {
      setError(MSG_EMAIL_SHAPE);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    const outcome = await request(value);
    setBusy(false);
    if (outcome === "later") {
      setError(MSG_LATER);
      return;
    }
    setAgain(false);
    setSentTo(value);
  }

  async function sendAgain() {
    if (busy || !sentTo) return;
    setBusy(true);
    await request(sentTo);
    setBusy(false);
    setAgain(true);
  }

  if (sentTo !== null) {
    return (
      <AuthShell>
        <h1 tabIndex={-1} ref={titleRef}>
          메일을 보냈습니다
        </h1>
        <p className="say">
          <b>{sentTo}</b>로 비밀번호 재설정 메일을 보냈습니다. 메일의 링크를 눌러 새 비밀번호를 정한 뒤({PASSWORD_MIN}자 이상
          권장) 다시 로그인해 주세요.
        </p>
        <button type="button" className="btn" onClick={() => navigate("/login")}>
          로그인으로 돌아가기
        </button>
        <p className="auth-links">
          {again ? (
            <span role="status">메일을 다시 보냈습니다.</span>
          ) : (
            <button type="button" className="tlink" onClick={sendAgain} disabled={busy}>
              메일 다시 보내기
            </button>
          )}
        </p>
        <p className="fine">메일이 오지 않으면 스팸함과 이메일 주소를 확인해 주세요.</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <h1>비밀번호 찾기</h1>
      <p className="say">가입하신 이메일을 입력하시면 비밀번호 재설정 메일을 보내 드립니다.</p>
      <form noValidate onSubmit={submit}>
        <Field
          id="email"
          label="이메일"
          type="email"
          autoComplete="username"
          placeholder="name@example.com"
          error={error}
          inputRef={inputRef}
          value={email}
          onChange={(v) => {
            setEmail(v);
            setError(null);
          }}
        />
        <button className="btn" type="submit" disabled={busy}>
          재설정 메일 보내기
        </button>
      </form>
      <p className="auth-links">
        <Link to="/login">로그인으로 돌아가기</Link>
      </p>
    </AuthShell>
  );
}
