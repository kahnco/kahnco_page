import type { ProjectView } from "../data";
import { weekLine } from "../format";

/** 일정에 그릴 것이 하나라도 있는가. */
export function hasSchedule({ weeksTotal, nextUpdate, deliveryDue }: ProjectView): boolean {
  return (weeksTotal > 0 && weeksTotal <= 52) || Boolean(nextUpdate || deliveryDue);
}

/**
 * 「일정」 — 얇은 주차 막대와 다음 갱신 · 납품 예정.
 * 이름표와 날짜는 다른 칸의 줄(.ln: 이름표 88px 칸 · 사이 16px)과 같은 격자에 놓는다.
 * 셋 다 없어도 되는 값이다. 없는 줄은 그리지 않고, 셋 다 없으면 이 칸 자체를 그리지 않는다.
 */
export function Schedule({ project }: { project: ProjectView }) {
  const { week, weeksTotal, nextUpdate, deliveryDue } = project;
  const bar = weeksTotal > 0 && weeksTotal <= 52;
  if (!hasSchedule(project)) return null;
  return (
    <div className="rows sched" id="when">
      <h3 className="colh">일정</h3>
      {bar && (
        <div
          className="weekbar"
          role="img"
          aria-label={weekLine(week, weeksTotal)}
          style={{ gridTemplateColumns: `repeat(${weeksTotal}, 1fr)` }}
        >
          {Array.from({ length: weeksTotal }, (_, i) => (
            <span className={i + 1 < week ? "done" : i + 1 === week ? "now" : undefined} key={i}>
              <i />
            </span>
          ))}
        </div>
      )}
      {(nextUpdate || deliveryDue) && (
        <ol>
          {nextUpdate && (
            <li className="it">
              <div className="ln">
                <span className="when tnum">다음 갱신</span>
                <span className="t">{nextUpdate}</span>
              </div>
            </li>
          )}
          {deliveryDue && (
            <li className="it">
              <div className="ln">
                <span className="when tnum">납품 예정</span>
                <span className="t">{deliveryDue}</span>
              </div>
            </li>
          )}
        </ol>
      )}
    </div>
  );
}
