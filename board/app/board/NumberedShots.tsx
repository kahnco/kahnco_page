import type { CSSProperties } from "react";
import type { MediaView } from "../data";
import type { Numbered } from "../review";
import { Shot, type Pic, type Zoomed } from "./Shot";

export type NumberedPic = Numbered & Pic;

/** 번호가 든 이름을 붙인다. 정보가 없는 그림은 뺀다. */
export const withMedia = (pics: readonly Numbered[], media: Record<string, MediaView>): NumberedPic[] =>
  pics.flatMap((p) => (media[p.id] ? [{ ...p, media: media[p.id], label: `${p.n}번 ${media[p.id].caption}`.trim() }] : []));

/** 번호를 얹은 그림들. 크게 보기는 화면에 놓인 차례대로 넘긴다. */
export function NumberedShots({ pics, onZoom }: { pics: readonly NumberedPic[]; onZoom: (z: Zoomed) => void }) {
  return (
    <div className="shots" style={{ "--c": Math.min(5, Math.max(3, pics.length)) } as CSSProperties}>
      {pics.map((p, i) => (
        <Shot key={p.id} media={p.media} label={p.fixed ? `${p.label} (고친 화면)` : p.label} onZoom={() => onZoom({ pics, at: i })}>
          <span className={p.fixed ? "nb fixed" : "nb"} aria-hidden="true">
            {p.n}
          </span>
        </Shot>
      ))}
    </div>
  );
}
