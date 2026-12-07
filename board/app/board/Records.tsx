import type { RecordLine } from "../answers";
import { monthDay } from "../format";

interface RecordsProps {
  lines: RecordLine[];
  /** 지금 답을 받는 질문이 하나도 없을 때의 안내 한 줄을 붙일지. */
  nothingToAsk: boolean;
}

/** 「정한 것 기록」 — 받은 답 전부, 나중 것부터. 누가 언제 무엇을 정했는지. 답이 없으면 그리지 않는다. */
export function Records({ lines, nothingToAsk }: RecordsProps) {
  if (lines.length === 0) return null;
  return (
    <section className="grp" id="log">
      <h2>정한 것 기록</h2>
      {nothingToAsk && <p className="note">지금은 확인해 주실 것이 없습니다. 지금까지 정해 주신 것은 아래와 같습니다.</p>}
      <ol className="log">
        {lines.map((l) => (
          <li className={l.fresh ? "new" : undefined} key={l.id}>
            <span className="d tnum">
              {l.fresh ? "방금" : l.at > 0 ? monthDay(new Date(l.at)) : ""}
              {l.byName && <span className="by"> · {l.byName}</span>}
            </span>
            <div>
              {l.label && <b>{l.label}</b>}
              <p>{l.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
