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
 * 「고객님 차례」 — 고객이 하실 일만 모은 카드(정해 주실 것 + 준비해 주실 것).
 * 질문은 아직 답이 없는 첫 질문만 펼쳐 두고 나머지는 제목만 보인다. 답을 보내면 그다음 질문이 펼쳐진다.
 * 남은 것이 없으면 「지금은 하실 일이 없습니다」 한 줄로 줄인다. 이미 보낸 답은 다시 고를 수 있게 그 아래 짧게 남는다.
 */
export function YourTurn({ questions, media, current, waiting, steps, canAnswer, myEmail, onSend }: YourTurnProps) {
  // 가장 나중에 손댄 질문. 그 질문의 「보내기」만 채운 버튼이다(채운 버튼은 화면에 하나).
  const [active, setActive] = useState<string>();
  // 손으로 펼치거나 접은 질문. 손대지 않은 질문은 「답이 없는 첫 질문인가」를 따른다.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const first = questions.find((q) => !current[q.id])?.id;
  const setOpen = (id: string, open: boolean) => setOpened((prev) => (prev[id] === open ? prev : { ...prev, [id]: open }));
  const left = steps.filter((s) => !s.done).length;

  return (
    <section className="card you" id="you" aria-labelledby="you-h">
      <h2 id="you-h">고객님 차례</h2>
      {waiting === 0 && left === 0 && <p className="none">지금은 하실 일이 없습니다</p>}
      {questions.length > 0 && (
        <div className="ask" id="ask">
          <h3 className="colh">정해 주실 것{waiting > 0 && <> <span className="cnt tnum">{waiting}</span></>}</h3>
          {questions.map((q) => (
            <Question
              key={q.id}
              q={q}
              media={media}
              current={current[q.id]}
              active={active === q.id}
              onActive={() => {
                setActive(q.id);
                // 손댄 질문은 답을 보낸 뒤에도 펼쳐 둔다(무엇을 보냈는지 그 자리에서 보인다).
                setOpen(q.id, true);
              }}
              open={opened[q.id] ?? q.id === first}
              onOpen={(open) => setOpen(q.id, open)}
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
