import { useEffect, useRef, useState } from "react";
import type { GuideStep } from "../../model";
import { firstLook } from "../guide";
import { Prose } from "./Prose";

/**
 * 「진행해 주실 절차」 — 고객이 할 일을 순서대로. 제목 줄 오른쪽 끝에 회색 글자 「끝낸 수 / 전체」, 그 아래 진행 막대. 지금 할 단계(아직 안 끝난 첫 단계)만 펼쳐 두고 그다음 단계는 제목만 보인다.
 * 나머지는 「나머지 N단계 보기」를 누르면 제자리(순서대로)에 나타난다. 제목을 누르면 그 자리에서 설명이 펼쳐진다.
 */
export function Guide({ steps }: { steps: readonly GuideStep[] }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const { now, next } = firstLook(steps);
  const finished = steps.filter((s) => s.done).length;
  const rest = steps.map((_, i) => i).filter((i) => i !== now && i !== next);

  useEffect(() => {
    // 버튼은 목록 끝으로 밀려나므로, 새로 나타난 첫 단계로 초점을 옮긴다. 화면은 밀지 않는다.
    if (all) list.current?.children[rest[0]]?.querySelector("summary")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  return (
    <div className="guide" id="guide">
      <h3 className="blkh">
        진행해 주실 절차{" "}
        <span className="cnt tnum">
          {finished} / {steps.length}
        </span>
      </h3>
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${(finished / steps.length) * 100}%` }} />
      </div>
      <ol ref={list}>
        {steps.map((s, i) => (
          <li key={i} hidden={!all && rest.includes(i)}>
            <details className={s.done ? "fold ok" : i === now ? "fold cur" : "fold"} open={i === now}>
              <summary>
                <span className="n tnum">{s.done ? <span role="img" aria-label="끝남">✓</span> : i + 1}</span>
                <h4>{s.title}</h4>
              </summary>
              <div className="tx">
                <Prose text={s.body} />
                {s.list && (
                  <>
                    <h5>{s.list.title}</h5>
                    <ul>
                      {s.list.items.map((t, j) => (
                        <li key={j}>{t}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </details>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <button type="button" className={all ? "morel on tnum" : "morel tnum"} aria-expanded={all} onClick={() => setAll(!all)}>
          나머지 {rest.length}단계 {all ? "접기" : "보기"}
        </button>
      )}
    </div>
  );
}
