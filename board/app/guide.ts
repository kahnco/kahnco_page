import type { FaqEntry, GuideStep } from "../model";

// 프로젝트 문서의 guide · faq 를 화면이 쓰는 모양으로. 없거나 모양이 다른 것은 버린다(예전 문서에는 이 필드가 없다).

const filled = (v: unknown): v is string => typeof v === "string" && v !== "";
const rows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];

export function toGuide(value: unknown): GuideStep[] {
  return rows(value).flatMap((s) => {
    if (!filled(s.title) || !filled(s.body)) return [];
    const list = s.list as { title?: unknown; items?: unknown } | null | undefined;
    const items = Array.isArray(list?.items) ? list.items.filter(filled) : [];
    return [{ title: s.title, body: s.body, ...(filled(list?.title) && items.length > 0 ? { list: { title: list.title, items } } : {}) }];
  });
}

export function toFaq(value: unknown): FaqEntry[] {
  return rows(value).flatMap((f) => (filled(f.q) && filled(f.a) ? [{ q: f.q, a: f.a }] : []));
}
