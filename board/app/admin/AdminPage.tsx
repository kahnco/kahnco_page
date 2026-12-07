import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Header } from "../components/Header";
import { useSignOut } from "../useSignOut";
import { useTitleFocus } from "../useTitleFocus";

export interface Crumb {
  label: string;
  to?: string;
}

interface AdminPageProps {
  /** 제목 위의 위치 줄. 「고객사 › 모퉁이빵집」 */
  crumbs?: Crumb[];
  /** 없으면 아직 불러오는 중이다. */
  title?: string;
  email: string;
  /** 불러오지 못했을 때. */
  failed?: boolean;
  /** 없는 주소일 때. */
  missing?: boolean;
  onRetry: () => void;
  children?: ReactNode;
}

/** 관리 화면의 틀: 머리 줄, 위치 줄, 제목, 내용. */
export function AdminPage({ crumbs, title, email, failed, missing, onRetry, children }: AdminPageProps) {
  const signOut = useSignOut();
  const shown = failed ? "지금은 내용을 불러올 수 없습니다" : missing ? "찾을 수 없습니다" : title;
  const h1 = useTitleFocus<HTMLHeadingElement>(shown, Boolean(shown));

  return (
    <>
      <Header brand="현황판 관리" onSignOut={signOut} />
      <main aria-busy={!shown || undefined}>
        {shown && (
          <div className="page adm">
            {crumbs && crumbs.length > 0 && !failed && (
              <nav className="crumbs" aria-label="위치">
                <ol>
                  {crumbs.map((c) => (
                    <li key={c.label}>{c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}</li>
                  ))}
                </ol>
              </nav>
            )}
            <h1 ref={h1} tabIndex={-1}>
              {shown}
            </h1>
            {failed ? (
              <>
                <p className="say long">잠시 후 다시 시도해 주세요.</p>
                <button type="button" className="btn auto adm-top" onClick={onRetry}>
                  다시 불러오기
                </button>
              </>
            ) : missing ? (
              <>
                <p className="say long">주소가 바뀌었거나 없는 항목입니다.</p>
                <p className="aside">
                  <Link className="lk" to="/admin">
                    고객사 목록으로
                  </Link>
                </p>
              </>
            ) : (
              children
            )}
          </div>
        )}
      </main>
      {shown && <footer className="foot">{email} 로 로그인했습니다. 관리자만 볼 수 있는 화면입니다.</footer>}
    </>
  );
}
