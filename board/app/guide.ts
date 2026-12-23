import { TEXT_FORMATS, UPLOAD_KEY, type GuideStep, type SubmitField, type TextFormat } from "../model";

// 프로젝트 문서의 guide 를 화면이 쓰는 모양으로. 없거나 모양이 다른 것은 버린다(예전 문서에는 이 필드가 없다).

export const filled = (v: unknown): v is string => typeof v === "string" && v !== "";
export const rows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];

export function toGuide(value: unknown): GuideStep[] {
  return rows(value).flatMap((s) => {
    if (!filled(s.title) || !filled(s.body)) return [];
    const list = s.list as { title?: unknown; items?: unknown } | null | undefined;
    const items = Array.isArray(list?.items) ? list.items.filter(filled) : [];
    const submit = toSubmit(s);
    return [{ title: s.title, body: s.body, ...(s.done === true ? { done: true as const } : {}), ...(submit.length > 0 ? { submit } : {}), ...(filled(list?.title) && items.length > 0 ? { list: { title: list.title, items } } : {}) }];
  });
}

/** 단계의 제출 칸. 옛 판의 upload: "이름" 은 파일 칸 하나로 읽는다. 모양이 다른 칸은 버린다. */
export function toSubmit(step: Record<string, unknown>): SubmitField[] {
  const out: SubmitField[] = [];
  if (typeof step.upload === "string" && UPLOAD_KEY.test(step.upload)) out.push({ kind: "file", key: step.upload });
  for (const f of rows(step.submit)) {
    if (typeof f.key !== "string" || !UPLOAD_KEY.test(f.key) || out.some((o) => o.key === f.key)) continue;
    const label = filled(f.label) ? { label: f.label } : {};
    if (f.kind === "file") out.push({ kind: "file", key: f.key, ...label });
    else if (f.kind === "text" && filled(f.label)) {
      const format = (TEXT_FORMATS as readonly unknown[]).includes(f.format) ? { format: f.format as TextFormat } : {};
      out.push({ kind: "text", key: f.key, label: f.label, ...(filled(f.example) ? { example: f.example } : {}), ...format });
    } else if (f.kind === "done") out.push({ kind: "done", key: f.key, ...label, ...(filled(f.hint) ? { hint: f.hint } : {}) });
  }
  return out;
}

/** 단계의 파일 칸 이름들. */
export const fileKeys = (step: GuideStep): string[] => (step.submit ?? []).flatMap((f) => (f.kind === "file" ? [f.key] : []));
/** 단계의 글 · 다 했습니다 칸 이름들. */
export const sendKeys = (step: GuideStep): string[] => (step.submit ?? []).flatMap((f) => (f.kind === "file" ? [] : [f.key]));

/** 절차를 나눈다: 남은 단계(처음부터 모두 펼침)와 끝난 단계(한 줄로 접음), 각각 원래 순서. now 는 남은 첫 단계(「지금」), 없으면 -1. */
export function splitSteps(steps: readonly GuideStep[]): { now: number; left: number[]; done: number[] } {
  const left = steps.flatMap((s, i) => (s.done ? [] : [i]));
  return { now: left[0] ?? -1, left, done: steps.flatMap((s, i) => (s.done ? [i] : [])) };
}
