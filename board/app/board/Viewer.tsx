import { useEffect, useRef, useState, type TouchEvent } from "react";
import { Movie } from "./Movie";
import { ratioOf, Shot, type Zoomed } from "./Shot";

/**
 * 크게 보기. 이 화면 안에서 연다(새 창 · 새 탭 없음).
 * <dialog> 의 showModal 이 초점을 창 안에 가두고, Esc 로 닫고, 닫으면 눌렀던 그림으로 초점을 돌려준다.
 * 바깥(어두운 곳)을 눌러도 닫힌다.
 * 그림이 여럿이면 「이전 · 다음」, 키보드 ← →, 손가락으로 밀기로 넘긴다. 끝에서 넘기면 처음으로 돌아간다.
 */
export function Viewer({ zoomed, onClose }: { zoomed: Zoomed | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const touchX = useRef<number | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const pan = zoomed?.pan;

  useEffect(() => {
    setAt(zoomed?.at ?? 0);
    const el = box.current;
    if (!el) return;
    if (zoomed && !el.open) el.showModal();
    if (!zoomed && el.open) el.close();
  }, [zoomed]);

  // 누른 곳이 가운데 오게 민다. 그림의 자리는 받기 전에도 같은 크기라 바로 밀 수 있다.
  useEffect(() => {
    const el = room.current;
    if (!el || !pan) return;
    el.scrollTo(pan.x * el.scrollWidth - el.clientWidth / 2, pan.y * el.scrollHeight - el.clientHeight / 2);
  }, [pan]);

  const count = zoomed?.pics.length ?? 0;
  const go = (step: number) => setAt((i) => (i + step + count) % count);
  const shown = zoomed?.pics[Math.min(at, count - 1)];

  // ← → 로 넘긴다. 창 안의 그림을 눌러 초점이 창 밖(body)으로 빠져도 되게 문서 전체에서 듣는다.
  useEffect(() => {
    if (count < 2) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      setAt((i) => (i + (e.key === "ArrowLeft" ? -1 : 1) + count) % count);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [count]);

  const onTouchEnd = (e: TouchEvent) => {
    const from = touchX.current;
    touchX.current = null;
    if (from === null || count < 2) return;
    const dx = e.changedTouches[0].clientX - from;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  };

  return (
    <dialog
      className="big"
      ref={box}
      aria-label="화면 크게 보기"
      onClose={onClose}
      onTouchStart={(e) => {
        touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null;
      }}
      onTouchEnd={onTouchEnd}
      onClick={(e) => e.target === box.current && box.current?.close()}
    >
      {shown && (
        <div className="big-in" style={{ "--r": ratioOf(shown.media) } as React.CSSProperties}>
          {pan ? (
            <div className="pan" ref={room} tabIndex={0} role="group" aria-label="크게 본 그림" style={{ "--w": `${shown.media.w}px` } as React.CSSProperties}>
              <Shot {...shown} />
            </div>
          ) : shown.media.type === "video" ? (
            <Movie key={shown.media.id} {...shown} />
          ) : (
            <Shot key={shown.media.id} {...shown} />
          )}
          <p className="big-n" aria-live="polite">
            {shown.label}
          </p>
          <div className="big-a">
            {count > 1 && (
              <button type="button" className="tbtn" onClick={() => go(-1)}>
                이전
              </button>
            )}
            <button type="button" className="go" onClick={() => box.current?.close()}>
              닫기
            </button>
            {count > 1 && (
              <button type="button" className="tbtn" onClick={() => go(1)}>
                다음
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
