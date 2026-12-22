import { faqId } from "../faq";
import { proseBlocks } from "../prose";
import { FaqLink } from "./FaqLink";

/**
 * 여러 줄로 적은 설명. 「- 」로 시작하는 줄은 작은 목록으로, 「자주 묻는 질문」을 가리키는 줄은 그 질문으로 가는 링크로,
 * 나머지는 줄바꿈을 살린 문단으로 그린다. 가리키는 질문이 없으면 링크 대신 적힌 글을 그대로 둔다.
 */
export function Prose({ text }: { text: string }) {
  return (
    <>
      {proseBlocks(text).map((b, i) => {
        if (b.kind === "faq") {
          const id = faqId(b.q);
          return <p key={i}>{id ? <FaqLink id={id} q={b.q} /> : b.line}</p>;
        }
        if (b.kind === "text") return <p key={i}>{b.lines.join("\n")}</p>;
        return (
          <ul key={i}>
            {b.lines.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        );
      })}
    </>
  );
}
