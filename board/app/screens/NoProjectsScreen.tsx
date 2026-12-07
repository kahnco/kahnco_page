import { Header } from "../components/Header";
import { useSignOut } from "../useSignOut";

/**
 * 로그인하고 이메일 인증도 마쳤지만 볼 프로젝트가 없는 사람.
 * 등록되지 않은 이메일이든, 꺼 둔 사람이든, 아직 열린 프로젝트가 없든 같은 화면이다.
 * 프로젝트 자료는 하나도 받지 않았다.
 */
export function NoProjectsScreen({ email }: { email: string }) {
  const signOut = useSignOut();
  return (
    <>
      {/* 이메일은 아래 문장에 있다. 머리 줄에는 로그아웃만 둔다(좁은 화면에서 서비스 이름이 잘리지 않게). */}
      <Header onSignOut={signOut} />
      <main className="auth plain">
        <div className="auth-col">
          <h1>연결된 프로젝트가 없습니다</h1>
          <p className="say">
            프로젝트를 시작할 때 알려 주신 이메일로 가입하셨는지 확인해 주세요. 지금 로그인한 이메일은 <b>{email}</b>
            입니다.
          </p>
          <p className="auth-links">
            <button type="button" className="tlink" onClick={signOut}>
              로그아웃
            </button>
          </p>
        </div>
      </main>
    </>
  );
}
