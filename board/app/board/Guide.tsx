import type { GuideStep } from "../../model";
import { Prose } from "./Prose";

/** 「준비해 주실 것」 — 고객이 할 일을 순서대로. 제목만 보이고, 누르면 그 자리에서 설명이 펼쳐진다. */
export function Guide({ steps }: { steps: readonly GuideStep[] }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <div className="guide" id="guide">
      <h3 className="colh">준비해 주실 것</h3>
      <p className="lead tnum">
        {steps.length}단계 중 {done}단계 끝 · 눌러서 자세히 보기
      </p>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <details className={s.done ? "fold ok" : "fold"}>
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
        ))}
      </ol>
    </div>
  );
}
