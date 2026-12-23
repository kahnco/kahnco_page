import { FAQ } from "../faq";
import { Prose } from "./Prose";

/** 「자주 묻는 질문」 — 모든 프로젝트에 같은 글. 질문을 누르면 그 자리에서 답이 펼쳐진다. */
export function Faq() {
  return (
    <ul className="faq">
      {FAQ.map((e) => (
        <li key={e.q}>
          <details>
            <summary>{e.q}</summary>
            <div className="faq-a">
              <Prose text={e.a} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
