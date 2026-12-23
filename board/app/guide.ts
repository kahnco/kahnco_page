import { UPLOAD_KEY, type GuideStep } from "../model";

// 프로젝트 문서의 guide 를 화면이 쓰는 모양으로. 없거나 모양이 다른 것은 버린다(예전 문서에는 이 필드가 없다).

export const filled = (v: unknown): v is string => typeof v === "string" && v !== "";
export const rows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];

export function toGuide(value: unknown): GuideStep[] {
  return rows(value).flatMap((s) => {
    if (!filled(s.title) || !filled(s.body)) return [];
    const list = s.list as { title?: unknown; items?: unknown } | null | undefined;
    const items = Array.isArray(list?.items) ? list.items.filter(filled) : [];
    return [{ title: s.title, body: s.body, ...(s.done === true ? { done: true as const } : {}), ...(typeof s.upload === "string" && UPLOAD_KEY.test(s.upload) ? { upload: s.upload } : {}), ...(filled(list?.title) && items.length > 0 ? { list: { title: list.title, items } } : {}) }];
  });
}

/** 절차를 나눈다: 남은 단계(처음부터 모두 펼침)와 끝난 단계(한 줄로 접음), 각각 원래 순서. now 는 남은 첫 단계(「지금」), 없으면 -1. */
export function splitSteps(steps: readonly GuideStep[]): { now: number; left: number[]; done: number[] } {
  const left = steps.flatMap((s, i) => (s.done ? [] : [i]));
  return { now: left[0] ?? -1, left, done: steps.flatMap((s, i) => (s.done ? [i] : [])) };
}
