import type { ReactNode } from "react";

/** 누르면 그 자리에서 펼쳐지는 한 줄. 안의 자료는 펼칠 때 받는다(Embed). */
export function More({ label, onOpen, children }: { label: string; onOpen?: () => void; children: ReactNode }) {
  return (
    <details className="file" onToggle={(e) => { if (e.target === e.currentTarget && e.currentTarget.open) onOpen?.(); }}>
      <summary>{label}</summary>
      {children}
    </details>
  );
}
