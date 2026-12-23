import { useState } from "react";
import type { GuideStep } from "../../model";
import { fileKeys, sendKeys, splitSteps } from "../guide";
import type { SubmissionView } from "../submissions";
import type { UploadView } from "../uploads";
import { Prose } from "./Prose";
import type { SendFile } from "./StepFiles";
import { StepSubmit, type SendSubmit } from "./StepSubmit";

interface GuideProps {
  steps: readonly GuideStep[];
  /** 파일 칸마다 올라온 파일. */
  uploads?: Record<string, UploadView[]>;
  /** 글 · 다 했습니다 칸마다 보낸 것. */
  submissions?: Record<string, SubmissionView[]>;
  /** 고객이 보낼 수 있는가. false 면 관리자 미리보기 — 칸이 같은 자리에 보이지만 누를 수 없다. */
  canSend?: boolean;
  onUpload?: SendFile;
  onSubmit?: SendSubmit;
}

/**
 * 「진행해 주실 절차」 — 고객이 할 일을 순서대로. 제목 줄 오른쪽 끝에 회색 글자 「끝낸 수 / 전체」, 그 아래 진행 막대.
 * 남은 단계(안 끝난 것)는 처음부터 모두 본문까지 펼쳐 두고, 그 첫 단계에 「지금」 표시(파란 원 번호).
 * 끝난 단계는 「끝난 단계 N개 보기」 한 줄로 접는다(「답한 질문 N개 보기」와 같은 모양). 누르면 남은 단계 아래에 원래 순서대로 나타난다.
 * 제출 칸이 있는 단계(submit)에는 본문 아래에 칸(파일 · 글 · 다 했습니다)과 「보내 주신 내용」이 붙는다. 끝난 단계에는 보낸 것만 남는다.
 * 안 끝난 단계에 무엇이든 보내 주셨으면 제목 옆에 「보내 주셨습니다 · 확인 중」(단계를 끝내는 것은 우리가 확인한 뒤 판에서).
 */
export function Guide({ steps, uploads = {}, submissions = {}, canSend = false, onUpload, onSubmit }: GuideProps) {
  const [shown, setShown] = useState(false);
  const { now, left, done } = splitSteps(steps);
  const row = (i: number) => {
    const s = steps[i];
    const got = fileKeys(s).some((k) => (uploads[k]?.length ?? 0) > 0) || sendKeys(s).some((k) => (submissions[k]?.length ?? 0) > 0);
    return (
      <li key={i}>
        <details className={s.done ? "fold ok" : i === now ? "fold cur" : "fold"} open={!s.done}>
          <summary>
            <span className="n tnum">{s.done ? <span role="img" aria-label="끝남">✓</span> : i + 1}</span>
            <h4>{s.title}</h4>
            {got && !s.done && <span className="chk">보내 주셨습니다 · 확인 중</span>}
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
            {s.submit && (
              <StepSubmit
                step={s}
                uploads={uploads}
                submissions={submissions}
                mode={s.done ? "list" : canSend ? "send" : "preview"}
                onUpload={onUpload}
                onSubmit={onSubmit}
              />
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
