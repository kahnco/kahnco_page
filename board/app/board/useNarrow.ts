import { useSyncExternalStore } from "react";

/** styles.css 에서 현황판이 한 칸으로 바뀌는 폭과 같아야 한다. */
const NARROW = "(max-width: 800px)";

const subscribe = (changed: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** 휴대폰 모양(한 칸)으로 보이고 있는가. 폭이 바뀌면 따라 바뀐다. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches);
