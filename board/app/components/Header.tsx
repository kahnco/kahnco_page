import { Link } from "react-router-dom";

interface HeaderProps {
  /** 가운데 굵은 글자. 현황판에서는 프로젝트 이름. */
  brand?: string;
  /** 「내 프로젝트」로 돌아가는 글자를 붙일지. 프로젝트가 여러 개일 때만. */
  back?: boolean;
  who?: string;
  onSignOut?: () => void;
  onBoard?: boolean;
}

export function Header({ brand = "칸코테크 현황판", back, who, onSignOut, onBoard }: HeaderProps) {
  return (
    <header className={onBoard ? "gn on-board" : "gn"}>
      <div className="gn-in">
        <span className="gn-l">
          {back && (
            <Link className="gn-back" to="/" aria-label="내 프로젝트 목록으로">
              내 프로젝트
            </Link>
          )}
          <span className="gn-brand">{brand}</span>
        </span>
        {onSignOut && (
          <span className="gn-me">
            {who && <span className="who">{who}</span>}
            <button type="button" className="out" onClick={onSignOut}>
              로그아웃
            </button>
          </span>
        )}
      </div>
    </header>
  );
}
