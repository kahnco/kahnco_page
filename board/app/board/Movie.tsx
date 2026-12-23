import { useEffect, useState } from "react";
import { mediaUrl } from "../media";
import { ratioOf, type Pic } from "./Shot";

/** 크게 보기 안의 짧은 영상. 열 때 받아 소리 없이 재생하고, 멈추기는 브라우저의 조작 줄로 한다. */
export function Movie({ media, label }: Pic) {
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    mediaUrl(media.path).then(
      (u) => alive && setSrc(u),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [media.path]);
  return (
    <span className="pic">
      <span className="scr" style={{ aspectRatio: ratioOf(media) }}>
        {failed ? (
          <span className="miss">불러오지 못했습니다</span>
        ) : (
          src && <video src={src} aria-label={`${label} 영상`} controls muted autoPlay loop playsInline onError={() => setFailed(true)} />
        )}
      </span>
    </span>
  );
}
