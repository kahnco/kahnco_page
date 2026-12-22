import { useState, type ReactNode } from "react";
import { headOf, type Clip, type Entry, type Item } from "../items.ts";
import { Embed } from "./Embed.tsx";
import { FileLink } from "./FileLink.tsx";
import { Media } from "./Media.tsx";

type Zoom = (clips: Clip[], at: number, name: string) => void;

/** 문단들. 길면 앞부분만 보이고 「전문 보기」로 펼친다. */
export function LongText({ paras, limit }: { paras: string[]; limit?: number }) {
  const [every, setEvery] = useState(false);
  const head = headOf(paras, limit);
  return (
    <div>
      {(every || !head ? paras : head).map((t, i) => <p key={i} className={/^제 판정\s*[:：]/.test(t) ? "verdict" : undefined}>{t}</p>)}
      {head && <button type="button" className={every ? "morel on" : "morel"} aria-expanded={every} onClick={() => setEvery(!every)}>{every ? "접기" : "전문 보기"}</button>}
    </div>
  );
}
const lines = (t: string) => t.split(/\n+/).map((s) => s.trim()).filter(Boolean);

function Files({ from, name, onZoom }: { from: Pick<Item, "media" | "embeds" | "links">; name: string; onZoom: Zoom }) {
  return (
    <>
      {from.media.length > 0 && <Media clips={from.media} name={name} onZoom={onZoom} />}
      {from.embeds.map((e) => <Embed key={e.path} path={e.path} label={e.label} />)}
      {from.links.length > 0 && <div>{from.links.map((l) => <FileLink key={l.url} url={l.url} label={l.label} />)}</div>}
    </>
  );
}

/** 항목의 본문 · 그림 · 자료. 줄을 펼친 안과 질문 안에서 함께 쓴다. limit 은 처음에 보이는 글자 수(질문은 선택지가 빨리 보이게 짧게). */
export function Detail({ item, onZoom, limit, children }: { item: Item; onZoom: Zoom; limit?: number; children?: ReactNode }) {
  return (
    <div className="dtl">
      {item.title && item.title !== item.name && <p className="full">{item.title}</p>}
      {(item.line || item.explain.length > 0) && <LongText paras={[item.line, ...item.explain].filter(Boolean)} limit={limit} />}
      {item.howToCheck.length > 0 && <div><h5>확인하는 방법</h5><ol className="steps">{item.howToCheck.map((t, i) => <li key={i}>{t}</li>)}</ol></div>}
      {item.whatToJudge.length > 0 && <div><h5>보실 것</h5><ul className="plain">{item.whatToJudge.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
      <Files from={item} name={item.name} onZoom={onZoom} />
      {item.ctoNote && <div className="said"><h5>CTO 가 남긴 말</h5><LongText paras={lines(item.ctoNote)} /></div>}
      {item.result && <div className="said"><h5>{item.status === "done" ? "결과" : "지금까지"}</h5><LongText paras={lines(item.result)} /></div>}
      {children}
    </div>
  );
}

export function EntryDetail({ entry, tab, onZoom }: { entry: Entry; tab: string; onZoom: Zoom }) {
  return (
    <div className="dtl">
      {entry.summary && <LongText paras={lines(entry.summary)} />}
      {entry.sections.filter((s) => tab === "all" || !s.group || s.group === tab).map((s, i) => (
        <div key={i}>{s.heading && <h5>{s.heading}</h5>}<ul className="plain">{s.lines.map((t, j) => <li key={j}>{t}</li>)}</ul></div>
      ))}
      <Files from={entry} name={entry.title} onZoom={onZoom} />
    </div>
  );
}
