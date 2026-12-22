import type { ReactNode } from "react";
import type { ItemView } from "../data";
import { Line, type LineProps } from "./Line";

interface RowsProps extends Pick<LineProps, "media" | "onZoom" | "onFile"> {
  title: string;
  kind: "doing" | "todo" | "done";
  items: ItemView[];
  /** 목록 아래에 덧붙는 것(끝난 일의 지난 화면). */
  children?: ReactNode;
}

/** 「칸코테크 작업 현황」 안의 「만드는 중」「남은 일」「끝난 일」 — 한 줄에 하나. 항목이 없으면 그리지 않는다. */
export function Rows({ title, kind, items, children, ...open }: RowsProps) {
  if (items.length === 0) return null;
  return (
    <div className={`rows ${kind}`}>
      <h3 className="colh">{title}</h3>
      <ol>
        {items.map((it) => (
          <li className="it" key={it.id}>
            <Line item={it} when={it.when} {...open} />
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
