import { FAQ, faqId } from "../faq";
import { Prose } from "./Prose";

/** 「자주 묻는 질문」 — 모든 프로젝트에 같은 글. 소제목으로 묶고, 질문을 누르면 그 자리에서 답이 펼쳐진다. */
export function Faq() {
  return (
    <section className="grp faq" id="faq">
      <h2>자주 묻는 질문</h2>
      {FAQ.map((g) => (
        <div className="faqg" key={g.title}>
          <h3>{g.title}</h3>
          {g.entries.map((e) => (
            <details className="fold" key={e.q} id={faqId(e.q)}>
              <summary>
                <h4>{e.q}</h4>
              </summary>
              <div className="tx">
                <Prose text={e.a} />
              </div>
            </details>
          ))}
        </div>
      ))}
    </section>
  );
}
