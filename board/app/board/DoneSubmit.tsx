import { useId, useState, type FormEvent } from "react";
import { SUBMIT_LIMITS, type SubmitField } from "../../model";
import { checkFree, NO_SECRET_TEXT, textProblem } from "../submissions";
import type { SendSubmit } from "./StepSubmit";

interface DoneSubmitProps {
  field: Extract<SubmitField, { kind: "done" }>;
  preview: boolean;
  /** 메모 칸 아래에 「비밀번호 · 카드 번호는 적지 마세요」를 붙일까(같은 단계에 글 칸이 있으면 거기에 이미 붙어 있다). */
  warn: boolean;
  onSubmit: SendSubmit;
}

/**
 * 「다 했습니다」 버튼과 고르는 메모 한 줄. 보내도 단계가 끝남으로 바뀌지는 않는다 — 우리가 확인하고 판에서 끝낸다.
 */
export function DoneSubmit({ field, preview, warn, onSubmit }: DoneSubmitProps) {
  const id = useId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const label = field.label ?? "다 했습니다";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || preview) return;
    const memo = note.trim();
    const bad = checkFree(memo);
    setSent(false);
    if (bad) return setProblem(textProblem("메모", bad));
    setProblem("");
    setBusy(true);
    try {
      await onSubmit({ stepKey: field.key, kind: "done", value: "", note: memo });
      setNote("");
      setSent(true);
    } catch {
      setProblem(textProblem("메모", "failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sbf sbd" noValidate onSubmit={submit} data-key={field.key}>
      <label className="sbl" htmlFor={id}>
        메모 <em>(안 쓰셔도 됩니다)</em>
      </label>
      <div className="sbr">
        <input
          id={id}
          className="sbi"
          type="text"
          autoComplete="off"
          maxLength={SUBMIT_LIMITS.note}
          placeholder={field.hint ?? "남기실 말이 있으면 한 줄로"}
          disabled={preview}
          aria-invalid={problem !== "" || undefined}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setProblem("");
            setSent(false);
          }}
        />
        <button type="submit" className="btn2 sbb" disabled={preview || busy}>
          {busy ? "보내는 중" : label}
        </button>
      </div>
      {warn && <p className="sbh">{NO_SECRET_TEXT}</p>}
      <p className="err sbe" role="alert">
        {problem}
      </p>
      <p className="sbs" role="status">
        {sent && "알려 주셔서 감사합니다. 확인하고 이 단계를 끝냄으로 바꾸겠습니다."}
      </p>
    </form>
  );
}
