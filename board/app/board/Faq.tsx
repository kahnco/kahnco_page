import { FAQ, faqId } from "../faq";
import { More } from "./More";
import { Prose } from "./Prose";

const COUNT = FAQ.reduce((n, g) => n + g.entries.length, 0);

/**
 * 「자주 묻는 질문」 카드 — 모든 프로젝트에 같은 글. 처음에는 「자주 묻는 질문 16개 보기」 한 줄이고,
 * 누르면 그 카드 안에서 소제목으로 묶은 질문 목록이 펼쳐진다. 질문을 누르면 그 자리에서 답이 펼쳐진다.
 */
export function Faq() {
  return (
    <section className="card faq" id="faq" aria-label="자주 묻는 질문">
      <More id="faq-all" label={`자주 묻는 질문 ${COUNT}개`}>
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
      </More>
    </section>
  );
}
