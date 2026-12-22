import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Board } from "./Board.tsx";

/** 로그인 문(main.ts)이 허락을 확인한 뒤에만 부른다. */
export function mountBoard(root: HTMLElement, onSignOut: () => void) {
  createRoot(root).render(
    <StrictMode>
      <Board onSignOut={onSignOut} />
    </StrictMode>,
  );
}
