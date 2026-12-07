import type { MediaView } from "../data";
import { useMedia } from "../media";

export interface Zoomed {
  media: MediaView;
  label: string;
}

interface ShotProps {
  media?: MediaView;
  /** 그림의 이름. 읽어 주는 이름과 크게 보기의 설명에 쓴다. */
  label: string;
  /** 누르면 크게 본다. 없으면 누를 수 없는 그림이다(크게 보기 안, 선택지 옆 그림). */
  onZoom?: (z: Zoomed) => void;
  /** 틀 없이 그림만(선택지 옆의 작은 그림). */
  bare?: boolean;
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
export function Shot({ media, label, onZoom, bare }: ShotProps) {
  const { spot, state, url } = useMedia<HTMLSpanElement>(media?.path);
  const wide = Boolean(media && media.w > media.h);
  const cls = bare ? "op" : wide ? "flow" : "ph";
  const screen = (
    <span className="scr" ref={spot} style={{ aspectRatio: ratioOf(media) }} data-state={state}>
      {state === "ready" && <img src={url} alt="" draggable={false} />}
      {state === "failed" && !bare && <span className="miss">불러오지 못했습니다</span>}
    </span>
  );
  if (bare) {
    return (
      <span className={cls} aria-hidden="true">
        {screen}
      </span>
    );
  }
  if (!onZoom || !media || state === "failed") {
    return (
      <span className={cls} role="img" aria-label={state === "failed" ? `${label} 화면을 불러오지 못했습니다` : `${label} 화면`}>
        {screen}
      </span>
    );
  }
  return (
    <button type="button" className={`${cls} zoom`} aria-label={`${label} 화면 크게 보기`} onClick={() => onZoom({ media, label })}>
      {screen}
    </button>
  );
}
