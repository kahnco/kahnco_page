import { useState } from "react";
import type { MediaView, OptionView } from "../data";
import { Shot, type Zoomed } from "./Shot";

/** 「A 성장 이야기형」 → 「A안」. 그런 모양이 아니면 이름 그대로. */
export const tabName = (label: string): string => (/^[A-Z] \S/.test(label) ? `${label[0]}안` : label);
/** 설명 앞에 붙는 이름. 「A안」으로 줄인 만큼만. */
const restName = (label: string): string => (/^[A-Z] \S/.test(label) ? `${label.slice(2)}. ` : "");

interface DesignPickProps {
  options: readonly OptionView[];
  media: Record<string, MediaView>;
  /** 고른 선택지의 이름. 아직이면 빈 글자. */
  choice: string;
  disabled: boolean;
  onPick: (label: string) => void;
  onZoom: (z: Zoomed) => void;
}

/**
 * 그림이 있는 선택지. 위의 이름(A안 · B안 · C안)은 보는 것만 바꾸고, 고르는 것은 그림 아래의 네모 칸 하나다.
 * 보기만 했는데 골라지거나, 고른 것이 보는 동안 바뀌는 일이 없다.
 */
export function DesignPick({ options, media, choice, disabled, onPick, onZoom }: DesignPickProps) {
  const [at, setAt] = useState(0);
  const o = options[at];
  const name = tabName(o.label);
  const pics = o.mediaIds.flatMap((id, i) => (media[id]?.type === "image" ? [{ media: media[id], label: `${name} ${media[id].caption || `${i + 1}번째`}` }] : []));
  return (
    <>
      <div className="abc" role="group" aria-label="보실 디자인">
        {options.map((x, i) => (
          <button type="button" key={x.label} aria-pressed={i === at} onClick={() => setAt(i)}>
            {tabName(x.label)}
          </button>
        ))}
      </div>
      <p className="abd">
        {restName(o.label)}
        {o.desc}
      </p>
      <div className="shots" key={o.label} style={{ "--c": Math.min(5, Math.max(3, pics.length)) } as React.CSSProperties}>
        {pics.map((p, i) => (
          <Shot key={p.media.id} {...p} onZoom={() => onZoom({ pics, at: i })} />
        ))}
      </div>
      <label className="this">
        <input type="checkbox" checked={choice === o.label} disabled={disabled} onChange={(e) => onPick(e.target.checked ? o.label : "")} />
        <span>{name} 고르기</span>
      </label>
    </>
  );
}
