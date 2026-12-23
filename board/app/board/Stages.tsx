import type { Stage } from "../../model";
import { stageSteps } from "../stages";

const SAY = { done: "끝난 단계", now: "지금 단계", next: "다음 단계" } as const;

/** 진행 막대. 넓은 화면은 칸마다 이름이 붙고, 휴대폰은 막대 아래에 지금 단계 이름 하나만 보인다(읽어 주는 글은 같다). */
export function Stages({ stages, finished }: { stages: readonly Stage[]; finished: boolean }) {
  if (stages.length === 0) return null;
  const steps = stageSteps(stages, finished);
  const now = stages[steps.indexOf("now")];
  return (
    <>
      <ol className="stages" aria-label="단계" style={{ gridTemplateColumns: `repeat(${stages.length}, 1fr)` }}>
        {stages.map((s, i) => (
          <li className={steps[i]} key={i} aria-current={steps[i] === "now" ? "step" : undefined}>
            <span className="sr">{SAY[steps[i]]}: </span>
            <span className="nm">{s.title}</span>
          </li>
        ))}
      </ol>
      {now && (
        <p className="stage-now" aria-hidden="true">
          {now.title}
        </p>
      )}
    </>
  );
}
