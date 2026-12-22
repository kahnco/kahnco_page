import type { ReactNode } from "react";

interface MoreProps {
  id?: string;
  /** 무엇이 몇 개 접혀 있는지. 뒤에 「보기」가 붙고, 펼치면 「접기」로 바뀐다. */
  label: ReactNode;
  children: ReactNode;
}

/** 「… 보기 ›」 한 줄 링크. 누르면 그 자리에서 나머지가 펼쳐진다. 접힌 동안 안의 그림은 받지 않는다. */
export function More({ id, label, children }: MoreProps) {
  return (
    <details className="more" id={id}>
      <summary>
        <span className="morel tnum">
          {label} <span className="shut">보기</span>
          <span className="open">접기</span>
        </span>
      </summary>
      {children}
    </details>
  );
}
