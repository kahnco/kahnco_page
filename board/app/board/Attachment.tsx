import { useState } from "react";
import type { MediaView } from "../data";
import { fileSize } from "../format";
import { openPdf, saveFile } from "../media";

/** 첨부 하나: 이름 · 크기, 「미리보기」(PDF 만, 새 탭)와 「내려받기」. 파일은 누를 때 받는다. */
export function Attachment({ file, onFile }: { file: MediaView; onFile: () => void }) {
  const [step, setStep] = useState<"idle" | "loading" | "failed">("idle");

  const run = (work: (path: string, name: string) => Promise<void>) => {
    if (step === "loading") return;
    setStep("loading");
    work(file.path, file.name).then(
      () => {
        setStep("idle");
        onFile();
      },
      () => setStep("failed"),
    );
  };

  return (
    <li aria-busy={step === "loading"}>
      <p className="fn">
        {file.name}
        {file.size > 0 && <span className="fz tnum">{fileSize(file.size)}</span>}
      </p>
      <p className="fa">
        {file.type === "pdf" && (
          <button type="button" className="tbtn" aria-label={`${file.name} 미리보기, 새 탭`} onClick={() => run(openPdf)}>
            미리보기
          </button>
        )}
        <button type="button" className="tbtn" aria-label={`${file.name} 내려받기`} onClick={() => run(saveFile)}>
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
