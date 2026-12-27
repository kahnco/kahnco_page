// 판 자료(cto_items · cto_answers · cto_entries)를 화면이 쓰는 모양으로 가다듬는다. 저장된 모양은 바꾸지 않는다.
// 자료는 도구(tools/ctoboard.py)가 손으로 쓴 JSON 이라 빠진 칸 · 다른 모양이 있을 수 있다. 화면이 깨지지 않게 여기서 거른다.

export interface Option { key: string; label: string; desc: string; recommended: boolean; image?: string }
export interface Clip { kind: "image" | "video"; path: string; label: string; loop?: boolean; poster?: string }
export interface Item {
  id: string; project: string; status: string; rank: number; ts: number; doneAt: number;
  /** 볼 것을 올린 시각. 없으면(0) 볼 것이 아니다. */
  lookAt: number;
  name: string; title: string; line: string; explain: string[]; howToCheck: string[]; whatToJudge: string[];
  ctoNote: string; result: string; notePlaceholder: string;
  options: Option[]; media: Clip[]; embeds: { path: string; label: string }[]; links: { url: string; label: string }[];
  /** 해 볼 파일. url 이 없으면 채팅으로 보낸 것이다. */
  file?: { name: string; how: string; url?: string };
}
export interface Answer { choice: string; note: string; savedAt: string; seenByCto: boolean }
export interface Entry {
  id: string; ts: number; title: string; summary: string; groups: string[];
  sections: { heading: string; group: string; lines: string[] }[]; media: Clip[]; embeds: Item["embeds"]; links: Item["links"];
}
type Raw = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === "string" && v.trim() ? [v] : []);
const texts = (v: unknown) => list(v).map(str).filter(Boolean);
const raws = (v: unknown) => list(v).filter((x): x is Raw => typeof x === "object" && x !== null);
const time = (v: unknown) => new Date(str(v)).getTime() || 0;

/**
 * 자료에 적힌 파일 자리 → 저장소 cto/ 아래의 경로. 쓸 수 없는 자리면 null.
 * 「dg99/a.png」와 「cto/dg99/a.png」(올릴 때 쓴 자리 그대로)를 같은 파일로 본다. 한글 · 빈칸이 든 이름도 된다.
 */
export function filePath(raw: unknown): string | null {
  const p = str(raw).replace(/^(\.?\/)+/, "").replace(/^cto\//, "");
  // eslint-disable-next-line no-control-regex
  if (!p || p.length > 500 || /[\u0000-\u001f\\?#]|:\/\/|^[a-z]+:/i.test(p)) return null;
  return p.split("/").some((s) => s === "" || s === "." || s === "..") ? null : p;
}
/** 바깥 주소(https)는 그대로, 나머지는 저장소 경로로. */
export const place = (raw: unknown) => (/^https:\/\//.test(str(raw)) ? str(raw) : filePath(raw));

const srcOf = (v: unknown) => (typeof v === "object" && v !== null ? ((v as Raw).src ?? (v as Raw).path ?? (v as Raw).url) : v);
function fileOf(v: unknown): Item["file"] {
  const o: Raw = typeof v === "object" && v !== null ? (v as Raw) : { name: v };
  return str(o.name) ? { name: str(o.name), how: str(o.how), url: place(o.url) ?? undefined } : undefined;
}
function clips(d: Raw): Clip[] {
  const one = (kind: Clip["kind"], v: unknown): Clip[] => {
    const o: Raw = typeof v === "object" && v !== null ? (v as Raw) : { src: v };
    const path = place(srcOf(o));
    return path ? [{ kind, path, label: str(o.label ?? o.caption), loop: o.loop === true, poster: place(o.poster) ?? undefined }] : [];
  };
  return [...list(d.videos).flatMap((v) => one("video", v)), ...list(d.images).flatMap((v) => one("image", v))];
}
function extras(d: Raw) {
  return {
    media: clips(d),
    embeds: raws(d.embeds).flatMap((e) => { const path = filePath(e.path); return path?.endsWith(".html") ? [{ path, label: str(e.label) || "자료" }] : []; }),
    links: raws(d.links).flatMap((l) => { const url = place(l.url); return url ? [{ url, label: str(l.label) || url }] : []; }),
  };
}

export function toItem(id: string, d: Raw): Item {
  const title = str(d.title);
  return {
    id, title, project: str(d.project), status: str(d.status), rank: Number(d.rank) || 99, ts: time(d.ts), doneAt: time(d.doneAt) || time(d.ts), lookAt: time(d.lookAt),
    name: str(d.short) || title || id, line: str(d.line), explain: texts(d.explain), howToCheck: texts(d.howToCheck), whatToJudge: texts(d.whatToJudge),
    ctoNote: str(d.ctoNote), result: str(d.result), notePlaceholder: str(d.notePlaceholder),
    options: raws(d.options).flatMap((o) => (str(o.key) ? [{ key: str(o.key), label: str(o.label) || str(o.key), desc: str(o.desc), recommended: o.recommended === true, image: place(srcOf(o.image)) ?? undefined }] : [])),
    file: fileOf(d.file),
    ...extras(d),
  };
}
export function toAnswer(d: Raw): Answer {
  return { choice: str(d.choice), note: str(d.note), savedAt: str(d.savedAt), seenByCto: d.seenByCto === true };
}
export function toEntry(id: string, d: Raw): Entry {
  const projects = texts(d.projects ?? d.project);
  return {
    id, ts: time(d.ts ?? d.at), title: str(d.title) || "보고", summary: str(d.summary) || str(d.body),
    groups: [...new Set((projects.length ? projects : ["CTO"]).map(groupOf))],
    sections: raws(d.sections).map((s) => ({ heading: str(s.heading), group: s.project ? groupOf(str(s.project)) : "", lines: texts(s.lines) })),
    ...extras(d),
  };
}

// ---- 프로젝트 ----
const NAMES: Record<string, string> = {
  firewood: "밤지기", dugout: "덕아웃", newgame: "작전판", kahnco: "칸코테크", peerclub: "피어클럽", kmong: "외주", lightson: "점등", sunrelight: "해로 가는 배",
  "walk-quiet": "워카", common: "공통",
};
const ALIAS: Record<string, string> = { "새 게임": "firewood", 크몽: "kmong", ...Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [name, id])) };
/** 같은 프로젝트를 다르게 적은 것을 하나로 모은다. 모르는 이름은 그대로 한 프로젝트다. */
export const groupOf = (project: string) => (Object.hasOwn(ALIAS, project) ? ALIAS[project] : project || "common");
export const projectName = (project: string) => { const g = groupOf(project); return Object.hasOwn(NAMES, g) ? NAMES[g] : g; };

// ---- 어디에 놓이나 ----
export const isAnswered = (a?: Answer) => Boolean(a && (a.choice || a.note));
/** 답을 받는 항목인가: 선택지가 있거나, 답을 기다린다고 적힌 것. */
export const isQuestion = (it: Item) => it.options.length > 0 || it.status === "waiting" || it.status === "ask";
/** 고를 것: 끝나지 않았고 답이 없는 질문. */
export const isAsk = (it: Item, a?: Answer) => it.status !== "done" && isQuestion(it) && !isAnswered(a);
/** 볼 것: 올린 시각(lookAt)이 본 시각보다 뒤이고 고를 것이 아닌 것. 다시 올리면 저절로 다시 볼 것이 된다. */
export const isLook = (it: Item, a?: Answer, seenAt = 0) => it.lookAt > seenAt && !isAsk(it, a);
/** 고를 것이 먼저(rank 순서), 그다음 볼 것(최근 순서). */
export function leftOf(items: Item[], answers: Record<string, Answer>, seen: Record<string, number>): { asks: Item[]; looks: Item[] } {
  return {
    asks: items.filter((it) => isAsk(it, answers[it.id])).sort((x, y) => x.rank - y.rank || y.ts - x.ts),
    looks: items.filter((it) => isLook(it, answers[it.id], seen[it.id])).sort((x, y) => y.lookAt - x.lookAt),
  };
}
export function headline(asks: number, looks: number, touched: boolean): string {
  if (asks || looks) return [asks && `고를 것 ${asks}`, looks && `볼 것 ${looks}`].filter(Boolean).join(", ");
  return touched ? "다 보셨습니다" : "지금은 안 보셔도 됩니다";
}

// ---- 진행 중: 프로젝트마다 한 줄 ----
const DAY = 864e5;
export interface Project { id: string; name: string; now: string; last: number; items: Item[] }
/**
 * running(지금 도는 일)이 있으면 그 말을 먼저 쓰고, 없으면 진행 중 항목의 가장 최근 한 줄.
 * running 은 「덕아웃 담당: 타격음 녹음」 처럼 앞에 프로젝트를 적는다. 어느 프로젝트인지 모르는 줄은 「공통」에 둔다.
 */
export function projectsOf(items: Item[], answers: Record<string, Answer>, running: string[], now: number): { active: Project[]; resting: Project[] } {
  const by = new Map<string, Project>();
  const get = (id: string) => by.get(id) ?? by.set(id, { id, name: projectName(id), now: "", last: 0, items: [] }).get(id)!;
  for (const it of [...items].sort((a, b) => b.ts - a.ts)) if (it.status !== "done" && !isAsk(it, answers[it.id])) get(groupOf(it.project)).items.push(it);
  for (const p of by.values()) p.now = p.items.find((it) => it.line)?.line ?? p.items[0].name;
  // 끝낸 일 · 새로 올린 볼 것도 그 프로젝트가 움직였다는 뜻이다.
  for (const it of items) { const p = by.get(groupOf(it.project)); if (p) p.last = Math.max(p.last, it.ts, it.lookAt, it.status === "done" ? it.doneAt : 0); }
  const said = new Map<string, string[]>();
  const names = [...new Set([...Object.keys(NAMES), ...Object.keys(ALIAS), ...items.map((it) => it.project)])].filter(Boolean);
  for (const line of running) {
    // 이름 뒤에는 쌍점이나 빈칸이 온다: 「덕아웃 담당: 녹음」 · 「덕아웃 녹음」 · 「dugout: 녹음」
    const name = names.find((n) => line.startsWith(n) && /^(\s|[:：])/.test(line.slice(n.length)));
    const rest = name && line.slice(name.length).replace(/^\s*(담당)?\s*[:：]?\s*/, "");
    const to = rest ? groupOf(name!) : "common";
    said.set(to, [...(said.get(to) ?? []), rest || line]);
  }
  for (const [id, lines] of said) Object.assign(get(id), { now: lines.join(", "), last: now });
  const all = [...by.values()].sort((a, b) => b.last - a.last);
  const rests = (p: Project) => now - p.last > 7 * DAY;
  return { active: all.filter((p) => !rests(p)), resting: all.filter(rests) };
}
/** 「4일 전」. 하루가 안 됐으면 적지 않는다. */
export const ago = (ts: number, now: number) => (ts && now - ts >= DAY ? `${Math.floor((now - ts) / DAY)}일 전` : "");

// ---- 끝난 일: 끝난 항목과 옛 보고 ----
export interface Done { key: string; ts: number; groups: string[]; name: string; item?: Item; entry?: Entry }
export function doneOf(items: Item[], entries: Entry[]): Done[] {
  return [
    ...items.filter((it) => it.status === "done").map((it): Done => ({ key: it.id, ts: it.doneAt, groups: [groupOf(it.project)], name: it.name, item: it })),
    ...entries.map((e): Done => ({ key: `entry/${e.id}`, ts: e.ts, groups: e.groups, name: e.title, entry: e })),
  ].sort((a, b) => b.ts - a.ts);
}

// ---- 답 ----
/** 규칙(cto_answers)이 받는 글 길이. */
export const NOTE_MAX = 4000;
/** 앞에 적은 글을 덮지 않고 줄을 바꿔 잇는다. */
export const joinNote = (before: string, text: string) => [before, text].filter(Boolean).join("\n");
export const labelOf = (it: Item, choice: string) => it.options.find((o) => o.key === choice)?.label ?? choice;

// ---- 글 ----
/** 제목 아래 바로 보이는 한 줄. */
export const lineOf = (it: Item) => [it.line, it.title].find((t) => t && t !== it.name) ?? "";
export function when(ts: number): string {
  if (!ts) return "";
  const d = new Date(ts), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** 오늘이면 시각만. */
export const clock = (ts: number, now: number) => (new Date(ts).toDateString() === new Date(now).toDateString() ? when(ts).split(" ").pop()! : when(ts));
