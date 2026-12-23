import { useState } from "react";
import { fileSize, monthDay } from "../format";
import { saveUpload } from "../sendUpload";
import type { UploadView } from "../uploads";

/** 보내 주신 파일 하나: 이름 · 크기, 누가 언제 보냈는지, 「내려받기」. 화면 안에서 열지 않고 내려받기만 한다. */
export function UploadedFile({ file }: { file: UploadView }) {
  const [step, setStep] = useState<"idle" | "loading" | "failed">("idle");
  const save = () => {
    if (step === "loading") return;
    setStep("loading");
    saveUpload(file.path, file.name).then(
      () => setStep("idle"),
      () => setStep("failed"),
    );
  };
  const who = [file.byName, file.at > 0 && monthDay(new Date(file.at))].filter(Boolean).join(" · ");
  return (
    <li aria-busy={step === "loading"}>
      <p className="fn">
        {file.name}
        <span className="fz tnum">{fileSize(file.size)}</span>
      </p>
      {who && <p className="fw tnum">{who}</p>}
      <p className="fa">
        <button type="button" className="tbtn" aria-label={`${file.name} 내려받기`} onClick={save}>
          내려받기
        </button>
        <span className="fs" role="status">
          {step === "loading" && "받는 중입니다"}
          {step === "failed" && "불러오지 못했습니다. 잠시 뒤에 다시 해 주세요."}
        </span>
      </p>
    </li>
  );
}
