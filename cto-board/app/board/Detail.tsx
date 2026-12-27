import { labelOf, lineOf, type Answer, type Item } from "../items.ts";
import { Embed } from "./Embed.tsx";
import { FileLink } from "./FileLink.tsx";
import { More } from "./More.tsx";

const lines = (t: string) => t.split(/\n+/).map((s) => s.trim()).filter(Boolean);

/** 「자세히」 안에 들어갈 것이 있나. 바로 보이는 한 줄과 같은 말은 세지 않는다. */
function partsOf(item: Item, answer?: Answer) {
  const line = lineOf(item), fresh = (t: string) => t !== line && t !== item.name;
  return {
    title: item.title && fresh(item.title) ? item.title : "",
    explain: item.explain.filter(fresh),
    result: lines(item.result).filter(fresh), ctoNote: lines(item.ctoNote).filter(fresh),
    // 선택지에 보이지 않는 답: 적은 글, 지금은 없는 선택지.
    said: [answer?.choice && !item.options.some((o) => o.key === answer.choice) ? labelOf(item, answer.choice) : "", ...lines(answer?.note ?? "")].filter(Boolean),
  };
}
export function hasDetail(item: Item, answer?: Answer): boolean {
  const { title, ...rest } = partsOf(item, answer);
  return Boolean(title) || [...Object.values(rest), item.howToCheck, item.whatToJudge, item.embeds, item.links].some((x) => x.length > 0);
}

const Texts = ({ head, all }: { head: string; all: string[] }) => all.length > 0 && <div><h3>{head}</h3>{all.map((t, i) => <p key={i}>{t}</p>)}</div>;

/** 바로 보이는 한 줄 말고 나머지 전부. 접혀 있고, 내용이 없으면 줄도 없다. */
export function Detail({ item, answer, onSeen }: { item: Item; answer?: Answer; onSeen: () => void }) {
  if (!hasDetail(item, answer)) return null;
  const p = partsOf(item, answer);
  return (
    <More label="자세히" onOpen={onSeen}>
      <div className="dtl">
        {p.title && <p className="full">{p.title}</p>}
        {p.explain.length > 0 && <div>{p.explain.map((t, i) => <p key={i} className={/^제 판정\s*[:：]/.test(t) ? "full" : undefined}>{t}</p>)}</div>}
        {item.howToCheck.length > 0 && <div><h3>확인하는 방법</h3><ol>{item.howToCheck.map((t, i) => <li key={i}>{t}</li>)}</ol></div>}
        {item.whatToJudge.length > 0 && <div><h3>보실 것</h3><ul className="plain">{item.whatToJudge.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
        <Texts head={item.status === "done" ? "결과" : "지금까지"} all={p.result} />
        <Texts head="CTO 가 남긴 말" all={p.ctoNote} />
        <Texts head="적으신 말" all={p.said} />
        <Extras from={item} />
      </div>
    </More>
  );
}

/** 자료(HTML)와 링크. */
export function Extras({ from }: { from: Pick<Item, "embeds" | "links"> }) {
  return (
    <>
      {from.embeds.map((e) => <Embed key={e.path} path={e.path} label={e.label} />)}
      {from.links.length > 0 && <ul>{from.links.map((l) => <li key={l.url}><FileLink url={l.url} label={l.label} /></li>)}</ul>}
    </>
  );
}
