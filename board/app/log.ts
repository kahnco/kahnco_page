import type { BoardView, ItemView, MediaView } from "./data";
import { answerLine, type AnswerView } from "./answers";
import { monthDay } from "./format";
import { sentText, type SubmissionView } from "./submissions";
import type { UploadView } from "./uploads";

// 「끝난 일」 — 칸코테크가 끝낸 일, 끝난 절차, 고객이 보낸 답 · 파일 · 글을 한 목록으로. 나중 것이 위.

export interface LogLine {
  id: string;
  /** 「12월 23일」. 모르면 빈 글자. */
  when: string;
  text: string;
  /** 끝난 일의 상세 글. 없으면 빈 글자. */
  body: string;
  /** 눌러서 보는 화면(그림 · 영상)과 첨부(pdf · 그 밖의 파일). */
  screens: { media: MediaView; label: string }[];
  files: MediaView[];
}

/** 「12월 23일」을 밀리초로. 해는 적혀 있지 않으므로 판을 올린 날(latest)보다 뒤가 되지 않는 가장 가까운 해로 본다. 날짜가 아니면 0. */
export function dayAt(when: string, latest: number): number {
  const m = /^(\d{1,2})월 (\d{1,2})일/.exec(when);
  if (!m) return 0;
  const year = new Date(latest).getUTCFullYear();
  const at = (y: number) => Date.UTC(y, Number(m[1]) - 1, Number(m[2])) - 9 * 3600_000;
  return at(year) > latest + 2 * 86400_000 ? at(year - 1) : at(year);
}

function screensOf(it: ItemView, media: BoardView["media"]): LogLine["screens"] {
  const label = (m: MediaView) => m.caption || it.title;
  const pair = [["고치기 전", it.before], ["고친 뒤", it.after]] as const;
  const out = pair.flatMap(([name, id]) => (id && media[id] ? [{ media: media[id], label: `${label(media[id])} · ${name}` }] : []));
  for (const id of new Set([...it.mediaIds, ...it.fileIds])) {
    const m = media[id];
    if (m && (m.type === "image" || m.type === "video")) out.push({ media: m, label: label(m) });
  }
  return out;
}

/**
 * 답은 바뀌기 전의 것도 빠지지 않는다(answers 는 받은 답 전부).
 * 만드는 중인 일은 보여 드릴 화면이 있을 때만 맨 위에 「만드는 중」으로 함께 놓는다. 끝난 단계는 날짜가 없어 맨 아래다.
 */
export function logLines(
  board: Pick<BoardView, "items" | "media" | "guide"> & { project: { updatedAt: number } },
  answers: readonly AnswerView[],
  uploads: readonly UploadView[],
  submissions: readonly SubmissionView[],
): LogLine[] {
  const { items, media, guide } = board;
  const plain = { body: "", screens: [], files: [] };
  const names = new Map(items.filter((it) => it.kind === "ask").map((it) => [it.id, it.short || it.title]));
  const fields = new Map(guide.flatMap((s) => (s.submit ?? []).map((f) => [f.key, { step: s.title, field: f }] as const)));
  const sent = (id: string, at: number, name: string | undefined, text: string) => ({
    at,
    line: { ...plain, id, when: at > 0 ? monthDay(new Date(at)) : "", text: name ? `${name}: ${text}` : text },
  });
  const work = (it: ItemView): LogLine => ({
    id: it.id,
    when: it.when,
    text: it.title,
    body: it.body,
    screens: screensOf(it, media),
    files: it.fileIds.flatMap((id) => (media[id] && (media[id].type === "pdf" || media[id].type === "file") ? [media[id]] : [])),
  });

  const doing = items.filter((it) => it.kind === "doing").map(work).filter((l) => l.screens.length > 0);
  const dated = [
    ...answers.map((a) => sent(a.id, a.at, names.get(a.itemId), answerLine(a))),
    ...uploads.map((u) => {
      const f = fields.get(u.stepKey);
      return sent(u.id, u.at, f?.field.label ?? f?.step, u.name);
    }),
    ...submissions.map((s) => {
      const f = fields.get(s.stepKey);
      return sent(s.id, s.at, s.kind === "text" ? f?.field.label : f?.step, sentText(f?.field, s));
    }),
    ...items.filter((it) => it.kind === "done").reverse().map((it) => ({ at: dayAt(it.when, board.project.updatedAt), line: work(it) })),
  ];
  return [
    ...doing.map((l) => ({ ...l, when: "만드는 중" })),
    ...dated.sort((a, b) => b.at - a.at).map((d) => d.line),
    ...guide.flatMap((s, i) => (s.done ? [{ ...plain, id: `step-${i}`, when: "", text: s.title }] : [])),
  ];
}

/** 첨부를 여는 글자. 파일 이름 끝의 괄호 안 글자를 쓴다(「… 계약서(서명본).pdf」 → 「서명본 보기」). */
export function fileLabel(m: Pick<MediaView, "name" | "type">): string {
  const mark = /\(([^()]{1,12})\)\.[^.]+$/.exec(m.name)?.[1] ?? "파일";
  return `${mark} ${m.type === "pdf" ? "보기" : "내려받기"}`;
}
