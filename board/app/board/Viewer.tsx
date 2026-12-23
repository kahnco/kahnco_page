import { useEffect, useRef, useState, type TouchEvent } from "react";
import { Shot, type Zoomed } from "./Shot";

/**
 * 크게 보기. 이 화면 안에서 연다(새 창 · 새 탭 없음).
 * <dialog> 의 showModal 이 초점을 창 안에 가두고, Esc 로 닫고, 닫으면 눌렀던 그림으로 초점을 돌려준다.
 * 바깥(어두운 곳)을 눌러도 닫힌다.
 * 함께 볼 그림들(set)이 있으면 「이전 · 다음」 단추, 키보드 ← →, 손가락으로 밀기로 넘긴다. 끝에서 넘기면 처음으로 돌아간다.
 */
export function Viewer({ zoomed, onClose }: { zoomed: Zoomed | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    setAt(zoomed?.at ?? 0);
  }, [zoomed]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (zoomed && !el.open) el.showModal();
    if (!zoomed && el.open) el.close();
  }, [zoomed]);

  const set = zoomed?.set && zoomed.set.length > 1 ? zoomed.set : null;
  const n = set ? Math.min(Math.max(at, 0), set.length - 1) : 0;
  const shown = set ? set[n] : zoomed;
  const go = (step: number) => {
    if (set) setAt((i) => (i + step + set.length) % set.length);
  };

  // ← → 로 넘긴다. 창 안의 그림을 눌러 초점이 창 밖(body)으로 빠져도 되게 문서 전체에서 듣는다.
  const count = set?.length ?? 0;
  useEffect(() => {
    if (count < 2) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const step = e.key === "ArrowLeft" ? -1 : 1;
      setAt((i) => (i + step + count) % count);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [count]);
  const onTouchStart = (e: TouchEvent) => {
    touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touchX.current;
    touchX.current = null;
    if (from === null || !set) return;
    const dx = e.changedTouches[0].clientX - from;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  };

  return (
    <dialog
      className="lb"
      ref={box}
      aria-label="화면 크게 보기"
      onClose={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      {zoomed && shown && (
        <div className={set ? "lb-in many" : "lb-in"}>
          <Shot key={shown.media.id} media={shown.media} label={shown.label} plain={zoomed.plain} />
          <p className="lb-n" aria-live="polite">
            {shown.label}
            {set && (
              <span className="lb-c tnum">
                {n + 1} / {set.length}
              </span>
            )}
          </p>
          {set && (
            <>
              <button type="button" className="lb-go prev" aria-label="이전 화면" onClick={() => go(-1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <button type="button" className="lb-go next" aria-label="다음 화면" onClick={() => go(1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
          <button type="button" className="lb-x" onClick={() => box.current?.close()}>
            닫기
          </button>
        </div>
      )}
    </dialog>
  );
}
