import { useEffect, useRef, useState } from "react";
import { fileUrl } from "../data.ts";
import type { Clip } from "../items.ts";

export interface Zoomed { clips: Clip[]; at: number; name: string }

/** 크게 보기. 이 화면 안에서 연다. 그림을 누르면 원래 크기, Esc 나 「닫기」로 닫는다. 여러 장이면 앞뒤로 넘긴다. */
export function Viewer({ zoomed, onClose }: { zoomed: Zoomed | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (zoomed && !el.open) el.showModal();
    if (!zoomed && el.open) el.close();
  }, [zoomed]);
  return (
    <dialog className="lb big" ref={box} aria-label="크게 보기" onClose={onClose}>
      {zoomed && <Slide zoomed={zoomed} onClose={() => box.current?.close()} />}
    </dialog>
  );
}

function Slide({ zoomed: { clips, at, name }, onClose }: { zoomed: Zoomed; onClose: () => void }) {
  const [i, setI] = useState(at);
  const [real, setReal] = useState(false);
  const [url, setUrl] = useState<string>();
  const clip = clips[i];
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    setReal(false);
    void fileUrl(clip.path).then((r) => live && typeof r === "object" && setUrl(r.url));
    return () => { live = false; };
  }, [clip.path]);
  const go = (n: number) => setI((i + n + clips.length) % clips.length);
  const image = clip.kind === "image";
  const label = clip.label || name;
  return (
    <div className="big-in" onKeyDown={(e) => {
      // 영상에서는 화살표가 앞뒤 감기다.
      if (clips.length < 2 || (e.target as HTMLElement).tagName === "VIDEO") return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    }}>
      <div className="big-top">
        {clips.length > 1 && (
          <>
            <span className="no tnum">{i + 1} / {clips.length}</span>
            <button type="button" className="lb-x" onClick={() => go(-1)}>이전</button>
            <button type="button" className="lb-x" onClick={() => go(1)}>다음</button>
          </>
        )}
        {image && <button type="button" className="lb-x" aria-pressed={real} onClick={() => setReal(!real)}>원래 크기</button>}
        <button type="button" className="lb-x" onClick={onClose}>닫기</button>
      </div>
      <div className={image && real ? "big-body real" : "big-body fit"}>
        {url && (image ? <img src={url} alt={label} onClick={() => setReal(!real)} /> : <video key={url} src={url} controls autoPlay playsInline loop={clip.loop} aria-label={label} />)}
      </div>
      <p className="lb-n">{label}</p>
    </div>
  );
}
