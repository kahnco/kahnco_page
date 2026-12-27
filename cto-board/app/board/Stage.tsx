import { useEffect, useRef, useState } from "react";
import { fileUrl } from "../data.ts";
import type { Clip } from "../items.ts";

interface StageProps {
  clip: Clip; url: string; label: string; tall: boolean;
  /** 0 이 아니면 바로 재생한다(앞의 영상이 끝나 이어질 때, 작은 그림을 눌렀을 때). 값이 바뀌면 다시. */
  play: number;
  /** 뒤에 이어질 것이 있나. 있으면 되풀이 영상도 한 번만 돈다. */
  more: boolean;
  onSeen: () => void; onEnded: () => void; onZoom: () => void; onFail: () => void;
}

/** 크게 놓인 그림이나 영상 하나. 영상은 그 자리에서 재생되고, 그림은 누르면 크게. */
export function Stage({ clip, url, label, tall, play, more, onSeen, onEnded, onZoom, onFail }: StageProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [poster, setPoster] = useState<string>();
  useEffect(() => {
    let live = true;
    if (clip.poster) void fileUrl(clip.poster).then((r) => live && typeof r === "object" && setPoster(r.url));
    return () => { live = false; };
  }, [clip.poster]);
  const start = () => {
    const v = video.current;
    if (!v) return;
    document.querySelectorAll("video").forEach((o) => o !== v && o.pause());
    setPlaying(true);
    v.play().catch(() => { /* 곧바로 다른 것으로 넘어갔다 */ });
    onSeen();
  };
  const begin = useRef(start);
  begin.current = start;
  useEffect(() => { if (play) begin.current(); }, [play]);

  const className = tall ? "stage tall" : "stage";
  if (clip.kind === "image")
    return <button type="button" className={className} aria-label={`${label} 크게 보기`} onClick={() => { onZoom(); onSeen(); }}><img src={url} alt="" onError={onFail} /></button>;
  return (
    <div className={className}>
      <video ref={video} src={clip.poster ? url : `${url}#t=0.1`} poster={poster} preload={clip.poster ? "none" : "metadata"} muted playsInline controls={playing} tabIndex={playing ? 0 : -1}
        loop={clip.loop && !more} aria-label={label} onEnded={onEnded} onError={onFail} />
      {!playing && <button type="button" className="pl" aria-label={`${label} 재생`} onClick={() => { start(); video.current?.focus({ preventScroll: true }); }} />}
    </div>
  );
}
