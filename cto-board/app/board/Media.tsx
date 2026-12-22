import { useEffect, useState } from "react";
import { More } from "../../../board/app/board/More.tsx";
import { fileUrl, type FileResult } from "../data.ts";
import type { Clip } from "../items.ts";

interface MediaProps { clips: Clip[]; name: string; onZoom: (clips: Clip[], at: number, name: string) => void }

/** 작은 미리보기들. 누르면 크게. 저장소에 없는 파일은 모아서 한 줄로만 알린다. */
export function Media({ clips, name, onZoom }: MediaProps) {
  const [got, setGot] = useState<Record<string, FileResult>>({});
  const [round, setRound] = useState(0);
  const paths = clips.map((c) => c.path).join("\n");
  useEffect(() => {
    let live = true;
    for (const p of paths.split("\n")) void fileUrl(p).then((r) => live && setGot((g) => ({ ...g, [p]: r })));
    return () => { live = false; };
  }, [paths, round]);

  const missing = clips.filter((c) => got[c.path] === "missing");
  const failed = clips.filter((c) => got[c.path] === "failed");
  const shown = clips.filter((c) => !missing.includes(c) && !failed.includes(c));
  return (
    <div>
      {shown.length > 0 && (
        <div className="thumbs">
          {shown.map((c, i) => {
            const r = got[c.path], url = typeof r === "object" ? r.url : undefined;
            return (
              <figure key={`${c.path}-${i}`}>
                <button type="button" className="thumb" aria-label={`${c.label || name} ${c.kind === "video" ? "영상" : "그림"} 크게 보기`} onClick={() => onZoom(shown, i, name)}>
                  {c.kind === "image" ? (
                    <img src={url} alt="" onError={() => setGot((g) => ({ ...g, [c.path]: "failed" }))} />
                  ) : (
                    <>
                      <video src={url && `${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} />
                      <span className="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff" /></svg></span>
                    </>
                  )}
                </button>
                {c.label && <figcaption>{c.label}</figcaption>}
              </figure>
            );
          })}
        </div>
      )}
      {failed.length > 0 && (
        <p className="quiet">{failed.length}개를 불러오지 못했습니다. <button type="button" className="tbtn" onClick={() => { setGot({}); setRound(round + 1); }}>다시 받기</button></p>
      )}
      {missing.length > 0 && (
        <More label={`저장소에 없는 파일 ${missing.length}개`}>
          <ul className="plain">{missing.map((c) => <li key={c.path}>{c.path}</li>)}</ul>
        </More>
      )}
    </div>
  );
}
