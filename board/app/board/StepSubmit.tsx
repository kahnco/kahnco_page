import type { GuideStep } from "../../model";
import { monthDayTime } from "../format";
import { sentLabel, type SubmissionView } from "../submissions";
import type { UploadView } from "../uploads";
import { DoneSubmit } from "./DoneSubmit";
import { StepFiles, type SendFile } from "./StepFiles";
import { TextSubmit } from "./TextSubmit";

/** 글 하나 또는 「다 했습니다」 하나를 보낸다. */
export type SendSubmit = (draft: { stepKey: string; kind: "text" | "done"; value: string; note: string }) => Promise<void>;

interface StepSubmitProps {
  step: GuideStep;
  uploads: Record<string, UploadView[]>;
  submissions: Record<string, SubmissionView[]>;
  /**
   * send: 고객(칸을 쓸 수 있다). preview: 관리자 미리보기(칸이 같은 자리에 보이지만 누를 수 없다).
   * list: 끝난 단계(칸 없이 보낸 것만).
   */
  mode: "send" | "preview" | "list";
  onUpload?: SendFile;
  onSubmit?: SendSubmit;
}

const never = async () => {
  throw new Error("보낼 수 없는 화면입니다.");
};

/**
 * 한 단계의 제출 칸들(파일 · 글 · 다 했습니다)과 「보내 주신 내용」.
 * 보낸 글 · 다 했습니다는 새것이 위로 쌓인다(값 · 보낸 사람 · 시각). 파일은 파일 칸마다 「보내 주신 파일」로 보인다.
 */
export function StepSubmit({ step, uploads, submissions, mode, onUpload = never, onSubmit = never }: StepSubmitProps) {
  const fields = step.submit ?? [];
  const sent = fields
    .flatMap((f) => (f.kind === "file" ? [] : (submissions[f.key] ?? []).map((s) => ({ s, f }))))
    .sort((a, b) => b.s.at - a.s.at);
  const files = fields.reduce((n, f) => n + (f.kind === "file" ? (uploads[f.key]?.length ?? 0) : 0), 0);
  if (fields.length === 0 || (mode === "list" && sent.length === 0 && files === 0)) return null;
  const preview = mode === "preview";
  const hasText = fields.some((f) => f.kind === "text");

  return (
    <div className={preview ? "sub pre" : "sub"}>
      {preview && <p className="subp">고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.</p>}
      {fields.map((f) => {
        if (f.kind === "file") {
          return <StepFiles key={f.key} stepKey={f.key} label={f.label} files={uploads[f.key] ?? []} mode={mode} onSend={onUpload} />;
        }
        if (mode === "list") return null;
        if (f.kind === "text") return <TextSubmit key={f.key} field={f} preview={preview} onSubmit={onSubmit} />;
        return <DoneSubmit key={f.key} field={f} preview={preview} warn={!hasText} onSubmit={onSubmit} />;
      })}
      {sent.length > 0 && (
        <div className="sent-l">
          <h5>
            보내 주신 내용 <span className="cnt tnum">{sent.length}건</span>
          </h5>
          <ul className="files">
            {sent.map(({ s, f }) => (
              <li key={s.id}>
                <p className="fn sv">{sentLabel(f, s)}</p>
                <p className="fw tnum">{[s.byName, s.at > 0 && monthDayTime(new Date(s.at))].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview && sent.length === 0 && files === 0 && <p className="subn">아직 받은 것이 없습니다.</p>}
    </div>
  );
}
