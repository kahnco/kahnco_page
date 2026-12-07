import { signInWithEmailAndPassword } from "firebase/auth";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { signInMessage } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { Field } from "../components/Field";
import { auth } from "../firebase";
import { looksLikeEmail } from "../password";

interface LoginScreenProps {
  /** 방금 로그아웃해서 온 경우. */
  signedOut?: boolean;
}

/** 로그인. 흔히 보는 이메일 · 비밀번호 로그인 화면 그대로다. */
export function LoginScreen({ signedOut }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!looksLikeEmail(email) || password === "") {
      setError("이메일과 비밀번호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      // 로그인되면 App 이 다음 화면으로 바꾼다.
    } catch (err) {
      setPassword("");
      setError(signInMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <h1>로그인</h1>
      {signedOut && (
        <p className="was" role="status">
          로그아웃했습니다.
        </p>
      )}
      <form noValidate onSubmit={submit}>
        <Field
          id="email"
          label="이메일"
          type="email"
          autoComplete="username"
          placeholder="name@example.com"
          describedBy="login-err"
          value={email}
          onChange={(v) => {
            setEmail(v);
            setError(null);
          }}
        />
        <Field
          id="password"
          label="비밀번호"
          type="password"
          autoComplete="current-password"
          describedBy="login-err"
          value={password}
          onChange={(v) => {
            setPassword(v);
            setError(null);
          }}
        />
        <p className="err form-err" id="login-err" role="alert" hidden={!error}>
          {error}
        </p>
        <button className="btn" type="submit" disabled={busy}>
          로그인
        </button>
      </form>
      <p className="auth-links">
        <Link to="/signup">회원가입</Link>
        <Link to="/forgot">비밀번호 찾기</Link>
      </p>
    </AuthShell>
  );
}
