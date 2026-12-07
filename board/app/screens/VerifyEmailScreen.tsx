import { applyActionCode, checkActionCode, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { actionCodeProblem, MSG_LATER, signInMessage, type ActionCodeProblem } from "../authErrors";
import { AuthShell } from "../components/AuthShell";
import { Field } from "../components/Field";
import { auth } from "../firebase";
import { useTitleFocus } from "../useTitleFocus";
import { LinkProblemScreen } from "./LinkProblemScreen";

type Outcome = { step: "done" } | { step: "password"; email: string };
type State = { step: "checking" } | Outcome | { step: "problem"; problem: ActionCodeProblem };

/**
 * 인증 코드를 이 앱에서 처리한다(/reset?mode=verifyEmail&oobCode=…).
 *
 * 지금 실제 인증 메일의 링크는 이 화면으로 오지 않는다. Firebase 의 기본 화면에서 열리고 거기서 바로 인증된다
 * (메일의 링크 주소를 바꾸는 설정을 Google 이 막아 두었다. README 「메일의 링크」).
 * 이 화면은 막힘이 풀리면 다시 쓸 수 있게 남겨 둔 것이고, 아래의 비밀번호 확인도 그때에만 효과가 있다.
 *
 * 가입한 그 브라우저에서 열었으면(그 계정으로 로그인된 상태) 바로 인증을 마친다.
 * 다른 기기나 다른 브라우저에서 열었으면 가입할 때 정한 비밀번호를 한 번 묻는다.
 * 이유: 누군가 남의 이메일로 먼저 가입해 두면 그 이메일의 주인에게 인증 메일이 간다.
 * 주인이 무심코 링크를 눌러도, 가입한 사람이 정한 비밀번호를 모르면 인증이 끝나지 않게 한다.
 */
async function handle(code: string): Promise<Outcome> {
  const info = await checkActionCode(auth, code);
  const email = (info.data.email ?? "").toLowerCase();
  await auth.authStateReady();
  if (email !== "" && auth.currentUser?.email?.toLowerCase() === email) {
    await applyActionCode(auth, code);
    await signOut(auth).catch(() => undefined);
    return { step: "done" };
  }
  return { step: "password", email };
}

// 화면이 두 번 그려져도(개발 모드) 같은 코드를 두 번 쓰지 않게 한다.
const handled = new Map<string, Promise<Outcome>>();
function handleOnce(code: string): Promise<Outcome> {
  let p = handled.get(code);
  if (!p) {
    p = handle(code);
    handled.set(code, p);
  }
  return p;
}

/** mode=verifyEmail&oobCode=… 로 들어온 화면. 지금 실제 메일의 링크는 여기로 오지 않는다(위). */
export function VerifyEmailScreen({ code }: { code: string }) {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ step: "checking" });
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useTitleFocus<HTMLHeadingElement>(state.step, state.step === "done");

  useEffect(() => {
    let alive = true;
    handleOnce(code).then(
      (outcome) => alive && setState(outcome),
      (err) => alive && setState({ step: "problem", problem: actionCodeProblem(err) }),
    );
    return () => {
      alive = false;
    };
  }, [code]);

  if (state.step === "problem") return <LinkProblemScreen problem={state.problem} kind="verify" />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || state.step !== "password") return;
    if (password === "") {
      setError("비밀번호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, state.email, password);
    } catch (err) {
      setBusy(false);
      setPassword("");
      setError(signInMessage(err) === MSG_LATER ? MSG_LATER : "비밀번호가 올바르지 않습니다.");
      return;
    }
    try {
      await applyActionCode(auth, code);
    } catch (err) {
      await signOut(auth).catch(() => undefined);
      const problem = actionCodeProblem(err);
      setBusy(false);
      if (problem === "later") setError(MSG_LATER);
      else setState({ step: "problem", problem });
      return;
    }
    await signOut(auth).catch(() => undefined);
    setState({ step: "done" });
  }

  if (state.step === "done") {
    return (
      <AuthShell>
        <h1 tabIndex={-1} ref={titleRef}>
          이메일 인증이 완료되었습니다
        </h1>
        <p className="say">이제 로그인하실 수 있습니다.</p>
        <button type="button" className="btn" onClick={() => navigate("/login", { replace: true })}>
          로그인
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell busy={state.step === "checking"}>
      {state.step === "password" && (
        <>
          <h1>이메일 인증</h1>
          <p className="say">
            <b>{state.email}</b> 계정의 인증을 마치려면 가입할 때 정한 비밀번호를 입력해 주세요.
          </p>
          <form noValidate onSubmit={submit}>
            <input type="email" name="email" autoComplete="username" value={state.email} readOnly hidden />
            <Field
              id="password"
              label="비밀번호"
              type="password"
              autoComplete="current-password"
              error={error}
              value={password}
              onChange={(v) => {
                setPassword(v);
                setError(null);
              }}
            />
            <button className="btn" type="submit" disabled={busy}>
              인증 완료
            </button>
          </form>
          <p className="fine">직접 가입하신 적이 없다면 이 창을 닫아 주세요. 아무 일도 일어나지 않습니다.</p>
        </>
      )}
    </AuthShell>
  );
}
