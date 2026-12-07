import { sendPasswordResetEmail } from "firebase/auth";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { MSG_LATER, resetRequestOutcome } from "../authErrors";
import { Header } from "../components/Header";
import { auth } from "../firebase";
import { looksLikeEmail } from "../password";
import { useTitleFocus } from "../useTitleFocus";

/** enter: 처음 오거나 잊었을 때 / expired: 링크 시간이 지남 / used: 이미 쓴(또는 잘못된) 링크 */
export type ResetRequestVariant = "enter" | "expired" | "used";

const COPY: Record<ResetRequestVariant, { title: string; say: string; button: string }> = {
  enter: {
    title: "비밀번호를 정합니다",
    say: "등록하신 이메일을 적어 주시면 비밀번호를 정하는 링크를 보내 드립니다. 처음 오셨을 때도, 잊으셨을 때도 같습니다.",
    button: "메일 받기",
  },
  expired: {
    title: "링크의 시간이 지났습니다",
    say: "안전을 위해 링크는 잠깐만 쓸 수 있습니다. 이메일을 다시 적어 주시면 새 링크를 보내 드립니다.",
    button: "새 링크 받기",
  },
  used: {
    title: "이미 사용한 링크입니다",
    say: "링크는 한 번만 쓸 수 있습니다. 이메일을 다시 적어 주시면 새 링크를 보내 드립니다.",
    button: "새 링크 받기",
  },
};

/** 메일을 보낸다. 등록되지 않은 이메일이어도 결과는 같다(authErrors.ts). */
async function request(email: string): Promise<"sent" | "later"> {
  try {
    await sendPasswordResetEmail(auth, email);
    return "sent";
  } catch (err) {
    return resetRequestOutcome(err);
  }
}

export function ResetRequestScreen({ variant }: { variant: ResetRequestVariant }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleRef = useTitleFocus<HTMLHeadingElement>(sentTo, sentTo !== null);
  const copy = COPY[variant];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!looksLikeEmail(value)) {
      setError("이메일 주소를 다시 확인해 주세요.");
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

  return (
    <>
      <Header />
      <main>
        <div className="page entry">
          <div className="col">
            {sentTo === null ? (
              <section>
                <h1>{copy.title}</h1>
                <p className="say">{copy.say}</p>
                <form noValidate onSubmit={submit}>
                  <label className="field">
                    <span>이메일</span>
                    <input
                      ref={inputRef}
                      type="email"
                      name="email"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="name@example.com"
                      aria-describedby="reset-err"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                    />
                  </label>
                  <p className="err" id="reset-err" role="alert" hidden={!error}>
                    {error}
                  </p>
                  <div className="act">
                    <button className="btn" type="submit" disabled={busy}>
                      {copy.button}
                    </button>
                  </div>
                </form>
                <p className="aside">
                  <Link className="tbtn" to="/">
                    로그인으로 돌아가기
                  </Link>
                </p>
              </section>
            ) : (
              <section>
                <h1 tabIndex={-1} ref={titleRef}>
                  비밀번호 설정 메일을 보냈습니다
                </h1>
                <p className="say">
                  <b>{sentTo}</b> 앞으로 메일을 보냈습니다. 메일 속 링크를 누르면 비밀번호를 정할 수 있습니다.
                </p>
                <p className="fine">
                  링크는 한 번만 쓸 수 있습니다. 메일은 등록된 이메일로만 갑니다. 몇 분이 지나도 오지 않으면 스팸함을
                  보시고, 프로젝트를 시작할 때 알려 주신 이메일이 맞는지 확인해 주세요.
                </p>
                <p className="more">
                  {again ? (
                    <span className="done" role="status">
                      다시 보냈습니다. 잠시 뒤에 또 보낼 수 있습니다.
                    </span>
                  ) : (
                    <button type="button" className="tbtn" onClick={sendAgain}>
                      다시 보내기
                    </button>
                  )}
                  <Link className="tbtn" to="/">
                    로그인으로 돌아가기
                  </Link>
                </p>
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
