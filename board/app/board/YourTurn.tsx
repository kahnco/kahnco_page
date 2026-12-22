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
  /** 이 화면을 열 때 이미 해 주실 일이 0개였는가. 그러면 한 줄 완료 표시로 접어 둔다. */
  settled: boolean;
  /** 이 프로젝트에 해 주실 일이 있기는 했는가. 처음부터 없었으면 「마치셨습니다」라고 하지 않는다. */
  had: boolean;
  canAnswer: boolean;
  myEmail: string;
  onSend: (draft: AnswerDraft) => Promise<void>;
}

/**
 * 「고객님께서 해 주실 일」 — 고객이 하실 일만 모은 카드(결정해 주실 사항 + 진행해 주실 절차).
 * 질문은 아직 답이 없는 첫 질문만 펼쳐 두고 나머지는 제목만 보인다. 답을 보내면 그다음 질문이 펼쳐진다.
 * 열 때부터 남은 것이 없으면 한 줄로 접는다. 이미 보낸 답은 그 줄을 펼치면 나오고, 다시 고를 수 있다.
 * 보는 동안 마지막 답을 보냈을 때는 접지 않는다: 「보냈습니다」가 눈앞에서 사라지면 보내졌는지 알 수 없다.
 */
export function YourTurn({ questions, media, current, waiting, steps, settled, had, canAnswer, myEmail, onSend }: YourTurnProps) {
  // 가장 나중에 손댄 질문. 그 질문의 「보내기」만 채운 버튼이다(채운 버튼은 화면에 하나).
  const [active, setActive] = useState<string>();
  // 손으로 펼치거나 접은 질문. 손대지 않은 질문은 「답이 없는 첫 질문인가」를 따른다.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const first = questions.find((q) => !current[q.id])?.id;
  const setOpen = (id: string, open: boolean) => setOpened((prev) => (prev[id] === open ? prev : { ...prev, [id]: open }));
  const left = steps.filter((s) => !s.done).length;
  const nothing = had ? "해 주실 일을 모두 마치셨습니다" : "지금은 해 주실 일이 없습니다";

  const ask = questions.length > 0 && (
    <div className="ask" id="ask">
      <h3 className="blkh">
        결정해 주실 사항{waiting > 0 && <> <span className="pill tnum">{waiting}개 답 기다림</span></>}
      </h3>
      {questions.map((q, i) => (
        <Question
          key={q.id}
          q={q}
          no={i + 1}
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
  );

  if (settled) {
    const line = <h2 className={had ? "fin ok" : "fin"}>{nothing}</h2>;
    return (
      <section className="card you" id="you" aria-label="고객님께서 해 주실 일">
        {ask ? (
          <details className="more">
            <summary>
              {line}
              <span className="morel tnum">
                보낸 답 {questions.length}개 <span className="shut">보기</span>
                <span className="open">접기</span>
              </span>
            </summary>
            {ask}
          </details>
        ) : (
          line
        )}
      </section>
    );
  }

  return (
    <section className="card you" id="you" aria-labelledby="you-h">
      <h2 id="you-h">고객님께서 해 주실 일</h2>
      {waiting === 0 && left === 0 && <p className="none">{nothing}</p>}
      {ask}
      {left > 0 && <Guide steps={steps} />}
    </section>
  );
}
