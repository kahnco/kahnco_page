import type { RecordLine } from "../answers";
import { monthDay } from "../format";

interface RecordsProps {
  lines: RecordLine[];
}

/** 「정한 것 기록」 — 받은 답 전부, 나중 것부터. 누가 언제 무엇을 정했는지. 답이 없으면 그리지 않는다. */
export function Records({ lines }: RecordsProps) {
  if (lines.length === 0) return null;
  return (
    <section className="card" id="log">
      <h2>정한 것 기록</h2>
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
