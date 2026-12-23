import { useRef, useState, type FormEvent } from "react";
import { SUBMIT_LIMITS, type SubmitField } from "../../model";
import { checkFree, checkText, sentText, textProblem, type SubmissionView } from "../submissions";
import { SentNote } from "./SentNote";

/** 글 하나 또는 「다 했습니다」 하나를 보낸다. */
export type SendSubmit = (draft: { stepKey: string; kind: "text" | "done"; value: string; note: string }) => Promise<void>;

interface TextSendProps {
  field: Extract<SubmitField, { kind: "text" | "done" }>;
  /** 이 칸에 보낸 것, 새것이 위. */
  got: readonly SubmissionView[];
  canSend: boolean;
  myEmail: string;
  onSend: SendSubmit;
  onDone: () => void;
}

/**
 * 한 줄 칸과 단추. 글 칸(D-U-N-S 번호 · 회사 메일)은 모양이 맞아야 단추가 켜지고,
 * 「다 했습니다」 칸은 메모를 비워도 된다(단추의 글자는 판의 label).
 * 카드 번호처럼 보이는 긴 숫자나 「비밀번호」 낱말은 적는 자리에서 바로 막는다. 다시 보내면 새 줄로 쌓인다(고치기 · 지우기 없음).
 */
export function TextSend({ field, got, canSend, myEmail, onSend, onDone }: TextSendProps) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const isText = field.kind === "text";
  const name = isText ? field.label : "메모";
  const free = checkFree(text.trim());
  const checked = isText ? checkText(field, text) : free ? { problem: free } : { value: text.trim() };
  const hint = isText ? (field.format === "duns" ? "9자리 숫자" : field.example) : (field.hint ?? "남기실 말이 있으면 한 줄로");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || !canSend || !("value" in checked)) return;
    busy.current = true;
    setProblem("");
    setSending(true);
    try {
      await onSend({ stepKey: field.key, kind: field.kind, value: isText ? checked.value : "", note: isText ? "" : checked.value });
      setText("");
      onDone();
    } catch {
      setProblem(textProblem(name, "failed"));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const shown = free ? textProblem(name, free) : problem;
  return (
    <form className="form" noValidate onSubmit={submit} data-key={field.key}>
      {got[0] && (
        <SentNote at={got[0].at} byEmail={got[0].byEmail} byName={got[0].byName} myEmail={myEmail}>
          {sentText(field, got[0])}
        </SentNote>
      )}
      <div className="line">
        <input
          className="field"
          type={isText && field.format === "email" ? "email" : "text"}
          inputMode={isText && field.format === "duns" ? "numeric" : undefined}
          autoComplete="off"
          maxLength={isText ? SUBMIT_LIMITS.value : SUBMIT_LIMITS.note}
          placeholder={hint}
          aria-label={name}
          aria-invalid={shown !== "" || undefined}
          disabled={!canSend}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem("");
          }}
          onBlur={() => text.trim() !== "" && "problem" in checked && setProblem(textProblem(name, checked.problem))}
        />
        <button type="submit" className="go" disabled={!canSend || sending || !("value" in checked)}>
          {sending ? "보내는 중" : isText ? "보내기" : (field.label ?? "다 했습니다")}
        </button>
      </div>
      {shown && (
        <p className="err" role="alert">
          {shown}
        </p>
      )}
    </form>
  );
}
