import { useRef, useState } from "react";
import type { SubmitField } from "../../model";
import { saveUpload } from "../sendUpload";
import { ACCEPT, checkUpload, problemText, type UploadView } from "../uploads";
import { OpenFile } from "./OpenFile";
import { SentNote } from "./SentNote";

/** 파일 하나를 올린다. progress 는 0~1. */
export type SendFile = (stepKey: string, file: File, progress: (ratio: number) => void) => Promise<void>;

interface FileSendProps {
  field: Extract<SubmitField, { kind: "file" }>;
  /** 이 칸에 올라온 파일, 새것이 위. */
  files: readonly UploadView[];
  canSend: boolean;
  myEmail: string;
  onSend: SendFile;
  /** 고른 파일이 모두 올라갔다. */
  onDone: () => void;
}

/**
 * 「파일 올리기」 단추 하나. 여러 개를 고르면 하나씩 차례로 올리고, 얼마나 올라갔는지는 단추에 보인다.
 * 형식 · 크기가 맞지 않는 것은 올리지 않고 무엇이 왜 안 됐는지 알린다. 올린 파일의 이름을 누르면 내려받는다.
 */
export function FileSend({ field, files, canSend, myEmail, onSend, onDone }: FileSendProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ at: number; of: number; ratio: number }>();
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
    setProblems([...bad]);
    for (const [i, f] of good.entries()) {
      setBusy({ at: i + 1, of: good.length, ratio: 0 });
      try {
        await onSend(field.key, f, (ratio) => setBusy((b) => (b ? { ...b, ratio } : b)));
      } catch {
        bad.push(problemText(f.name, "failed"));
        setProblems([...bad]);
      }
    }
    setBusy(undefined);
    if (bad.length === 0) onDone();
  };

  return (
    <div className="form" data-key={field.key}>
      {files.map((f) => (
        <SentNote key={f.id} at={f.at} byEmail={f.byEmail} byName={f.byName} myEmail={myEmail}>
          <OpenFile label={f.name} name={f.name} run={() => saveUpload(f.path, f.name)} />
        </SentNote>
      ))}
      <input ref={input} type="file" multiple accept={ACCEPT} hidden disabled={!canSend} onChange={(e) => pick(e.target.files)} />
      <button type="button" className="go tnum" disabled={!canSend || !!busy} onClick={() => input.current?.click()}>
        {busy
          ? `올리는 중 ${busy.of > 1 ? `${busy.at}/${busy.of} · ` : ""}${Math.round(busy.ratio * 100)}%`
          : files.length > 0
            ? "파일 더 올리기"
            : "파일 올리기"}
      </button>
      {problems.length > 0 && (
        <ul className="err" role="alert">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
