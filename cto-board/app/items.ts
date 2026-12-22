// 판 자료(cto_items · cto_answers · cto_entries)를 화면이 쓰는 모양으로 가다듬는다. 저장된 모양은 바꾸지 않는다.
// 자료는 도구(tools/ctoboard.py)가 손으로 쓴 JSON 이라 빠진 칸 · 다른 모양이 있을 수 있다. 화면이 깨지지 않게 여기서 거른다.

export interface Option { key: string; label: string; desc: string; recommended: boolean }
export interface Clip { kind: "image" | "video"; path: string; label: string; loop?: boolean; poster?: string }
export interface Item {
  id: string; project: string; status: string; rank: number; ts: number; doneAt: number;
  name: string; title: string; line: string; explain: string[]; howToCheck: string[]; whatToJudge: string[];
  ctoNote: string; result: string; notePlaceholder: string;
  options: Option[]; media: Clip[]; embeds: { path: string; label: string }[]; links: { url: string; label: string }[];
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

function clips(d: Raw): Clip[] {
  const one = (kind: Clip["kind"], v: unknown): Clip[] => {
    const o: Raw = typeof v === "object" && v !== null ? (v as Raw) : { src: v };
    const path = place(o.src ?? o.path ?? o.url);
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
    id, title, project: str(d.project), status: str(d.status), rank: Number(d.rank) || 99, ts: time(d.ts), doneAt: time(d.doneAt) || time(d.ts),
    name: str(d.short) || title || id, line: str(d.line), explain: texts(d.explain), howToCheck: texts(d.howToCheck), whatToJudge: texts(d.whatToJudge),
    ctoNote: str(d.ctoNote), result: str(d.result), notePlaceholder: str(d.notePlaceholder),
    options: raws(d.options).flatMap((o) => (str(o.key) ? [{ key: str(o.key), label: str(o.label) || str(o.key), desc: str(o.desc), recommended: o.recommended === true }] : [])),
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
  firewood: "밤지기", dugout: "덕아웃", peerclub: "피어클럽", kmong: "외주", lightson: "점등", sunrelight: "해로 가는 배",
  "walk-quiet": "워카", verafable: "verafable", ceothebusiness: "ceothebusiness", common: "공통",
};
const ALIAS: Record<string, string> = { "새 게임": "firewood", 밤지기: "firewood", 덕아웃: "dugout", 피어클럽: "peerclub", 크몽: "kmong", 외주: "kmong", 점등: "lightson", 워카: "walk-quiet" };
/** 탭에 없는 프로젝트(칸코테크 · CTO · 새 기획 …)는 「공통」에 모인다. */
export function groupOf(project: string): string {
  const p = ALIAS[project] ?? project;
  return Object.hasOwn(NAMES, p) ? p : "common";
}
export const groupName = (g: string) => NAMES[g] ?? g;
/** 줄에 적는 프로젝트 이름. 「공통」에 모인 것은 원래 이름을 보인다. */
export function projectName(project: string): string {
  const g = groupOf(project);
  if (g !== "common") return groupName(g);
  return { kahnco: "칸코테크", common: "공통", "": "공통" }[project] ?? project;
}

// ---- 어디에 놓이나 ----
export const isAnswered = (a?: Answer) => Boolean(a && (a.choice || a.note));
/** 답을 받는 항목인가: 선택지가 있거나, 답을 기다린다고 적힌 것. */
export const isQuestion = (it: Item) => it.options.length > 0 || it.status === "waiting" || it.status === "ask";
export type Bucket = "todo" | "doing" | "done";
/** 정해 주실 것 · 진행 중(답하신 뒤 CTO 가 처리하는 것 포함) · 끝난 일. */
export function bucketOf(it: Item, a?: Answer): Bucket {
  if (it.status === "done") return "done";
  return isQuestion(it) && !isAnswered(a) ? "todo" : "doing";
}
export const byRank = (x: Item, y: Item) => x.rank - y.rank || y.ts - x.ts;
export const isStale = (it: Item, now: number) => !isQuestion(it) && it.status !== "done" && now - it.ts > 3 * 864e5;

export interface Tab { id: string; name: string; waiting: number }
/** 「전체」가 맨 앞, 그다음은 답 기다림이 있는 것 → 진행 중인 것 → 최근 것. */
export function tabsOf(items: Item[], answers: Record<string, Answer>, entries: Entry[]): Tab[] {
  const seen = new Map<string, { waiting: number; doing: number; last: number }>();
  const get = (g: string) => seen.get(g) ?? seen.set(g, { waiting: 0, doing: 0, last: 0 }).get(g)!;
  for (const it of items) {
    const g = get(groupOf(it.project)), b = bucketOf(it, answers[it.id]);
    if (b === "todo") g.waiting++;
    if (b === "doing") g.doing++;
    g.last = Math.max(g.last, it.ts, it.doneAt);
  }
  for (const e of entries) for (const id of e.groups) get(id).last = Math.max(get(id).last, e.ts);
  const own = [...seen].sort(([, a], [, b]) => Number(b.waiting > 0) - Number(a.waiting > 0) || Number(b.doing > 0) - Number(a.doing > 0) || b.last - a.last);
  return [{ id: "all", name: "전체", waiting: own.reduce((n, [, g]) => n + g.waiting, 0) }, ...own.map(([id, g]) => ({ id, name: groupName(id), waiting: g.waiting }))];
}

// ---- 글 ----
/** 접힌 줄에 보이는 짧은 결과. 제목과 같은 말은 되풀이하지 않는다. */
export function briefOf(it: Item, a?: Answer): string {
  // 답하셨고 아직 끝나지 않은 것은 무엇을 고르셨는지를 보인다.
  if (it.status !== "done" && isQuestion(it) && isAnswered(a)) return `고르신 것: ${it.options.find((o) => o.key === a!.choice)?.label ?? (a!.choice || a!.note)}`;
  const all = it.status === "done" ? [it.result, it.line, it.ctoNote] : [it.line, it.result, it.ctoNote];
  return [...all, it.explain[0] ?? ""].find((t) => t && t !== it.name) ?? "";
}
/** 긴 글을 처음 보일 만큼과 나머지로 가른다. limit 을 조금 넘는 정도면 그대로 다 보인다. */
export function headOf(paras: string[], limit = 260): string[] | null {
  if (paras.join("").length <= limit * 1.4) return null;
  const head: string[] = [];
  let left = limit;
  for (const p of paras) {
    if (p.length > left) {
      // 문장 끝에서 자른다. 마땅한 자리가 없고 아직 보인 것이 없을 때만 글자 수로 자른다.
      const cut = Math.max(...[". ", "? ", "! ", "\n"].map((s) => p.lastIndexOf(s, left)));
      if (cut > 40) head.push(p.slice(0, cut + 1).trimEnd());
      else if (!head.length) head.push(`${p.slice(0, left).trimEnd()}…`);
      break;
    }
    head.push(p);
    left -= p.length;
  }
  return head;
}
export function when(ts: number): string {
  if (!ts) return "";
  const d = new Date(ts), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${p(d.getHours())}:${p(d.getMinutes())}`;
}
