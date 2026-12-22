import { useEffect, useRef, useState } from "react";
import type { ReelCell } from "../data";
import { Clip } from "./Clip";
import { Shot, type Zoomed } from "./Shot";

/** 「이번에 만든 화면」 줄. 그림 하나, 고치기 전 · 후 한 쌍, 짧은 영상. */
export function Reel({ cells, onZoom }: { cells: ReelCell[]; onZoom: (z: Zoomed) => void }) {
  const strip = useRef<HTMLOListElement>(null);
  // 오른쪽에 가려진 화면이 더 있으면 가장자리를 흐리게 해 알려 준다(좁은 화면).
  const [more, setMore] = useState(false);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const cue = () => {
      const over = el.scrollWidth - el.clientWidth;
      setMore(over > 4 && el.scrollLeft < over - 4);
    };
    cue();
    el.addEventListener("scroll", cue, { passive: true });
    // 접힌 칸 안에서 처음 그려지면 폭이 0이다. 펼쳐지거나 창의 폭이 바뀔 때 다시 잰다.
    const size = new ResizeObserver(cue);
    size.observe(el);
    return () => {
      el.removeEventListener("scroll", cue);
      size.disconnect();
    };
  }, [cells.length]);

  return (
    <>
      <div className="reel-h">
        <h3 className="colh" id="reel-h">이번에 만든 화면</h3>
      </div>
      <div className="reel" role="group" aria-labelledby="reel-h" data-more={more ? "" : undefined}>
        <ol className="strip" ref={strip}>
          {cells.map((c) => (
            <li className={c.pair ? "cell wide" : "cell"} key={c.id}>
              {c.pair ? (
                <figure className="pair">
                  <div className="pair-in">
                    <Shot media={c.before} label={`${c.label} 고치기 전`} onZoom={onZoom} />
                    <i aria-hidden="true" />
                    <Shot media={c.media} label={`${c.label} 고친 뒤`} onZoom={onZoom} />
                  </div>
                </figure>
              ) : (
                <figure className="shot">
                  {c.media?.type === "video" ? (
                    <Clip media={c.media} label={c.label} />
                  ) : (
                    <Shot media={c.media} label={c.label} onZoom={onZoom} />
                  )}
                </figure>
              )}
              <h4>
                {c.label}
                {c.pair && <span className="ba">고치기 전 · 후</span>}
              </h4>
              {c.doing && <p className="st">만드는 중</p>}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
