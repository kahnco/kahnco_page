import type { ReelCell } from "../data";
import { Clip } from "./Clip";
import { Shot, type Zoomed } from "./Shot";

/** 「끝난 일」 아래의 지난 화면. 맨 위 줄에 오르지 않은 그림만 작게 놓는다. */
export function Past({ cells, onZoom }: { cells: ReelCell[]; onZoom: (z: Zoomed) => void }) {
  if (cells.length === 0) return null;
  return (
    <div className="past" role="group" aria-label="지난 화면">
      {cells.map((c) => (
        <figure className={c.media && c.media.w > c.media.h ? "shot flowfig" : "shot"} key={c.id}>
          {c.media?.type === "video" ? (
            <Clip media={c.media} label={c.label} />
          ) : (
            <Shot media={c.media} label={c.label} onZoom={onZoom} />
          )}
          <figcaption>{c.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
