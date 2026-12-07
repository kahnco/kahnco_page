import { useRef, useState } from "react";
import type { MediaView } from "../data";
import { clipLength } from "../format";
import { mediaUrl, useMedia } from "../media";
import { ratioOf } from "./Shot";

/**
 * 짧은 영상. 누르기 전에는 멈춘 그림과 길이만 보인다(영상 파일은 받지 않는다).
 * 누르면 그 자리에서 소리 없이 재생하고, 다시 누르면 멈춘다. 새 창은 열지 않는다.
 */
export function Clip({ media, label }: { media: MediaView; label: string }) {
  const poster = useMedia<HTMLSpanElement>(media.poster);
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string>();
  const [step, setStep] = useState<"still" | "loading" | "playing" | "paused" | "failed">("still");

  const toggle = () => {
    if (step === "loading") return;
    if (!src) {
      setStep("loading");
      mediaUrl(media.path).then(
        (u) => {
          setSrc(u);
          setStep("playing");
        },
        () => setStep("failed"),
      );
      return;
    }
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(
        () => setStep("playing"),
        () => setStep("failed"),
      );
    } else {
      el.pause();
      setStep("paused");
    }
  };

  const length = media.seconds !== undefined ? clipLength(media.seconds) : undefined;
  const say =
    step === "playing" ? `${label} 짧은 영상 멈추기` : `${label} 짧은 영상 재생${media.seconds !== undefined ? `, ${media.seconds}초` : ""}`;

  return (
    <button type="button" className="ph clip" aria-label={say} aria-busy={step === "loading"} data-step={step} onClick={toggle}>
      <span className="scr" ref={poster.spot} style={{ aspectRatio: ratioOf(media) }} data-state={poster.state}>
        {poster.state === "ready" && <img src={poster.url} alt="" draggable={false} />}
        {src && (
          <video
            ref={video}
            src={src}
            muted
            loop
            autoPlay
            playsInline
            disablePictureInPicture
            onError={() => setStep("failed")}
          />
        )}
        {step === "failed" && <span className="miss">불러오지 못했습니다</span>}
      </span>
      {step !== "playing" && step !== "failed" && (
        <span className="play" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M9 6.5v11l9-5.5z" fill="#fff" />
          </svg>
        </span>
      )}
      {length && (
        <span className="dur tnum" aria-hidden="true">
          {length}
        </span>
      )}
    </button>
  );
}
