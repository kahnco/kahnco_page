import type { GuideStep } from "../../model";
import { Prose } from "./Prose";

/** 「준비해 주실 것」 — 고객이 할 일을 순서대로. 왼쪽에 번호와 이름, 오른쪽에 설명. 없으면 그리지 않는다. */
export function Guide({ steps }: { steps: readonly GuideStep[] }) {
  if (steps.length === 0) return null;
  return (
    <section className="grp guide" id="guide">
      <h2>준비해 주실 것</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <h3>
              <span className="n tnum">{i + 1}</span>
              {s.title}
            </h3>
            <div className="tx">
              <Prose text={s.body} />
              {s.list && (
                <>
                  <h4>{s.list.title}</h4>
                  <ul>
                    {s.list.items.map((t, j) => (
                      <li key={j}>{t}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
