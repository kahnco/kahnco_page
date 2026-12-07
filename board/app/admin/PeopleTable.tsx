import type { ReactNode } from "react";
import type { PersonRow } from "./data";

export interface PersonLine {
  email: string;
  /** 사람 문서가 없는 이메일이면 null (예전에 스크립트로 넣은 것). */
  person: PersonRow | null;
}

interface PeopleTableProps {
  caption: string;
  lines: PersonLine[];
  /** 그 줄의 오른쪽 끝에 놓을 것(「중지」, 「배정 해제」). */
  action: (line: PersonLine) => ReactNode;
  /** 그 줄 바로 아래에 펼칠 것(확인 문장). 없으면 null. */
  below: (line: PersonLine) => ReactNode;
}

/** 사람 표: 이름 · 이메일 · 상태 · 하는 일. 좁은 화면에서는 한 사람이 한 덩이로 쌓인다. */
export function PeopleTable({ caption, lines, action, below }: PeopleTableProps) {
  return (
    <table className="adm-table" role="table">
      <caption className="sr">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">이름</th>
          <th scope="col" role="columnheader">이메일</th>
          <th scope="col" role="columnheader">상태</th>
          <th scope="col" role="columnheader">
            <span className="sr">하는 일</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {lines.map((line) => {
          const extra = below(line);
          const off = line.person ? !line.person.active : false;
          return (
            <tr key={line.email} role="row" className={off ? "off" : undefined} data-email={line.email}>
              <td className="nm" role="cell">{line.person?.name || "이름 없음"}</td>
              <td className="em" role="cell">{line.email}</td>
              <td className="st" role="cell">{!line.person ? "등록 안 됨" : off ? "중지" : "사용"}</td>
              <td className="act" role="cell">{action(line)}</td>
              {extra && <td className="more" role="cell">{extra}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
