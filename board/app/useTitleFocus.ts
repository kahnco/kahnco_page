import { useEffect, useRef } from "react";

/** 화면이 바뀌면 제목으로 초점을 옮긴다. 화면 읽기 프로그램이 바뀐 화면을 읽게 된다. */
export function useTitleFocus<T extends HTMLElement>(key: unknown, enabled = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [key, enabled]);
  return ref;
}
