import { useState } from "react";
import type { SubmitField, TaskRow } from "../../model";
import type { MediaView } from "../data";
import type { PartState } from "../tasks";
import { Sheet } from "./Sheet";
import type { Zoomed } from "./Shot";
import { StepGuide } from "./StepGuide";
import type { SendSubmit } from "./TextSend";

interface OutLinkProps {
  link: NonNullable<TaskRow["link"]>;
  /** link.done 이 가리키는 「다 했습니다」 칸. */
  field?: Extract<SubmitField, { kind: "done" }>;
  /** 이 줄의 상태. 이미 알렸으면(waiting) 그 사실을, 번호까지 받았으면(sent) 링크만 보인다. */
  state: PartState;
  canSend: boolean;
  media: Record<string, MediaView>;
  onSend: SendSubmit;
  onDone: () => void;
  onZoom: (z: Zoomed) => void;
}

/**
 * 칸 아래의 바깥 링크(「번호가 없어요」). 누르면 새 탭에서 열리고, 그 옆에 「신청했습니다」가 조용히 나온다.
 * 판에 안내(link.steps)가 있으면 바로 나가지 않고 안내 창이 먼저 열린다. 신청 사이트와 「신청했습니다」는 그 안에도 있다.
 */
export function OutLink({ link, field, state, canSend, media, onSend, onDone, onZoom }: OutLinkProps) {
  const [opened, setOpened] = useState(false);
  const [guide, setGuide] = useState(false);
  // 신청 사이트를 다녀와 다시 열어도 보던 단계에서 이어진다.
  const [at, setAt] = useState(0);
  const [step, setStep] = useState<"idle" | "sending" | "failed">("idle");
  const tell = () => {
    if (!field || step === "sending") return;
    setStep("sending");
    onSend({ stepKey: field.key, kind: "done", value: "", note: "" }).then(
      () => {
        setStep("idle");
        setGuide(false);
        onDone();
      },
      () => setStep("failed"),
    );
  };
  const applied = field && state === "open" && (
    <button type="button" className="tbtn" disabled={!canSend || step === "sending"} onClick={tell}>
      {field.label ?? "다 했습니다"}
    </button>
  );
  const failed = step === "failed" && (
    <span className="err" role="alert">
      보내지 못했습니다. 잠시 뒤에 다시 해 주세요.
    </span>
  );
  return (
    <>
      <p className="after">
        {link.steps ? (
          <button type="button" className="tbtn" aria-haspopup="dialog" onClick={() => setGuide(true)}>
            {link.label}
          </button>
        ) : (
          <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>
            {link.label}
          </a>
        )}
        {field && state === "waiting" && <span className="due">{field.label ?? "다 했습니다"} · 알려 주셨습니다</span>}
        {!guide && opened && applied}
        {!guide && failed}
      </p>
      {link.steps && (
        <Sheet title={link.label} open={guide} onClose={() => setGuide(false)} wide>
          <StepGuide
            steps={link.steps}
            media={media}
            at={at}
            onStep={setAt}
            url={link.url}
            onOpened={() => setOpened(true)}
            onZoom={onZoom}
            last={
              <>
                {applied}
                {failed}
              </>
            }
          />
        </Sheet>
      )}
    </>
  );
}
