import type { ReactNode } from "react";
import type { ItemView } from "../data";

interface RowsProps {
  title: string;
  items: ItemView[];
  todo?: boolean;
  /** 목록 아래에 덧붙는 것(끝난 일의 지난 화면). */
  children?: ReactNode;
}

/** 「만드는 중」「끝난 일」「남은 일」 — 한 줄에 하나. 항목이 없으면 그리지 않는다. */
export function Rows({ title, items, todo, children }: RowsProps) {
  if (items.length === 0) return null;
  return (
    <section className={todo ? "grp rows todo" : "grp rows"}>
      <h2>{title}</h2>
      <ol>
        {items.map((it) => (
          <li className="it" key={it.id}>
            <span className="when tnum">{it.when}</span>
            <h3>{it.title}</h3>
          </li>
        ))}
      </ol>
      {children}
    </section>
  );
}
