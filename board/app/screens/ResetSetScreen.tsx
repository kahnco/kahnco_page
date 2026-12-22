import { confirmPasswordReset, signOut, verifyPasswordResetCode } from "firebase/auth";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { actionCodeProblem, isWeakPassword, MSG_LATER, type ActionCodeProblem } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { Field } from "../components/Field";
import { auth } from "../firebase";
import {
  confirmProblem,
  MSG_PASSWORD_MISMATCH,
  MSG_PASSWORD_SHORT,
  PASSWORD_HINT,
  passwordProblem,
} from "../password";
import { useTitleFocus } from "../useTitleFocus";
import { LinkProblemScreen } from "./LinkProblemScreen";

type State =
  | { step: "checking" }
  | { step: "set"; email: string }
  | { step: "done" }
  | { step: "problem"; problem: ActionCodeProblem };

// 화면이 두 번 그려져도(개발 모드) 같은 코드를 두 번 확인하지 않게 한다.
const checks = new Map<string, Promise<string>>();
function checkCode(code: string): Promise<string> {
  let p = checks.get(code);
  if (!p) {
    p = verifyPasswordResetCode(auth, code);
    checks.set(code, p);
  }
  return p;
}

/**
 * mode=resetPassword&oobCode=… 로 들어온 화면. 새 비밀번호를 정한 뒤 로그인으로 보낸다.
 *
 * 콘솔의 「작업 URL」이 <현황판>/reset 일 때만 메일의 링크가 이 화면으로 온다(README 「메일의 링크」).
 * 재설정을 마치면 서버가 그 계정을 이메일 인증까지 마친 것으로 친다(메일을 받았음을 보였으므로. 시험 (퍼)).
 * 그래서 여기서 인증을 따로 하지 않는다. 혹시 아니더라도 로그인하면 인증 안내로 이어진다(시험 (허)).
 */
export function ResetSetScreen({ code }: { code: string }) {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ step: "checking" });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useTitleFocus<HTMLHeadingElement>(state.step, state.step === "done");

  useEffect(() => {
    let alive = true;
    checkCode(code).then(
      (email) => alive && setState({ step: "set", email }),
      (err) => alive && setState({ step: "problem", problem: actionCodeProblem(err) }),
    );
    return () => {
      alive = false;
    };
  }, [code]);

  if (state.step === "problem") return <LinkProblemScreen problem={state.problem} kind="reset" />;

  const passwordError = password !== "" || tried ? passwordProblem(password) : null;
  const confirmError = confirmProblem(password, confirm) ?? (tried && confirm === "" ? MSG_PASSWORD_MISMATCH : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || state.step !== "set") return;
    setTried(true);
    if (passwordProblem(password) || password !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await confirmPasswordReset(auth, code, password);
    } catch (err) {
      setBusy(false);
      if (isWeakPassword(err)) {
        setError(MSG_PASSWORD_SHORT);
        return;
      }
      const problem = actionCodeProblem(err);
      if (problem === "later") setError(MSG_LATER);
      else setState({ step: "problem", problem });
      return;
    }
    // 이 브라우저에 예전 비밀번호로 로그인한 상태가 남아 있으면 지운다. 새 비밀번호로 다시 로그인한다.
    await signOut(auth).catch(() => undefined);
    setState({ step: "done" });
  }

  if (state.step === "done") {
    return (
      <AuthShell>
        <h1 tabIndex={-1} ref={titleRef}>
          비밀번호가 변경되었습니다
        </h1>
        <p className="say">새 비밀번호로 로그인해 주세요.</p>
        <button type="button" className="btn" onClick={() => navigate("/login", { replace: true })}>
          로그인
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell busy={state.step === "checking"}>
      {state.step === "set" && (
        <>
          <h1>비밀번호 재설정</h1>
          <p className="say">
            <b>{state.email}</b> 계정의 새 비밀번호를 입력해 주세요.
          </p>
          <form noValidate onSubmit={submit}>
            {/* 비밀번호 관리 프로그램이 어느 계정의 비밀번호인지 알게 한다. */}
            <input type="email" name="email" autoComplete="username" value={state.email} readOnly hidden />
            <Field
              id="new-password"
              label="새 비밀번호"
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
              label="새 비밀번호 확인"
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
              비밀번호 변경
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
