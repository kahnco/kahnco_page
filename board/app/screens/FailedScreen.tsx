import { Header } from "../components/Header";
import { useSignOut } from "../useSignOut";

/** 연결 문제로 내용을 불러오지 못했을 때. */
export function FailedScreen({ onRetry }: { onRetry: () => void }) {
  const signOut = useSignOut();
  return (
    <>
      <Header onSignOut={signOut} />
      <main>
        <div className="page entry">
          <div className="col">
            <h1>지금은 내용을 불러올 수 없습니다</h1>
            <p className="say">잠시 뒤에 다시 해 주세요.</p>
            <p className="aside">
              <button type="button" className="tbtn" onClick={onRetry}>
                다시 불러오기
              </button>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
