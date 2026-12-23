import { useState } from "react";

/** 눌러서 파일을 열거나 내려받는 글자 하나. 받지 못하면 그 옆에서 알린다. 파일은 누를 때 받는다. */
export function OpenFile({ label, name, run }: { label: string; name: string; run: () => Promise<void> }) {
  const [step, setStep] = useState<"idle" | "loading" | "failed">("idle");
  const open = () => {
    if (step === "loading") return;
    setStep("loading");
    run().then(
      () => setStep("idle"),
      () => setStep("failed"),
    );
  };
  return (
    <>
      <button type="button" className="tbtn" title={name} aria-label={label.includes(name) ? undefined : `${name} ${label}`} aria-busy={step === "loading"} onClick={open}>
        {label}
      </button>
      {step === "failed" && (
        <span className="err" role="alert">
          {" "}
          불러오지 못했습니다. 잠시 뒤에 다시 해 주세요.
        </span>
      )}
    </>
  );
}
