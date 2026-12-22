import type { FaqEntry } from "../../model";

/** 「자주 묻는 질문」 — 질문은 한 줄씩 접혀 있고, 누르면 그 자리에서 답이 펼쳐진다. 없으면 그리지 않는다. */
export function Faq({ entries }: { entries: readonly FaqEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="grp faq" id="faq">
      <h2>자주 묻는 질문</h2>
      {entries.map((e, i) => (
        <details key={i}>
          <summary>
            <h3>{e.q}</h3>
          </summary>
          <p>{e.a}</p>
        </details>
      ))}
    </section>
  );
}
