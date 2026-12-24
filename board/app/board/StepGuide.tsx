import { useEffect, useRef, type ReactNode } from "react";
import type { LinkStep } from "../../model";
import type { MediaView } from "../data";
import { mediaUrl } from "../media";
import { ratioOf, Shot, type Zoomed } from "./Shot";

interface StepGuideProps {
  steps: readonly LinkStep[];
  media: Record<string, MediaView>;
  /** 지금 보이는 단계(0부터). */
  at: number;
  onStep: (at: number) => void;
  /** 신청 사이트. 어느 단계에서나 갈 수 있다. */
  url: string;
  onOpened: () => void;
  onZoom: (z: Zoomed) => void;
  /** 마지막 단계에만 보이는 것(「신청했습니다」). */
  last?: ReactNode;
}

/**
 * 화면 캡처로 따라 하는 안내. 한 번에 한 단계: 캡처 한 장과 한 문장. 창(Sheet) 안에 놓는다.
 * 캡처의 크기가 단계마다 달라도 자리의 높이는 같다(가장 긴 그림에 맞춘다). 「다음」이 누를 때마다 움직이지 않게 하려는 것이다.
 */
export function StepGuide({ steps, media, at, onStep, url, onOpened, onZoom, last }: StepGuideProps) {
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement & HTMLAnchorElement>(null);
  const step = steps[at];
  const pic = media[step.media];
  const next = media[steps[at + 1]?.media]?.path;
  const isLast = at === steps.length - 1;
  const pics = steps.flatMap((s) => media[s.media] ?? []);

  useEffect(() => {
    // 누른 단추가 사라졌으면(처음의 「이전」, 마지막의 「다음」) 그 자리의 채운 버튼으로 초점을 옮긴다.
    if (!box.current?.contains(document.activeElement)) main.current?.focus();
  }, [at]);
  useEffect(() => {
    // 다음 캡처를 미리 받아 둔다. 실패하면 그 단계에서 다시 받는다.
    if (next) mediaUrl(next).catch(() => undefined);
  }, [next]);

  const site = (className?: string) => (
    <a className={className} href={url} target="_blank" rel="noopener noreferrer" ref={className ? main : undefined} onClick={onOpened}>
      신청하러 가기
    </a>
  );
  return (
    <div ref={box}>
      {pics.length > 0 && (
        <div className="cap" style={{ "--tall": Math.min(...pics.map(ratioOf)) } as React.CSSProperties}>
          {pic && (
            <div className="cap-in" style={{ "--r": ratioOf(pic) } as React.CSSProperties}>
              <Shot
                key={pic.id}
                media={pic}
                label={`${at + 1}단계`}
                onZoom={(e) => {
                  // 누른 곳이 크게 보기의 가운데에 오게 한다. 키보드로 누르면 자리가 없으므로(detail 0) 위쪽 가운데.
                  const r = e.currentTarget.getBoundingClientRect();
                  const pan = e.detail === 0 ? { x: 0.5, y: 0 } : { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
                  onZoom({ pics: [{ media: pic, label: step.text }], at: 0, pan });
                }}
              />
            </div>
          )}
        </div>
      )}
      <div className="cap-t">
        <p aria-live="polite" aria-atomic="true">
          <span className="sr">
            {steps.length}단계 가운데 {at + 1}단계.{" "}
          </span>
          {step.text}
        </p>
        {steps.map((s, i) => (
          <p key={i} aria-hidden="true">
            {s.text}
          </p>
        ))}
      </div>
      <div className="bar" aria-hidden="true">
        {steps.map((_, i) => (
          <i key={i} className={i <= at ? "on" : undefined} />
        ))}
      </div>
      <div className="cap-a">
        {at > 0 && (
          <button type="button" className="tbtn" onClick={() => onStep(at - 1)}>
            이전
          </button>
        )}
        {isLast ? (
          site("go")
        ) : (
          <button type="button" className="go" ref={main} onClick={() => onStep(at + 1)}>
            다음
          </button>
        )}
      </div>
      <div className="cap-b">{isLast ? last : site()}</div>
    </div>
  );
}
