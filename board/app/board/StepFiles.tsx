import { useRef, useState } from "react";
import { ACCEPT, checkUpload, KINDS_TEXT, problemText, type UploadView } from "../uploads";
import { UploadedFile } from "./UploadedFile";

/** 파일 하나를 올린다. progress 는 0~1. */
export type SendFile = (stepKey: string, file: File, progress: (ratio: number) => void) => Promise<void>;

interface StepFilesProps {
  stepKey: string;
  /** 칸 이름(판 파일의 label). 없으면 「파일」. */
  label?: string;
  /** 이 칸에 올라온 파일, 새것이 위. */
  files: readonly UploadView[];
  /** send: 고객이 올린다. preview: 관리자 미리보기(버튼이 보이지만 누를 수 없다). list: 끝난 단계(목록만). */
  mode: "send" | "preview" | "list";
  onSend: SendFile;
}

type Busy = { name: string; at: number; of: number; ratio: number };

/**
 * 파일 받는 단계 아래의 「보내 주신 파일」 목록과 「파일 올리기」.
 * 여러 개를 고르면 하나씩 차례로 올린다. 형식 · 크기가 맞지 않는 것은 올리지 않고 무엇이 왜 안 됐는지 알린다.
 */
export function StepFiles({ stepKey, label, files, mode, onSend }: StepFilesProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Busy>();
  const [done, setDone] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);

  const pick = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (picked.length === 0 || busy) return;
    const bad: string[] = [];
    const good = picked.filter((f) => {
      const p = checkUpload(f);
      if (p) bad.push(problemText(f.name, p));
      return !p;
    });
    setDone(0);
    setProblems(bad);
    let sent = 0;
    for (const [i, f] of good.entries()) {
      setBusy({ name: f.name, at: i + 1, of: good.length, ratio: 0 });
      try {
        await onSend(stepKey, f, (ratio) => setBusy((b) => (b ? { ...b, ratio } : b)));
        sent += 1;
      } catch {
        bad.push(problemText(f.name, "failed"));
        setProblems([...bad]);
      }
    }
    setBusy(undefined);
    setDone(sent);
  };

  if (mode === "list" && files.length === 0) return null;
  const preview = mode === "preview";
  const pct = busy ? Math.round(busy.ratio * 100) : 0;
  return (
    <div className="upl" data-key={stepKey}>
      {label && <p className="sbl">{label}</p>}
      {files.length > 0 && (
        <>
          <h5>보내 주신 파일 <span className="cnt tnum">{files.length}개</span></h5>
          <ul className="files">
            {files.map((f) => (
              <UploadedFile key={f.id} file={f} />
            ))}
          </ul>
        </>
      )}
      {mode !== "list" && (
        <div className="upa">
          {!preview && <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => pick(e.target.files)} />}
          <button type="button" className="btn2 upb" disabled={preview || !!busy} onClick={() => input.current?.click()}>
            {busy ? "올리는 중입니다" : files.length > 0 ? "파일 더 올리기" : "파일 올리기"}
          </button>
          <p className="uph">{KINDS_TEXT} 파일을 하나에 50MB 까지 올리실 수 있습니다. 올린 파일은 지우거나 바꿀 수 없으니, 고칠 것이 있으면 새로 올려 주세요.</p>
          <p className="ups tnum" role="status">
            {busy
              ? `${busy.of > 1 ? `${busy.of}개 가운데 ${busy.at}번째, ` : ""}${busy.name} 올리는 중입니다 ${pct}%`
              : done > 0
                ? `${done > 1 ? `${done}개 파일을 ` : ""}올렸습니다. 보내 주셔서 감사합니다.`
                : ""}
          </p>
          {busy && (
            <div className="bar upbar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </div>
          )}
          {problems.length > 0 && (
            <ul className="err upe" role="alert">
              {problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
