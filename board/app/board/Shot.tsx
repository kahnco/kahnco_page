import type { MouseEvent, ReactNode } from "react";
import type { MediaView } from "../data";
import { useMedia } from "../media";

export interface Pic {
  media: MediaView;
  /** 그림의 이름. 읽어 주는 이름과 크게 보기의 설명에 쓴다. */
  label: string;
}

/** 크게 보기에 넘기는 것: 함께 넘겨 볼 그림들과 처음 보일 자리(0부터). */
export interface Zoomed {
  pics: readonly Pic[];
  at: number;
  /** 글자가 많은 넓은 그림: 휴대폰에서 창보다 크게 놓고 밀어서 본다. 값은 처음에 가운데 올 자리(그림의 왼쪽 위가 0, 0). */
  pan?: { x: number; y: number };
}

/** 그림 정보가 없거나 크기를 모르면 휴대폰 화면의 비율로 자리를 잡는다. */
export function ratioOf(media: MediaView): number {
  return media.w > 0 && media.h > 0 ? media.w / media.h : 0.477;
}

/**
 * 화면 그림 한 장. 그림 그대로 놓는다(기기 틀은 시안 그림에 이미 그려져 있다).
 * 파일은 화면 가까이 왔을 때 로그인한 사람의 자격으로 받는다. 받기 전에도 자리는 같은 크기라 화면이 밀리지 않는다.
 * onZoom 이 있으면 누를 수 있다. children 은 그림 위에 얹는 표시(번호)다.
 */
export function Shot({ media, label, onZoom, children }: Pic & { onZoom?: (e: MouseEvent<HTMLButtonElement>) => void; children?: ReactNode }) {
  const { spot, state, url } = useMedia<HTMLSpanElement>(media.path);
  const screen = (
    <span className="scr" ref={spot} style={{ aspectRatio: ratioOf(media) }} data-state={state}>
      {state === "ready" && <img src={url} alt="" draggable={false} />}
      {state === "failed" && <span className="miss">불러오지 못했습니다</span>}
      {children}
    </span>
  );
  if (!onZoom || state === "failed") {
    return (
      <span className="pic" role="img" aria-label={state === "failed" ? `${label} 화면을 불러오지 못했습니다` : `${label} 화면`}>
        {screen}
      </span>
    );
  }
  return (
    <button type="button" className="pic zoom" aria-label={`${label} 화면 크게 보기`} onClick={onZoom}>
      {screen}
    </button>
  );
}
