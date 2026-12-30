import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { Review } from "../../model";
import type { MediaView } from "../data";
import { inOrder } from "../review";
import { NumberedShots, withMedia } from "./NumberedShots";
import type { Zoomed } from "./Shot";

interface ReviewPaneProps {
  review: Review;
  media: Record<string, MediaView>;
  /** 이 줄이 열려 있는가. 닫았다 다시 열면 「지금」부터 보인다. */
  open: boolean;
  onZoom: (z: Zoomed) => void;
  /** 답하는 칸(AskForm). */
  children: ReactNode;
}

/**
 * 질문 하나를 버전으로 나눠 본다: 「2차 (지금)」 · 「1차 기록」. 위의 이름은 보는 것만 바꾼다.
 * 「지금」은 감추기만 해서 적던 답이 남고, 기록은 열 때 비로소 그린다(그 전에는 그림을 받지 않는다).
 */
export function ReviewPane({ review, media, open, onZoom, children }: ReviewPaneProps) {
  // 보고 있는 기록의 자리. 지금 것이면 -1.
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (!open) setAt(-1);
  }, [open]);
  const pics = withMedia(inOrder(review.pics, review.marked), media);
  const past = review.past[at];
  return (
    <div className="rv">
      <div className="abc" role="group" aria-label="보실 버전">
        {[`${review.now} (지금)`, ...review.past.map((p) => `${p.name} 기록`)].map((name, i) => (
          <button type="button" key={name} aria-pressed={i - 1 === at} onClick={() => setAt(i - 1)}>
            {name}
          </button>
        ))}
      </div>
      <div hidden={past !== undefined}>
        <h3 className="vh">주신 의견을 이렇게 고쳤습니다</h3>
        <ul className="fx">
          {review.fixes.map((f, i) => (
            <li key={i}>
              <span>{f.text}</span>
              <span className="to">
                {f.pics.map((n, j) => {
                  const spot = pics.findIndex((p) => p.n === n);
                  const word = j === f.pics.length - 1 ? `${n}장` : `${n}`;
                  return (
                    <Fragment key={n}>
                      {j > 0 && ", "}
                      {spot < 0 ? (
                        word
                      ) : (
                        <button type="button" className="tbtn" aria-label={`${n}장 크게 보기`} onClick={() => onZoom({ pics, at: spot })}>
                          {word}
                        </button>
                      )}
                    </Fragment>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
        <h3 className="vh">고친 화면부터 보여 드립니다</h3>
        <NumberedShots pics={pics} onZoom={onZoom} />
        {children}
      </div>
      {past && (
        <div key={at}>
          <h3 className="vh">보내 주신 의견</h3>
          {past.said.map((s, i) => (
            <div className="fb" key={i}>
              <p className="who">{s.from}</p>
              {s.text.split("\n").map((line, j) => (
                <p className="say" key={j}>
                  {line || "\u00a0"}
                </p>
              ))}
            </div>
          ))}
          <h3 className="vh">그때 보신 화면</h3>
          <NumberedShots pics={withMedia(inOrder(past.pics), media)} onZoom={onZoom} />
        </div>
      )}
    </div>
  );
}
