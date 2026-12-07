import { signInWithEmailAndPassword } from "firebase/auth";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { signInMessage } from "../authErrors";
import { Header } from "../components/Header";
import { auth } from "../firebase";
import { looksLikeEmail } from "../password";

interface LoginScreenProps {
  /** 방금 로그아웃해서 온 경우. */
  signedOut?: boolean;
}

export function LoginScreen({ signedOut }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!looksLikeEmail(email) || password === "") {
      setError("이메일과 비밀번호를 적어 주세요.");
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
    <>
      <Header />
      <main>
        <div className="page entry">
          <div className="col">
            {signedOut && <p className="was">로그아웃했습니다.</p>}
            <h1>현황판에 로그인합니다</h1>
            <p className="say">등록하신 이메일과 비밀번호를 적어 주세요.</p>
            <form noValidate onSubmit={submit}>
              <label className="field">
                <span>이메일</span>
                <input
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="name@example.com"
                  aria-describedby="login-err"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                />
              </label>
              <label className="field">
                <span>비밀번호</span>
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  aria-describedby="login-err"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                />
              </label>
              <p className="err" id="login-err" role="alert" hidden={!error}>
                {error}
              </p>
              <div className="act">
                <button className="btn" type="submit" disabled={busy}>
                  로그인
                </button>
              </div>
            </form>
            <p className="aside">
              <Link className="tbtn" to="/forgot">
                비밀번호를 잊으셨나요
              </Link>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
