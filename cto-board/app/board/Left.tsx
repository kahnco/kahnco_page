import { isQuestion, projectName, type Item } from "../items.ts";
import { Small } from "./Media.tsx";

/** 남은 것 한 줄: 작은 그림, 프로젝트, 이름(보낸 뒤에는 무엇을 골랐는지). */
export function LeftRow({ item, sub, past, current, onOpen }: { item: Item; sub: string; past: boolean; current: boolean; onOpen: () => void }) {
  const image = item.options.find((o) => o.image)?.image;
  const clip = image ? { kind: "image" as const, path: image, label: "" } : item.media[0];
  return (
    <li>
      <button type="button" className={past ? "item seen" : "item"} aria-current={current || undefined} onClick={onOpen}>
        <span className={clip?.kind === "video" ? "tw v" : "tw"}>{clip ? <Small clip={clip} /> : <span className="th no" aria-hidden="true">{isQuestion(item) ? "?" : ""}</span>}</span>
        <span><b>{projectName(item.project)}</b><small>{sub}</small></span>
      </button>
    </li>
  );
}
