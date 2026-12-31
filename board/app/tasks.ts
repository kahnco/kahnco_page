import { TASK_LIMITS, UPLOAD_KEY, type GuideStep, type LinkStep, type TaskRow } from "../model";
import type { AnswerView } from "./answers";
import type { ItemView } from "./data";
import { monthDayWeek } from "./format";
import { filled, rows } from "./guide";
import type { SubmissionView } from "./submissions";
import type { UploadView } from "./uploads";

// 「보내 주실 것」 목록의 계산. 판의 tasks 가 질문 · 절차를 줄로 묶고, 받은 답 · 파일 · 글로 줄마다 상태를 정한다.

/** 한 줄 안의 한 칸: 질문 하나 또는 절차 단계 하나. */
export type Part = { kind: "ask"; key: string; ask: ItemView } | { kind: "step"; key: string; step: GuideStep };

export interface Row extends Pick<TaskRow, "title" | "due" | "after" | "body" | "link"> {
  id: string;
  parts: Part[];
}

/** 지금까지 받은 것. 답은 질문마다 지금의 답, 나머지는 칸마다 새것이 위. */
export interface Got {
  answers: Record<string, AnswerView>;
  uploads: Record<string, UploadView[]>;
  submissions: Record<string, SubmissionView[]>;
}

/** 안내의 단계들. 하나라도 모양이 다르면 순서가 끊긴 안내가 되므로 통째로 버린다(그러면 링크로 바로 간다). */
function toSteps(value: unknown): LinkStep[] {
  if (!Array.isArray(value) || value.length > TASK_LIMITS.steps) return [];
  const steps = rows(value).flatMap((s) => (filled(s.text) && filled(s.media) ? [{ text: s.text, media: s.media }] : []));
  return steps.length === value.length ? steps : [];
}

/** 프로젝트 문서의 tasks 를 화면이 쓰는 모양으로. 없거나 모양이 다른 것은 버린다(예전 판에는 이 필드가 없다). */
export function toTasks(value: unknown): TaskRow[] {
  return rows(value)
    .slice(0, TASK_LIMITS.rows)
    .flatMap((t): TaskRow[] => {
      const parts = Array.isArray(t.parts) ? t.parts.filter(filled) : [];
      if (!filled(t.title) || parts.length === 0) return [];
      const after = t.after as Record<string, unknown> | null | undefined;
      const link = t.link as Record<string, unknown> | null | undefined;
      const steps = toSteps(link?.steps);
      return [
        {
          title: t.title,
          parts,
          ...(filled(t.due) ? { due: t.due } : {}),
          ...(filled(t.body) ? { body: t.body } : {}),
          ...(filled(after?.part) && filled(after?.label) ? { after: { part: after.part, label: after.label } } : {}),
          ...(filled(link?.label) && filled(link?.url) && link.url.startsWith("https://")
            ? {
                link: {
                  label: link.label,
                  url: link.url,
                  ...(typeof link.done === "string" && UPLOAD_KEY.test(link.done) ? { done: link.done } : {}),
                  ...(steps.length > 0 ? { steps } : {}),
                },
              }
            : {}),
        },
      ];
    });
}

function findPart(key: string, items: readonly ItemView[], guide: readonly GuideStep[]): Part | undefined {
  const ask = items.find((it) => it.kind === "ask" && it.id === key);
  if (ask) return { kind: "ask", key, ask };
  const step = guide.find((s) => s.submit?.some((f) => f.key === key));
  return step && { kind: "step", key, step };
}

/** 판에서 끝낸 것인가(질문의 closed, 단계의 done). 끝낸 것은 목록에서 빠진다. */
const over = (p: Part) => (p.kind === "ask" ? p.ask.closed : p.step.done === true);

/**
 * 목록의 줄들. tasks 에 묶인 것은 적힌 차례 · 이름대로, 묶이지 않은 것은 그 뒤에 하나씩 한 줄로 놓는다.
 * 고객이 답할 것이 묶음에서 빠졌다고 화면에서 사라지면 안 되기 때문이다. tasks 가 없는 예전 판은 전부 이렇게 놓인다.
 * tasks 가 있으면, 묶이지 않은 것 가운데 이미 답한 질문(answered)과 보낼 칸이 없는 단계는 놓지 않는다.
 */
export function buildRows(tasks: readonly TaskRow[], items: readonly ItemView[], guide: readonly GuideStep[], answered: ReadonlySet<string>): Row[] {
  const used = new Set<ItemView | GuideStep>();
  const listed = tasks.flatMap((t): Row[] => {
    const all = t.parts.flatMap((key) => findPart(key, items, guide) ?? []);
    for (const p of all) used.add(p.kind === "ask" ? p.ask : p.step);
    const parts = all.filter((p) => !over(p));
    return parts.length > 0 ? [{ id: t.parts[0], title: t.title, due: t.due, after: t.after, body: t.body, link: t.link, parts }] : [];
  });
  const grouped = tasks.length > 0;
  const asks = items.flatMap((ask): Row[] => {
    if (ask.kind !== "ask" || ask.closed || used.has(ask) || (grouped && answered.has(ask.id))) return [];
    const title = ask.short || ask.title;
    // 버전을 나눠 보이는 질문은 제목 아래가 바로 버전이다. 설명은 두지 않는다.
    const body = ask.review ? "" : [title !== ask.title && ask.title, ask.why].filter(Boolean).join("\n");
    return [{ id: ask.id, title, due: ask.due, body, parts: [{ kind: "ask", key: ask.id, ask }] }];
  });
  const steps = guide.flatMap((step, i): Row[] => {
    if (step.done || used.has(step) || (grouped && !step.submit)) return [];
    const key = step.submit?.[0].key ?? `step-${i + 1}`;
    return [{ id: key, title: step.title, parts: [{ kind: "step", key, step }] }];
  });
  return [...listed, ...asks, ...steps];
}

/** sent: 받았다. waiting: 「다 했습니다」만 받고 번호 · 파일은 아직이다. info: 보낼 칸이 없는 설명. */
export type PartState = "open" | "waiting" | "sent" | "info";

export function partState(p: Part, got: Got): PartState {
  if (p.kind === "ask") return got.answers[p.ask.id] ? "sent" : "open";
  const fields = p.step.submit ?? [];
  if (fields.length === 0) return "info";
  const has = (key: string) => (got.uploads[key]?.length ?? 0) + (got.submissions[key]?.length ?? 0) > 0;
  const main = fields.filter((f) => f.kind !== "done");
  if ((main.length > 0 ? main : fields).every((f) => has(f.key))) return "sent";
  return fields.some((f) => f.kind === "done" && has(f.key)) ? "waiting" : "open";
}

export type RowState = PartState | "locked";

/** 앞 단계를 받았는가. 가리키는 것이 판에 없으면 막지 않는다. */
export function isReady(row: Row, items: readonly ItemView[], guide: readonly GuideStep[], got: Got): boolean {
  const before = row.after && findPart(row.after.part, items, guide);
  return !before || over(before) || partState(before, got) === "sent";
}

export function rowState(row: Row, ready: boolean, got: Got): RowState {
  if (!ready) return "locked";
  const states = row.parts.map((p) => partState(p, got));
  if (states.every((s) => s === "info")) return "info";
  return states.find((s) => s === "open") ?? states.find((s) => s === "waiting") ?? "sent";
}

/**
 * 줄을 「보내 주실 것」과 「보내신 것」으로 나눈다(줄의 자리들, 차례는 그대로). 다 받은 줄만 보내신 것이다.
 * keep 은 받았어도 아직 옮기지 않을 줄: 파일 여럿 가운데 일부만 올라가, 보고 있는 줄에 알릴 것이 남아 있을 때다.
 */
export function splitRows(states: readonly RowState[], keep = -1): { todo: number[]; sent: number[] } {
  const all = states.map((_, i) => i);
  const moved = (i: number) => states[i] === "sent" && i !== keep;
  return { todo: all.filter((i) => !moved(i)), sent: all.filter(moved) };
}

/** 다음에 열 줄: from 다음부터 한 바퀴 돌아 보낼 것이 있는 첫 줄. 없으면 기다리는 줄 → 잠긴 줄 → 설명 줄. 전부 보냈으면 -1. */
export function nextRow(states: readonly RowState[], from = -1): number {
  const order = states.map((_, i) => (from + 1 + i) % states.length);
  for (const want of ["open", "waiting", "locked", "info"] as const) {
    const hit = order.find((i) => states[i] === want);
    if (hit !== undefined) return hit;
  }
  return -1;
}

/** 줄 오른쪽의 기한. today 는 「2026-12-24」. 날짜로 적은 것은 그날이 되면 눈에 띄게(hot) 바뀐다. */
export function dueLabel(due: string | undefined, today: string): { text: string; hot: boolean } {
  if (!due) return { text: "", hot: false };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { text: /\d일(\(.\))?$/.test(due) ? `${due}까지` : due, hot: false };
  return { text: due === today ? "오늘까지" : `${monthDayWeek(new Date(`${due}T12:00:00+09:00`))}까지`, hot: due <= today };
}

/** 「다음 소식은 12월 28일(월)에 올려 드립니다.」 예전 판은 날짜 뒤에 다른 말이 붙어 있어 날짜만 뗀다. */
export function nextNews(text: string): string {
  const day = /^\d+월 \d+일(\(.\))?/.exec(text)?.[0];
  return day ? `다음 소식은 ${day}에 올려 드립니다.` : `다음 소식: ${text}`;
}
