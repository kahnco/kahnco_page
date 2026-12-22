import type { GuideStep } from "../model";

// 프로젝트 문서의 guide 를 화면이 쓰는 모양으로. 없거나 모양이 다른 것은 버린다(예전 문서에는 이 필드가 없다).

export const filled = (v: unknown): v is string => typeof v === "string" && v !== "";
export const rows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];

export function toGuide(value: unknown): GuideStep[] {
  return rows(value).flatMap((s) => {
    if (!filled(s.title) || !filled(s.body)) return [];
    const list = s.list as { title?: unknown; items?: unknown } | null | undefined;
    const items = Array.isArray(list?.items) ? list.items.filter(filled) : [];
    return [{ title: s.title, body: s.body, ...(s.done === true ? { done: true as const } : {}), ...(filled(list?.title) && items.length > 0 ? { list: { title: list.title, items } } : {}) }];
  });
}

/** 처음에 보일 두 단계: 아직 안 끝난 첫 단계(펼쳐 둔다)와 그다음 안 끝난 단계(제목만). 없으면 -1. */
export function firstLook(steps: readonly GuideStep[]): { now: number; next: number } {
  const now = steps.findIndex((s) => !s.done);
  return { now, next: steps.findIndex((s, i) => i > now && !s.done) };
}
