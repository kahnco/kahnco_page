import { useState } from "react";
import type { GuideStep } from "../../model";
import { splitSteps } from "../guide";
import { Prose } from "./Prose";

/**
 * 「진행해 주실 절차」 — 고객이 할 일을 순서대로. 제목 줄 오른쪽 끝에 회색 글자 「끝낸 수 / 전체」, 그 아래 진행 막대.
 * 남은 단계(안 끝난 것)는 처음부터 모두 본문까지 펼쳐 두고, 그 첫 단계에 「지금」 표시(파란 원 번호).
 * 끝난 단계는 「끝난 단계 N개 보기」 한 줄로 접는다(「답한 질문 N개 보기」와 같은 모양). 누르면 남은 단계 아래에 원래 순서대로 나타난다.
 */
export function Guide({ steps }: { steps: readonly GuideStep[] }) {
  const [shown, setShown] = useState(false);
  const { now, left, done } = splitSteps(steps);
  const row = (i: number) => {
    const s = steps[i];
    return (
      <li key={i}>
        <details className={s.done ? "fold ok" : i === now ? "fold cur" : "fold"} open={!s.done}>
          <summary>
            <span className="n tnum">{s.done ? <span role="img" aria-label="끝남">✓</span> : i + 1}</span>
            <h4>{s.title}</h4>
          </summary>
          <div className="tx">
            <Prose text={s.body} />
            {s.list && (
              <>
                <h5>{s.list.title}</h5>
                <ul>
                  {s.list.items.map((t, j) => (
                    <li key={j}>{t}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </details>
      </li>
    );
  };

  return (
    <div className="guide" id="guide">
      <h3 className="blkh">
        진행해 주실 절차{" "}
        <span className="cnt tnum">
          {done.length} / {steps.length}
        </span>
      </h3>
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${(done.length / steps.length) * 100}%` }} />
      </div>
      <ol>
        {left.map(row)}
        {shown && done.map(row)}
      </ol>
      {done.length > 0 && (
        <button type="button" className={shown ? "asked on tnum" : "asked tnum"} aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? "끝난 단계 접기" : `끝난 단계 ${done.length}개 보기`}
        </button>
      )}
    </div>
  );
}
