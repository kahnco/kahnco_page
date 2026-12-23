import { useState } from "react";
import type { SubmitField, TaskRow } from "../../model";
import type { PartState } from "../tasks";
import type { SendSubmit } from "./TextSend";

interface OutLinkProps {
  link: NonNullable<TaskRow["link"]>;
  /** link.done 이 가리키는 「다 했습니다」 칸. */
  field?: Extract<SubmitField, { kind: "done" }>;
  /** 이 줄의 상태. 이미 알렸으면(waiting) 그 사실을, 번호까지 받았으면(sent) 링크만 보인다. */
  state: PartState;
  canSend: boolean;
  onSend: SendSubmit;
  onDone: () => void;
}

/** 칸 아래의 바깥 링크(「번호가 없어요」). 누르면 새 탭에서 열리고, 그 옆에 「신청했습니다」가 조용히 나온다. */
export function OutLink({ link, field, state, canSend, onSend, onDone }: OutLinkProps) {
  const [opened, setOpened] = useState(false);
  const [step, setStep] = useState<"idle" | "sending" | "failed">("idle");
  const tell = () => {
    if (!field || step === "sending") return;
    setStep("sending");
    onSend({ stepKey: field.key, kind: "done", value: "", note: "" }).then(
      () => {
        setStep("idle");
        onDone();
      },
      () => setStep("failed"),
    );
  };
  return (
    <p className="after">
      <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>
        {link.label}
      </a>
      {field && state === "waiting" && <span className="due">{field.label ?? "다 했습니다"} · 알려 주셨습니다</span>}
      {field && state === "open" && opened && (
        <button type="button" className="tbtn" disabled={!canSend || step === "sending"} onClick={tell}>
          {field.label ?? "다 했습니다"}
        </button>
      )}
      {step === "failed" && (
        <span className="err" role="alert">
          보내지 못했습니다. 잠시 뒤에 다시 해 주세요.
        </span>
      )}
    </p>
  );
}
