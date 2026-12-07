import { Header } from "../components/Header";
import { useSignOut } from "../useSignOut";

/** 로그인은 됐지만 현황판에 등록되지 않았거나 꺼 둔 사람. 프로젝트 자료는 하나도 없다. */
export function NotRegisteredScreen({ email }: { email: string }) {
  const signOut = useSignOut();
  return (
    <>
      <Header onSignOut={signOut} />
      <main>
        <div className="page entry">
          <div className="col">
            <h1>등록되지 않은 이메일입니다</h1>
            <p className="say">
              <b>{email}</b> 은 현황판에 등록되어 있지 않습니다. 프로젝트를 시작할 때 알려 주신 이메일로 다시
              로그인해 주세요.
            </p>
            <p className="fine">그 이메일이 맞다면 계약 때 쓰던 연락처로 알려 주세요.</p>
            <p className="aside">
              <button type="button" className="tbtn" onClick={signOut}>
                다른 이메일로 로그인
              </button>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
