import { useEffect, useRef } from "react";
import { Shot, type Zoomed } from "./Shot";

/**
 * 크게 보기. 이 화면 안에서 연다(새 창 · 새 탭 없음).
 * <dialog> 의 showModal 이 초점을 창 안에 가두고, Esc 로 닫고, 닫으면 눌렀던 그림으로 초점을 돌려준다.
 * 바깥(어두운 곳)을 눌러도 닫힌다.
 */
export function Viewer({ zoomed, onClose }: { zoomed: Zoomed | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (zoomed && !el.open) el.showModal();
    if (!zoomed && el.open) el.close();
  }, [zoomed]);

  return (
    <dialog
      className="lb"
      ref={box}
      aria-label="화면 크게 보기"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      {zoomed && (
        <div className="lb-in">
          <Shot media={zoomed.media} label={zoomed.label} />
          <p className="lb-n">{zoomed.label}</p>
          <button type="button" className="lb-x" onClick={() => box.current?.close()}>
            닫기
          </button>
        </div>
      )}
    </dialog>
  );
}
