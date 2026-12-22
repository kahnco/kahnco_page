import type { Stage } from "../../model";
import { stageLine, stageSteps } from "../stages";

const SAY = { done: "끝난 단계", now: "지금 단계", next: "다음 단계" } as const;

/** 맨 위의 단계 줄과, 몇 번째 단계인지 · 다음은 무엇인지 말하는 한 줄. 지금 단계를 강조한다. 좁은 화면에서는 지금 단계의 이름만 보인다(나머지는 선만, 읽어 주는 글은 그대로). */
export function Stages({ stages, finished }: { stages: readonly Stage[]; finished: boolean }) {
  if (stages.length === 0) return null;
  const steps = stageSteps(stages, finished);
  const line = stageLine(stages, finished);
  return (
    <>
      <ol className="stages" aria-label="단계">
        {stages.map((s, i) => (
          <li className={steps[i]} key={i} aria-current={steps[i] === "now" ? "step" : undefined}>
            <span className="sr">{SAY[steps[i]]}: </span>
            <span className="nm">{s.title}</span>
            {s.when && <span className="wh tnum">{s.when}</span>}
          </li>
        ))}
      </ol>
      {line && (
        <p className="stp tnum">
          <b>{line.at}</b>
          {line.rest}
        </p>
      )}
    </>
  );
}
