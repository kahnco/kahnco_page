import { useState } from "react";
import type { GuideStep } from "../../model";
import type { AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { Guide } from "./Guide";
import { Question } from "./Question";

interface YourTurnProps {
  questions: ItemView[];
  media: Record<string, MediaView>;
  /** 질문마다 지금의 답. */
  current: Record<string, AnswerView>;
  /** 아직 답이 없는 질문 수. */
  waiting: number;
  steps: readonly GuideStep[];
  canAnswer: boolean;
  myEmail: string;
  onSend: (draft: AnswerDraft) => Promise<void>;
}

/**
 * 「고객님 차례」 — 고객이 하실 일만 모은 회색 칸(정해 주실 것 + 준비해 주실 것).
 * 남은 것이 없으면 「지금은 하실 일이 없습니다」 한 줄로 줄인다. 이미 보낸 답은 다시 고를 수 있게 그 아래 짧게 남는다.
 */
export function YourTurn({ questions, media, current, waiting, steps, canAnswer, myEmail, onSend }: YourTurnProps) {
  // 가장 나중에 손댄 질문. 그 질문의 「보내기」만 채운 버튼이다(채운 버튼은 화면에 하나).
  const [active, setActive] = useState<string>();
  const left = steps.filter((s) => !s.done).length;
  const sub = [waiting > 0 && `정해 주실 것 ${waiting}건`, left > 0 && `준비해 주실 것 ${left}단계`].filter(Boolean).join(" · ");

  return (
    <section className="you" id="you" aria-labelledby="you-h">
      <h2 id="you-h">고객님 차례</h2>
      <p className="sub tnum">{sub || "지금은 하실 일이 없습니다"}</p>
      {questions.length > 0 && (
        <div className="ask" id="ask">
          <h3 className="colh">정해 주실 것</h3>
          {waiting === 0 && <p className="lead">모두 답해 주셨습니다. 보내신 답은 아래 「정한 것 기록」에도 남아 있습니다.</p>}
          {questions.map((q) => (
            <Question
              key={q.id}
              q={q}
              media={media}
              current={current[q.id]}
              active={active === q.id}
              onActive={() => setActive(q.id)}
              canAnswer={canAnswer}
              myEmail={myEmail}
              onSend={onSend}
            />
          ))}
        </div>
      )}
      {left > 0 && <Guide steps={steps} />}
    </section>
  );
}
