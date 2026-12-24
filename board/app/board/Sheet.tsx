import { useEffect, useRef, type ReactNode } from "react";

interface SheetProps {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** 넓은 창. 안에 채운 버튼이 따로 있으므로 「닫기」는 제목 옆의 글자가 된다. */
  wide?: boolean;
}

/** 화면 위에 여는 창. 초점을 가두고 Esc 로 닫는 것은 <dialog> 가 한다. 바깥을 눌러도 닫힌다. */
export function Sheet({ title, open, onClose, children, wide }: SheetProps) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog className={wide ? "sheet wide" : "sheet"} ref={box} aria-label={title} onClose={onClose} onClick={(e) => e.target === box.current && box.current?.close()}>
      {open && (
        <div className="sheet-in">
          <h2>{title}</h2>
          {children}
          <button type="button" className={wide ? "tbtn" : "go"} onClick={() => box.current?.close()}>
            닫기
          </button>
        </div>
      )}
    </dialog>
  );
}
