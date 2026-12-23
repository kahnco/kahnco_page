import { useId, useState, type FormEvent } from "react";
import { SUBMIT_LIMITS } from "../../model";
import { checkText, NO_SECRET_TEXT, textProblem, type TextField } from "../submissions";
import type { SendSubmit } from "./StepSubmit";

interface TextSubmitProps {
  field: TextField;
  /** 관리자 미리보기: 칸은 보이지만 누를 수 없다. */
  preview: boolean;
  onSubmit: SendSubmit;
}

/**
 * 한 줄 글 칸(예: D-U-N-S 번호, 회사 메일). 이름표 · 예시 · 형식 검사.
 * 카드 번호처럼 보이는 긴 숫자나 「비밀번호」 낱말이 든 것은 보내기 전에 막는다. 안내 한 줄이 늘 아래에 붙는다.
 * 다시 보내면 새 줄로 쌓인다(고치기 · 지우기 없음).
 */
export function TextSubmit({ field, preview, onSubmit }: TextSubmitProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || preview) return;
    const checked = checkText(field, text);
    setSent(false);
    if ("problem" in checked) return setProblem(textProblem(field.label, checked.problem));
    setProblem("");
    setBusy(true);
    try {
      await onSubmit({ stepKey: field.key, kind: "text", value: checked.value, note: "" });
      setText("");
      setSent(true);
    } catch {
      setProblem(textProblem(field.label, "failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sbf" noValidate onSubmit={submit} data-key={field.key}>
      <label className="sbl" htmlFor={id}>
        {field.label}
      </label>
      <div className="sbr">
        <input
          id={id}
          className="sbi"
          type={field.format === "email" ? "email" : "text"}
          inputMode={field.format === "duns" ? "numeric" : undefined}
          autoComplete="off"
          maxLength={SUBMIT_LIMITS.value}
          placeholder={field.example ? `예: ${field.example}` : undefined}
          disabled={preview}
          aria-invalid={problem !== "" || undefined}
          aria-describedby={`${id}-h`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem("");
            setSent(false);
          }}
        />
        <button type="submit" className="btn2 sbb" disabled={preview || busy}>
          {busy ? "보내는 중" : "보내기"}
        </button>
      </div>
      <p className="sbh" id={`${id}-h`}>
        {NO_SECRET_TEXT}
      </p>
      <p className="err sbe" role="alert">
        {problem}
      </p>
      <p className="sbs" role="status">
        {sent && "보냈습니다. 확인하고 알려 드리겠습니다."}
      </p>
    </form>
  );
}
