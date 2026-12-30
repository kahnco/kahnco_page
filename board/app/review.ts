import type { Review } from "../model";

// 질문 하나의 버전(지금 것 · 지난 기록)을 문서에서 읽고, 그림을 놓을 차례를 정한다.

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objects = (v: unknown) => list(v).filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const names = (v: unknown) => list(v).filter((x): x is string => typeof x === "string" && x !== "");
const numbers = (v: unknown) => list(v).filter((x): x is number => typeof x === "number");

/** 문서의 review. 없거나 그림이 없으면 undefined(여느 질문처럼 보인다). */
export function toReview(v: unknown): Review | undefined {
  const [r] = objects([v]);
  if (!r || names(r.pics).length === 0) return undefined;
  return {
    now: text(r.now),
    fixes: objects(r.fixes).map((f) => ({ text: text(f.text), pics: numbers(f.pics) })),
    marked: numbers(r.marked),
    pics: names(r.pics),
    past: objects(r.past).map((p) => ({
      name: text(p.name),
      said: objects(p.said).map((s) => ({ from: text(s.from), text: text(s.text) })),
      pics: names(p.pics),
    })),
  };
}

export interface Numbered {
  id: string;
  /** 1부터. 놓인 자리가 바뀌어도 번호는 그대로다. */
  n: number;
  fixed: boolean;
}

/** 놓을 차례: 고친 것 먼저, 그 안에서는 번호 차례. */
export function inOrder(pics: readonly string[], marked: readonly number[] = []): Numbered[] {
  const all = pics.map((id, i) => ({ id, n: i + 1, fixed: marked.includes(i + 1) }));
  return [...all.filter((p) => p.fixed), ...all.filter((p) => !p.fixed)];
}
