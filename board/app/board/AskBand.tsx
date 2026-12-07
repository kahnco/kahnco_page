import { useState } from "react";
import type { AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { Question } from "./Question";

interface AskBandProps {
  questions: ItemView[];
  media: Record<string, MediaView>;
  /** 질문마다 지금의 답. */
  current: Record<string, AnswerView>;
  /** 아직 답이 없는 질문 수. */
  waiting: number;
  canAnswer: boolean;
  myEmail: string;
  onSend: (draft: AnswerDraft) => Promise<void>;
}

/** 「정해 주실 것」 — 남색 띠. 질문은 한 줄씩 접혀 있고, 답할 차례인 것 하나가 펼쳐져 있다. */
export function AskBand({ questions, media, current, waiting, canAnswer, myEmail, onSend }: AskBandProps) {
  const firstWaiting = (skip?: string) => questions.find((q) => !current[q.id] && q.id !== skip)?.id;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([firstWaiting() ?? questions[0]?.id]));

  const toggle = (id: string, on: boolean) =>
    setOpen((prev) => {
      if (prev.has(id) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <section className="askband" id="ask" aria-labelledby="ask-h">
      <div className="askband-in">
        <div className="left">
          <h2 id="ask-h">정해 주실 것</h2>
          <p className="lead">
            {waiting > 0
              ? "고르시거나 메모를 남기시면 그대로 작업에 반영합니다. 무엇을 언제 정했는지는 아래 기록에 남습니다."
              : "모두 답해 주셨습니다. 보내신 답은 아래 「정한 것 기록」에서 다시 보실 수 있습니다."}
          </p>
        </div>
        <div className="qs">
          {questions.map((q) => (
            <Question
              key={q.id}
              q={q}
              media={media}
              current={current[q.id]}
              open={open.has(q.id)}
              onToggle={(on) => toggle(q.id, on)}
              canAnswer={canAnswer}
              myEmail={myEmail}
              onSend={async (draft) => {
                await onSend(draft);
                // 보낸 뒤에는 다음으로 답할 질문을 펼쳐 둔다.
                const next = firstWaiting(q.id);
                if (next) toggle(next, true);
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
