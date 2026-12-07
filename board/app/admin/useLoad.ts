import { useCallback, useEffect, useState } from "react";

export type Load<T> = { step: "loading" } | { step: "failed" } | { step: "ready"; data: T };

/** 화면이 뜰 때 한 번 읽고, reload 를 부르면 다시 읽는다. 다시 읽는 동안에는 앞의 내용을 그대로 둔다. */
export function useLoad<T>(read: () => Promise<T>, key: string): { state: Load<T>; reload: () => void } {
  const [state, setState] = useState<Load<T>>({ step: "loading" });
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let alive = true;
    read().then(
      (data) => alive && setState({ step: "ready", data }),
      () => alive && setState({ step: "failed" }),
    );
    return () => {
      alive = false;
    };
    // read 는 화면마다 key 로 정해진다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, turn]);

  useEffect(() => {
    setState({ step: "loading" });
  }, [key]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { state, reload };
}
