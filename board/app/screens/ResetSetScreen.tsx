import {
  confirmPasswordReset,
  signInWithEmailAndPassword,
  verifyPasswordResetCode,
} from "firebase/auth";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { isWeakPassword, MSG_LATER, resetCodeProblem } from "../authErrors";
import { Header } from "../components/Header";
import { auth } from "../firebase";
import { PASSWORD_MIN, passwordProblem } from "../password";
import { ResetRequestScreen } from "./ResetRequestScreen";

type State =
  | { step: "checking" }
  | { step: "set"; email: string }
  | { step: "expired" }
  | { step: "used" }
  | { step: "later" };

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

/** 메일 속 링크(mode=resetPassword&oobCode=…)로 들어온 화면. 새 비밀번호를 정하고 바로 들어간다. */
export function ResetSetScreen({ code }: { code: string }) {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ step: "checking" });
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    checkCode(code).then(
      (email) => alive && setState({ step: "set", email }),
      (err) => alive && setState({ step: resetCodeProblem(err) }),
    );
    return () => {
      alive = false;
    };
  }, [code]);

  if (state.step === "expired" || state.step === "used") {
    return <ResetRequestScreen variant={state.step} />;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || state.step !== "set") return;
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await confirmPasswordReset(auth, code, password);
    } catch (err) {
      setBusy(false);
      if (isWeakPassword(err)) {
        setError(`${PASSWORD_MIN}자 이상으로 정해 주세요.`);
        return;
      }
      const why = resetCodeProblem(err);
      if (why === "later") setError(MSG_LATER);
      else setState({ step: why });
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, state.email, password);
    } catch {
      // 비밀번호는 바뀌었다. 로그인 화면에서 직접 들어오면 된다.
    }
    navigate("/", { replace: true });
  }

  return (
    <>
      <Header />
      <main aria-busy={state.step === "checking"}>
        <div className="page entry">
          <div className="col">
            {state.step === "later" && (
              <section>
                <h1>지금은 연결할 수 없습니다</h1>
                <p className="say">잠시 뒤에 메일 속 링크를 다시 눌러 주세요.</p>
              </section>
            )}
            {state.step === "set" && (
              <section>
                <h1>새 비밀번호를 정합니다</h1>
                <p className="say">
                  <b>{state.email}</b> 의 비밀번호입니다. {PASSWORD_MIN}자 이상으로 정해 주세요.
                </p>
                <form noValidate onSubmit={submit}>
                  {/* 비밀번호 관리 프로그램이 어느 계정의 비밀번호인지 알게 한다. */}
                  <input type="email" name="email" autoComplete="username" value={state.email} readOnly hidden />
                  <label className="field">
                    <span>새 비밀번호</span>
                    <input
                      type={show ? "text" : "password"}
                      name="new-password"
                      autoComplete="new-password"
                      autoCapitalize="off"
                      spellCheck={false}
                      aria-describedby="set-err"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                    />
                  </label>
                  <p className="err" id="set-err" role="alert" hidden={!error}>
                    {error}
                  </p>
                  <p className="peek">
                    <button type="button" className="tbtn" aria-pressed={show} onClick={() => setShow((v) => !v)}>
                      {show ? "비밀번호 가리기" : "비밀번호 보기"}
                    </button>
                  </p>
                  <div className="act">
                    <button className="btn" type="submit" disabled={busy}>
                      비밀번호 정하고 들어가기
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
