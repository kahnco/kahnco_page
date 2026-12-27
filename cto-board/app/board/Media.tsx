import { useEffect, useState } from "react";
import { fileUrl, type FileResult } from "../data.ts";
import type { Clip } from "../items.ts";
import { More } from "./More.tsx";
import { Stage } from "./Stage.tsx";

/** 세로로 긴가. 받아 보기 전에는 알 수 없어(자료에 가로 · 세로가 없다) 표지나 영상의 머리만 받아 잰다. 못 재면 가로로 본다. */
async function isTall(clip: Clip, own: string): Promise<boolean> {
  const cover = clip.kind === "video" && clip.poster ? await fileUrl(clip.poster) : undefined;
  const url = typeof cover === "object" ? cover.url : own;
  return new Promise((ok) => {
    if (clip.kind === "image" || url !== own) {
      const i = new Image();
      i.onload = () => ok(i.naturalHeight > i.naturalWidth * 1.2);
      i.onerror = () => ok(false);
      i.src = url;
      return;
    }
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => { ok(v.videoHeight > v.videoWidth * 1.2); v.removeAttribute("src"); v.load(); };
    v.onerror = () => ok(false);
    setTimeout(ok, 3_000, false);
    v.src = url;
  });
}

interface MediaProps { clips: Clip[]; name: string; onSeen: () => void; onZoom: (clips: Clip[], at: number, name: string) => void }

/**
 * 볼 그림 · 영상. 하나를 크게 놓고 나머지는 그 아래 작은 그림으로. 모두 세로면(폰 녹화) 나란히 놓는다.
 * 영상이 끝나면 다음 영상이 이어진다. 저장소에 없는 파일은 한 줄로만 알린다.
 */
export function Media({ clips, name, onSeen, onZoom }: MediaProps) {
  const [got, setGot] = useState<Record<string, FileResult>>({});
  const [tall, setTall] = useState<Record<string, boolean>>({});
  const [round, setRound] = useState(0);
  const [at, setAt] = useState({ path: "", play: 0 });
  const paths = clips.map((c) => c.path).join("\n");
  useEffect(() => {
    let live = true;
    for (const c of clips) void fileUrl(c.path).then(async (r) => {
      if (!live) return;
      setGot((g) => ({ ...g, [c.path]: r }));
      const t = typeof r === "object" && (await isTall(c, r.url));
      if (live) setTall((s) => ({ ...s, [c.path]: t }));
    });
    return () => { live = false; };
    // clips 는 새 자료가 올 때마다 새로 만들어진다. 파일이 바뀔 때만 다시 받는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths, round]);

  const missing = clips.filter((c) => got[c.path] === "missing");
  const failed = clips.filter((c) => got[c.path] === "failed");
  const shown = clips.filter((c) => !missing.includes(c) && !failed.includes(c));
  const urlOf = (c: Clip) => { const r = got[c.path]; return typeof r === "object" ? r.url : undefined; };
  const labelOf = (c: Clip) => c.label || (shown.length > 1 ? `${name} ${shown.indexOf(c) + 1}` : name);
  // 첫 것이 가로면 바로 놓고, 세로면 모두 세로인지 알 때까지 기다린다(놓은 것이 뒤늦게 움직이지 않게).
  const firstWide = shown.find((c) => tall[c.path] !== true);
  const waiting = shown.length > 0 && firstWide !== undefined && tall[firstWide.path] === undefined;
  const side = shown.length > 0 && !firstWide;
  const now = Math.max(0, shown.findIndex((c) => c.path === at.path));

  const stage = (c: Clip) => {
    const i = shown.indexOf(c), url = urlOf(c), next = shown.slice(i + 1).find((x) => x.kind === "video");
    if (!url) return <div className="stage" />;
    return <Stage key={c.path} clip={c} url={url} label={labelOf(c)} tall={tall[c.path] === true} play={at.path === c.path ? at.play : 0} more={Boolean(next)}
      onSeen={onSeen} onZoom={() => onZoom(shown, i, name)} onFail={() => setGot((g) => ({ ...g, [c.path]: "failed" }))}
      onEnded={() => next && setAt((a) => ({ path: next.path, play: a.play + 1 }))} />;
  };
  return (
    <div className="media">
      {waiting ? <div className="stage" /> : side ? (
        <div className={shown.length > 3 ? "talls many" : "talls"}>
          {shown.map((c) => <figure key={c.path}>{stage(c)}{c.label && <figcaption className="cap">{c.label}</figcaption>}</figure>)}
        </div>
      ) : shown.length > 0 && (
        <>
          {stage(shown[now])}
          {shown.length === 1 ? shown[0].label && shown[0].label !== name && <p className="cap one">{shown[0].label}</p> : (
            <div className="strip">
              {shown.map((c, i) => (
                <button type="button" key={c.path} aria-pressed={i === now} aria-label={labelOf(c)} onClick={() => { setAt((a) => ({ path: c.path, play: c.kind === "video" ? a.play + 1 : 0 })); onSeen(); }}>
                  <Small clip={c} />
                  {c.label && <span>{c.label}</span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {failed.length > 0 && (
        <p className="quiet">{failed.length}개를 불러오지 못했습니다. <button type="button" className="txt" onClick={() => { setGot({}); setTall({}); setRound(round + 1); }}>다시 받기</button></p>
      )}
      {missing.length > 0 && <More label={`저장소에 없는 파일 ${missing.length}개`}><ul className="plain">{missing.map((c) => <li key={c.path}>{c.path}</li>)}</ul></More>}
    </div>
  );
}

/** 작은 그림 하나. 영상은 표지, 표지가 없으면 첫 장면. */
export function Small({ clip }: { clip: Clip }) {
  const [url, setUrl] = useState<string>();
  const still = clip.kind === "image" ? clip.path : clip.poster;
  const path = still ?? clip.path;
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    void fileUrl(path).then((r) => live && typeof r === "object" && setUrl(r.url));
    return () => { live = false; };
  }, [path]);
  if (!url) return <span className="th" />;
  return still ? <img className="th" src={url} alt="" onError={() => setUrl(undefined)} /> : <video className="th" src={`${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />;
}
