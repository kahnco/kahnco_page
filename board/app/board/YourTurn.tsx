import { useState } from "react";
import type { GuideStep } from "../../model";
import type { AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { fileKeys, sendKeys } from "../guide";
import type { SubmissionView } from "../submissions";
import type { UploadView } from "../uploads";
import { Guide } from "./Guide";
import type { SendFile } from "./StepFiles";
import type { SendSubmit } from "./StepSubmit";
import { Question } from "./Question";
import type { Zoomed } from "./Shot";

interface YourTurnProps {
  questions: ItemView[];
  media: Record<string, MediaView>;
  /** 선택지 그림을 크게 본다. */
  onZoom: (z: Zoomed) => void;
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
  /** 파일 받는 단계마다 올라온 파일. */
  uploads: Record<string, UploadView[]>;
  onUpload: SendFile;
  /** 글 · 다 했습니다 칸마다 보낸 것. */
  submissions: Record<string, SubmissionView[]>;
  onSubmit: SendSubmit;
}

/**
 * 「고객님께서 해 주실 일」 — 고객이 하실 일만 모은 카드(결정해 주실 사항 + 진행해 주실 절차).
 * 질문은 아직 답이 없는 첫 질문만 펼쳐 두고 나머지는 제목만 보인다. 답을 보내면 그다음 질문이 펼쳐진다.
 * 열 때부터 남은 것이 없으면 한 줄로 접는다. 이미 보낸 답은 그 줄을 펼치면 나오고, 다시 고를 수 있다.
 * 보는 동안 마지막 답을 보냈을 때는 접지 않는다: 「보냈습니다」가 눈앞에서 사라지면 보내졌는지 알 수 없다.
 */
export function YourTurn({ questions, media, onZoom, current, waiting, steps, settled, had, canAnswer, myEmail, onSend, uploads, onUpload, submissions, onSubmit }: YourTurnProps) {
  // 가장 나중에 손댄 질문. 그 질문의 「보내기」만 채운 버튼이다(채운 버튼은 화면에 하나).
  const [active, setActive] = useState<string>();
  // 손으로 펼치거나 접은 질문. 손대지 않은 질문은 「답이 없는 첫 질문인가」를 따른다.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // 이 화면에서 손댄 질문. 답을 보내도 제자리에 남는다(「보냈습니다」가 접힌 줄 속으로 사라지지 않게).
  const [touched, setTouched] = useState<Record<string, true>>({});
  // 「답한 질문 N개 보기」를 펼쳤는가.
  const [shown, setShown] = useState(false);
  const first = questions.find((q) => !current[q.id])?.id;
  const setOpen = (id: string, open: boolean) => setOpened((prev) => (prev[id] === open ? prev : { ...prev, [id]: open }));
  const left = steps.filter((s) => !s.done).length;
  const nothing = had ? "해 주실 일을 모두 마치셨습니다" : "지금은 해 주실 일이 없습니다";
  const guide = <Guide steps={steps} uploads={uploads} submissions={submissions} canSend={canAnswer} onUpload={onUpload} onSubmit={onSubmit} />;
  // 다 끝나 접힌 카드에서도 보내 주신 파일 · 내용은 펼치면 보인다.
  const sentFiles = steps.reduce((n, s) => n + fileKeys(s).reduce((m, k) => m + (uploads[k]?.length ?? 0), 0), 0);
  const sentNotes = steps.reduce((n, s) => n + sendKeys(s).reduce((m, k) => m + (submissions[k]?.length ?? 0), 0), 0);
  const sentAny = sentFiles + sentNotes > 0;

  // 답한 질문은 한 줄로 접는다. 이 화면에서 손댄 질문은 접지 않는다. 다 끝나 접힌 카드 안에서는 모두 펼쳐 보인다.
  const folds = (q: ItemView) => !settled && !!current[q.id] && !touched[q.id];
  const answered = questions.filter(folds).length;
  const row = (q: ItemView, i: number) => (
        <Question
          key={q.id}
          q={q}
          no={i + 1}
          media={media}
          onZoom={onZoom}
          current={current[q.id]}
          active={active === q.id}
          onActive={() => {
            setActive(q.id);
            // 접힌 칸에서 다시 고르는 질문은 그 자리에 둔다. 위로 옮기면 새로 그려져 고르던 것이 사라진다.
            if (!folds(q)) setTouched((prev) => (prev[q.id] ? prev : { ...prev, [q.id]: true }));
            // 손댄 질문은 답을 보낸 뒤에도 펼쳐 둔다(무엇을 보냈는지 그 자리에서 보인다).
            setOpen(q.id, true);
          }}
          open={opened[q.id] ?? q.id === first}
          onOpen={(open) => setOpen(q.id, open)}
          canAnswer={canAnswer}
          myEmail={myEmail}
          onSend={onSend}
        />
  );
  const ask = questions.length > 0 && (
    <div className="ask" id="ask">
      <h3 className="blkh">
        결정해 주실 사항{waiting > 0 && <> <span className="pill tnum">{waiting}개 답 기다림</span></>}
      </h3>
      {questions.map((q, i) => !folds(q) && row(q, i))}
      {answered > 0 && (
        <>
          {shown && questions.map((q, i) => folds(q) && row(q, i))}
          <button type="button" className={shown ? "asked on tnum" : "asked tnum"} aria-expanded={shown} onClick={() => setShown(!shown)}>
            {shown ? "답한 질문 접기" : `답한 질문 ${answered}개 보기`}
          </button>
        </>
      )}
    </div>
  );

  if (settled) {
    const line = <h2 className={had ? "fin ok" : "fin"}>{nothing}</h2>;
    return (
      <section className="card you" id="you" aria-label="고객님께서 해 주실 일">
        {ask || sentAny ? (
          <details className="more">
            <summary>
              {line}
              <span className="morel tnum">
                {[ask && `보낸 답 ${questions.length}개`, sentFiles > 0 && `파일 ${sentFiles}개`, sentNotes > 0 && `보낸 내용 ${sentNotes}건`].filter(Boolean).join(" · ")} <span className="shut">보기</span>
                <span className="open">접기</span>
              </span>
            </summary>
            {ask}
            {ask && sentAny && <hr className="split" />}
            {sentAny && guide}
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
      {/* 두 묶음이 다 보일 때만 나눔선. 한쪽만 있으면 선이 혼자 남는다. */}
      {ask && left > 0 && <hr className="split" />}
      {left > 0 && guide}
    </section>
  );
}
