import type { CSSProperties } from "react";
import type { MediaView } from "../data";
import { useMedia } from "../media";

export interface Zoomed {
  media: MediaView;
  label: string;
  /** 틀 없이 그림 그대로(선택지 그림 — 기기 틀까지 그린 시안). */
  plain?: boolean;
  /** 함께 넘겨 볼 그림들(선택지 하나의 그림 줄). 있으면 크게 보기에서 좌우로 넘긴다. */
  set?: { media: MediaView; label: string }[];
  /** set 안에서 처음 보일 그림의 자리(0부터). */
  at?: number;
}

interface ShotProps {
  media?: MediaView;
  /** 그림의 이름. 읽어 주는 이름과 크게 보기의 설명에 쓴다. */
  label: string;
  /** 누르면 크게 본다. 없으면 누를 수 없는 그림이다(크게 보기 안). */
  onZoom?: (z: Zoomed) => void;
  /** 기기 틀을 씌우지 않고 그림 그대로 놓는다(이미 틀까지 그린 시안). 누르면 크게 본다. */
  plain?: boolean;
}

/** 그림 정보가 없거나 크기를 모르면 휴대폰 화면의 비율로 자리를 잡는다. */
export function ratioOf(media?: MediaView): string {
  return media && media.w > 0 && media.h > 0 ? `${media.w} / ${media.h}` : "200 / 420";
}

/**
 * 화면 그림 한 장. 세로 그림은 기기 틀 안에, 가로 그림(흐름도 · 넓은 화면)은 틀 없이 놓는다.
 * 파일은 화면 가까이 왔을 때 로그인한 사람의 자격으로 받는다. 받기 전에도 자리는 같은 크기라 화면이 밀리지 않는다.
 * 받지 못하면 조용한 빈 자리를 보여 준다.
 */
export function Shot({ media, label, onZoom, plain }: ShotProps) {
  const { spot, state, url } = useMedia<HTMLSpanElement>(media?.path);
  const wide = Boolean(media && media.w > media.h);
  const cls = plain ? "pic" : wide ? "flow" : "ph";
  // 틀 없는 그림은 크게 보기에서 화면 높이에 맞춰 폭을 정한다(가로 ÷ 세로).
  const look = plain ? ({ "--r": media && media.w > 0 && media.h > 0 ? media.w / media.h : 0.48 } as CSSProperties) : undefined;
  const screen = (
    <span className="scr" ref={spot} style={{ aspectRatio: ratioOf(media) }} data-state={state}>
      {state === "ready" && <img src={url} alt="" draggable={false} />}
      {state === "failed" && <span className="miss">불러오지 못했습니다</span>}
    </span>
  );
  if (!onZoom || !media || state === "failed") {
    return (
      <span className={cls} style={look} role="img" aria-label={state === "failed" ? `${label} 화면을 불러오지 못했습니다` : `${label} 화면`}>
        {screen}
      </span>
    );
  }
  return (
    <button type="button" className={`${cls} zoom`} style={look} aria-label={`${label} 화면 크게 보기`} onClick={() => onZoom({ media, label, plain })}>
      {screen}
    </button>
  );
}
