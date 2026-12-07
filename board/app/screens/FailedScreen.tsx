import { Header } from "../components/Header";
import { useSignOut } from "../useSignOut";

/** 연결 문제로 내용을 불러오지 못했을 때. */
export function FailedScreen({ onRetry }: { onRetry: () => void }) {
  const signOut = useSignOut();
  return (
    <>
      <Header onSignOut={signOut} />
      <main className="auth plain">
        <div className="auth-col">
          <h1>지금은 내용을 불러올 수 없습니다</h1>
          <p className="say">잠시 후 다시 시도해 주세요.</p>
          <button type="button" className="btn" onClick={onRetry}>
            다시 불러오기
          </button>
        </div>
      </main>
    </>
  );
}
