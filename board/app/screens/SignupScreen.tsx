import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail } from "firebase/auth";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MSG_LATER, MSG_SIGNUP_FAILED, resetRequestOutcome, signUpProblem } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { Field } from "../components/Field";
import { auth } from "../firebase";
import {
  confirmProblem,
  looksLikeEmail,
  MSG_EMAIL_SHAPE,
  MSG_PASSWORD_MISMATCH,
  MSG_PASSWORD_SHORT,
  PASSWORD_HINT,
  passwordProblem,
} from "../password";
import { sendWithContinue } from "../sendMail";
import { VerifyNoticeScreen } from "./VerifyNoticeScreen";

/**
 * 회원가입. 가입하면 인증 메일이 가고 「이메일 인증」 안내로 넘어간다.
 *
 * 가입에 성공하면 App 이 로그인 상태(인증 전)를 보고 안내 화면으로 바꾼다.
 * 이미 가입된 이메일이면 서버가 가입을 거절하는데, 화면은 그 사실을 따로 말하지 않고
 * 같은 안내를 보여 주며, 그 이메일로 비밀번호 재설정 메일을 보낸다(계정의 주인만 받는다).
 * 안내는 언제나 두 가지 메일을 다 말하므로, 어느 쪽이 가든 화면의 말과 받은 메일이 맞는다.
 *
 * 메일에는 돌아올 주소(이 현황판의 /login)를 실어 보낸다. 서버가 그 주소를 거절하면 주소 없이 다시 보낸다(sendMail.ts).
 */
export function SignupScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  /** 보내기를 한 번 눌렀는가. 그 전에는 빈 칸을 문제 삼지 않는다. */
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** 이미 가입된 이메일이었을 때: 같은 안내를 이 화면에서 보여 준다. */
  const [existing, setExisting] = useState<string | null>(null);

  const emailError = tried && !looksLikeEmail(email) ? MSG_EMAIL_SHAPE : null;
  // 길이는 적는 동안에도 알려 준다. 아무것도 적지 않았으면 보내기를 누른 뒤에만.
  const passwordError = password !== "" || tried ? passwordProblem(password) : null;
  const confirmError = confirmProblem(password, confirm) ?? (tried && confirm === "" ? MSG_PASSWORD_MISMATCH : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    if (!looksLikeEmail(email) || passwordProblem(password) || password !== confirm) return;
    const address = email.trim();
    setBusy(true);
    setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, address, password);
      // 여기서부터는 로그인된 상태(인증 전)다. App 이 「이메일 인증」 안내로 바꾼다.
      await sendWithContinue((settings) => sendEmailVerification(cred.user, settings)).catch(() => undefined);
    } catch (err) {
      const problem = signUpProblem(err);
      if (problem === "exists") {
        await sendWithContinue((settings) => sendPasswordResetEmail(auth, address, settings)).catch(() => undefined);
        setExisting(address.toLowerCase());
        return;
      }
      setBusy(false);
      if (problem === "weak") setError(MSG_PASSWORD_SHORT);
      else if (problem === "email") setError(MSG_EMAIL_SHAPE);
      else setError(problem === "later" ? MSG_LATER : MSG_SIGNUP_FAILED);
    }
  }

  if (existing) {
    return (
      <VerifyNoticeScreen
        email={existing}
        after="signup"
        onResend={async () => {
          try {
            await sendWithContinue((settings) => sendPasswordResetEmail(auth, existing, settings));
            return true;
          } catch (err) {
            return resetRequestOutcome(err) === "sent";
          }
        }}
        onLogin={() => navigate("/login", { replace: true })}
      />
    );
  }

  return (
    <AuthShell>
      <h1>회원가입</h1>
      <form noValidate onSubmit={submit}>
        <Field
          id="email"
          label="이메일"
          type="email"
          autoComplete="username"
          placeholder="name@example.com"
          hint="프로젝트를 시작할 때 알려 주신 이메일을 입력해 주세요."
          error={emailError}
          value={email}
          onChange={(v) => {
            setEmail(v);
            setError(null);
          }}
        />
        <Field
          id="new-password"
          label="비밀번호"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={passwordError}
          value={password}
          onChange={(v) => {
            setPassword(v);
            setError(null);
          }}
        />
        <Field
          id="confirm-password"
          label="비밀번호 확인"
          type="password"
          autoComplete="new-password"
          error={confirmError}
          value={confirm}
          onChange={(v) => {
            setConfirm(v);
            setError(null);
          }}
        />
        <p className="err form-err" role="alert" hidden={!error}>
          {error}
        </p>
        <button className="btn" type="submit" disabled={busy}>
          회원가입
        </button>
      </form>
      <p className="auth-links">
        <span>
          이미 계정이 있으신가요? <Link to="/login">로그인</Link>
        </span>
      </p>
    </AuthShell>
  );
}
