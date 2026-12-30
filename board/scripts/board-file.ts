// 판 파일(board.json)의 모양과 확인.
// 프로젝트마다 폴더 하나: board.json(지금 상태 문장 · 주차 · 항목 · 일정 · 그림 목록) + media/ 폴더(그림 · 영상 파일).
// 올리기 스크립트(publish.ts)가 이 파일을 읽어 현황판에 반영한다. 모양이 틀리면 한국어 문장으로 무엇이 틀렸는지 알려 준다.
// 예시: board/examples/motungi-order-app/board.json

import { ANSWER_LIMITS, looksSecret, OPTION_MEDIA_MAX, REVIEW_LIMITS, TASK_LIMITS, TEXT_FORMATS, UPLOAD_KEY, type GuideStep, type ItemKind, type LinkStep, type Review, type Stage, type SubmitField, type TaskRow, type TextFormat } from "../model.ts";
import { ACCEPTED, extensionOf, FORMATS, type MediaKind } from "./media-file.ts";

/** 올릴 항목 하나. Firestore 의 items/{id} 문서가 된다. */
export interface BoardFileItem {
  id: string;
  kind: ItemKind;
  title: string;
  when: string;
  /** 일이 벌어진 순서. 파일에 적힌 순서(끝난 일 → 하는 중 → 확인해 주실 것 → 남은 일)대로 1부터 매긴다. */
  order: number;
  /** 줄을 누르면 펼쳐지는 상세 글. */
  body?: string;
  mediaIds: string[];
  /** 펼치면 보이는 첨부(media 목록의 이름). */
  fileIds?: string[];
  before?: string;
  after?: string;
  why?: string;
  options?: { label: string; desc: string; recommended: boolean; mediaIds?: string[] }[];
  due?: string;
  short?: string;
  memoHint?: string;
  closed?: boolean;
  review?: Review;
}

/** 올릴 그림 · 영상 · 첨부 파일 하나. Firestore 의 media/{id} 문서와 Storage 의 파일이 된다. */
export interface BoardFileMedia {
  id: string;
  /** media/ 폴더 안의 파일 이름. */
  file: string;
  kind: MediaKind;
  caption: string;
  /** 첨부(pdf · 그 밖의 파일)만: 화면에 보이고 내려받을 때 붙는 이름. 적지 않으면 file 과 같다. */
  name?: string;
  /** 영상만: 길이(초), 가로 · 세로(픽셀), 누르기 전에 보일 멈춘 그림 파일. */
  seconds?: number;
  w?: number;
  h?: number;
  poster?: string;
}

export interface BoardFile {
  projectId: string;
  headline: string;
  week: number;
  weeksTotal: number;
  nextUpdate?: string;
  deliveryDue?: string;
  /** 「진행해 주실 절차」. 적지 않았거나 빈 목록이면 undefined(올리면 그 칸이 사라진다). */
  guide?: GuideStep[];
  /** 맨 위 단계 줄. 적지 않았거나 빈 목록이면 undefined(올리면 줄이 사라진다). */
  stages?: Stage[];
  /** 「보내 주실 것」의 줄들. 적지 않았거나 빈 목록이면 undefined(질문과 절차가 하나씩 한 줄이 된다). */
  tasks?: TaskRow[];
  tasksNote?: string;
  /** 파일에 예전 `faq` 가 남아 있는가. 공용이 된 뒤로는 올리지 않고, 그 사실을 알려 주기만 한다. */
  hasOldFaq?: true;
  items: BoardFileItem[];
  media: BoardFileMedia[];
}

export type BoardFileResult = { ok: true; board: BoardFile } | { ok: false; errors: string[] };

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PROJECT_ID = /^[A-Za-z0-9]{20}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** 내려받는 이름에 쓸 수 없는 글자: 폴더 구분 · 윈도우가 막는 글자 · 보이지 않는 글자(글의 방향을 뒤집어 확장자를 속이는 것 포함). */
const BAD_IN_NAME = /[\\/:*?"<>|\p{Cc}\p{Cf}]/u;

const LISTS: { key: "done" | "doing" | "ask" | "todo"; label: string }[] = [
  { key: "done", label: "끝난 일" },
  { key: "doing", label: "하는 중" },
  { key: "ask", label: "확인해 주실 것" },
  { key: "todo", label: "남은 일" },
];

const ROOT_KEYS = ["projectId", "headline", "week", "weeksTotal", "schedule", "stages", "guide", "tasks", "tasksNote", "faq", "done", "doing", "ask", "todo", "media"];
const ITEM_KEYS = ["id", "title", "when", "body", "media", "before", "after", "files"];
const ASK_KEYS = ["id", "title", "when", "short", "why", "options", "due", "memoHint", "closed", "review"];
const REVIEW_KEYS = ["now", "fixes", "marked", "pics", "past"];
const OPTION_KEYS = ["label", "desc", "recommended", "media"];
const GUIDE_KEYS = ["title", "body", "list", "done", "upload", "submit"];
const SUBMIT_KEYS: Record<SubmitField["kind"], string[]> = {
  file: ["kind", "key", "label"],
  text: ["kind", "key", "label", "example", "format"],
  done: ["kind", "key", "label", "hint"],
};
const KEY_HINT = "영문 소문자 · 숫자 · 붙임표(-)로 40자까지 적습니다(예: \"brand-files\").";
const TASK_KEYS = ["title", "due", "parts", "after", "body", "link"];
const STAGE_KEYS = ["title", "when", "now"];
/** 목록 하나에 적을 수 있는 수. 프로젝트 문서 하나에 들어가므로(문서 한도 1MB) 넉넉히 작게 둔다. */
const MANY = { stages: 8, guide: 20, tasks: TASK_LIMITS.rows, list: 20, files: 20, submit: 4 } as const;
const MEDIA_KEYS = ["file", "name", "caption", "seconds", "w", "h", "poster"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** board.json 의 내용을 확인한다. 틀린 곳을 전부 모아 돌려준다(하나에서 멈추지 않는다). */
export function validateBoardFile(input: unknown): BoardFileResult {
  const errors: string[] = [];
  const bad = (where: string, what: string) => errors.push(`${where}: ${what}`);

  /** 글자 값. 없어도 되는 값이 없으면 undefined. */
  const str = (obj: Record<string, unknown>, key: string, where: string, max: number, required = true): string | undefined => {
    const v = obj[key];
    if (v === undefined || v === null) {
      if (required) bad(`${where}.${key}`, "값이 없습니다.");
      return undefined;
    }
    if (typeof v !== "string") {
      bad(`${where}.${key}`, "글자여야 합니다.");
      return undefined;
    }
    const t = v.trim();
    if (t === "") {
      if (required) bad(`${where}.${key}`, "비어 있습니다.");
      return undefined;
    }
    if (t.length > max) {
      bad(`${where}.${key}`, `너무 깁니다(${t.length}자). ${max}자까지입니다.`);
      return undefined;
    }
    return t;
  };

  const int = (obj: Record<string, unknown>, key: string, where: string, min: number, max: number, required = true) => {
    const v = obj[key];
    if (v === undefined || v === null) {
      if (required) bad(`${where}.${key}`, "값이 없습니다.");
      return undefined;
    }
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
      bad(`${where}.${key}`, `${min}에서 ${max} 사이의 정수여야 합니다.`);
      return undefined;
    }
    return v;
  };

  const onlyKeys = (obj: Record<string, unknown>, allowed: string[], where: string) => {
    for (const k of Object.keys(obj)) {
      if (!allowed.includes(k)) bad(`${where}.${k}`, `알 수 없는 이름입니다. 쓸 수 있는 이름: ${allowed.join(", ")}`);
    }
  };

  if (!isObject(input)) return { ok: false, errors: ["board.json: 맨 바깥은 { } 로 감싼 한 덩이여야 합니다."] };
  onlyKeys(input, ROOT_KEYS, "board.json");

  const projectId = str(input, "projectId", "board.json", 20);
  if (projectId !== undefined && !PROJECT_ID.test(projectId)) {
    bad("board.json.projectId", "프로젝트 번호는 영문 · 숫자 20자입니다(관리 화면 주소 /admin/p/ 뒤의 값).");
  }
  const headline = str(input, "headline", "board.json", 200);
  const week = int(input, "week", "board.json", 0, 520);
  const weeksTotal = int(input, "weeksTotal", "board.json", 0, 520);
  if (week !== undefined && weeksTotal !== undefined && week > weeksTotal) {
    bad("board.json.week", `전체 주 수(${weeksTotal})보다 큽니다.`);
  }

  let nextUpdate: string | undefined;
  let deliveryDue: string | undefined;
  if (input.schedule !== undefined) {
    if (!isObject(input.schedule)) bad("schedule", "{ } 로 감싼 한 덩이여야 합니다.");
    else {
      onlyKeys(input.schedule, ["nextUpdate", "delivery"], "schedule");
      nextUpdate = str(input.schedule, "nextUpdate", "schedule", 40, false);
      deliveryDue = str(input.schedule, "delivery", "schedule", 40, false);
    }
  }

  /** 없어도 되는 목록의 한 줄 한 줄. 목록이 아니거나 너무 길거나 { } 가 아닌 줄은 알리고 건너뛴다. */
  const rows = (key: "stages" | "guide" | "tasks", allowed: string[]): { raw: Record<string, unknown>; where: string }[] => {
    const list = input[key];
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > MANY[key]) {
      bad(key, `[ ] 로 감싼 목록이고 ${MANY[key]}개까지입니다.`);
      return [];
    }
    return list.flatMap((raw: unknown, i: number) => {
      const where = `${key}[${i}]`;
      if (!isObject(raw)) {
        bad(where, "{ } 로 감싼 한 덩이여야 합니다.");
        return [];
      }
      onlyKeys(raw, allowed, where);
      return [{ raw, where }];
    });
  };

  /** true 로만 뜻이 있는 표시. 없거나 false 면 false. */
  const flag = (obj: Record<string, unknown>, key: string, where: string): boolean => {
    if (obj[key] !== undefined && typeof obj[key] !== "boolean") bad(`${where}.${key}`, "true 또는 false 여야 합니다.");
    return obj[key] === true;
  };

  // 단계 줄(순서대로). 지금 단계는 하나.
  const stages: Stage[] = rows("stages", STAGE_KEYS).map(({ raw, where }) => {
    const title = str(raw, "title", where, 20) ?? "";
    const when = str(raw, "when", where, 20, false);
    return { title, ...(when ? { when } : {}), ...(flag(raw, "now", where) ? { now: true as const } : {}) };
  });
  if (stages.length > 0 && stages.filter((s) => s.now).length !== 1) {
    bad("stages", "지금 단계 하나에만 now: true 를 적습니다.");
  }

  // 진행해 주실 절차(순서대로)
  const guide: GuideStep[] = rows("guide", GUIDE_KEYS).map(({ raw, where }) => {
    const step: GuideStep = { title: str(raw, "title", where, 80) ?? "", body: str(raw, "body", where, 600) ?? "" };
    if (flag(raw, "done", where)) step.done = true;
    // 제출 칸. 옛 upload: "이름" 은 파일 칸 하나로 바꿔 담는다(올리는 문서에는 submit 만 남는다).
    const submit: SubmitField[] = [];
    if (raw.upload !== undefined) {
      if (typeof raw.upload !== "string" || !UPLOAD_KEY.test(raw.upload)) {
        bad(`${where}.upload`, `파일을 받는 단계의 이름입니다. ${KEY_HINT}`);
      } else submit.push({ kind: "file", key: raw.upload });
    }
    if (raw.submit !== undefined) {
      if (!Array.isArray(raw.submit) || raw.submit.length === 0 || raw.submit.length > MANY.submit) {
        bad(`${where}.submit`, `[ ] 로 감싼 칸 목록이고 1개에서 ${MANY.submit}개까지입니다.`);
      } else {
        raw.submit.forEach((f: unknown, j: number) => {
          const at = `${where}.submit[${j}]`;
          if (!isObject(f) || !(typeof f.kind === "string" && f.kind in SUBMIT_KEYS)) {
            bad(at, "{ kind, key, ... } 로 적고, kind 는 file · text · done 가운데 하나입니다.");
            return;
          }
          const kind = f.kind as SubmitField["kind"];
          onlyKeys(f, SUBMIT_KEYS[kind], at);
          if (typeof f.key !== "string" || !UPLOAD_KEY.test(f.key)) {
            bad(`${at}.key`, `칸 이름입니다. ${KEY_HINT}`);
            return;
          }
          const key = f.key;
          const label = str(f, "label", at, 40, kind === "text");
          if (kind === "file") submit.push({ kind, key, ...(label ? { label } : {}) });
          else if (kind === "text") {
            const example = str(f, "example", at, 60, false);
            if (example && looksSecret(example)) bad(`${at}.example`, "카드 번호 · 비밀번호처럼 보이는 예시는 적지 않습니다.");
            let format: TextFormat | undefined;
            if (f.format !== undefined) {
              if ((TEXT_FORMATS as readonly unknown[]).includes(f.format)) format = f.format as TextFormat;
              else bad(`${at}.format`, `형식 검사입니다. ${TEXT_FORMATS.join(" · ")} 가운데 하나를 적거나 빼 둡니다.`);
            }
            if (label) submit.push({ kind, key, label, ...(example ? { example } : {}), ...(format ? { format } : {}) });
          } else {
            const hint = str(f, "hint", at, 60, false);
            submit.push({ kind, key, ...(label ? { label } : {}), ...(hint ? { hint } : {}) });
          }
        });
      }
    }
    if (submit.length > 0) step.submit = submit;
    if (raw.list === undefined) return step;
    const at = `${where}.list`;
    if (!isObject(raw.list)) {
      bad(at, "{ title, items } 로 적습니다.");
      return step;
    }
    const { list } = raw;
    onlyKeys(list, ["title", "items"], at);
    const title = str(list, "title", at, 60) ?? "";
    if (!Array.isArray(list.items) || list.items.length === 0 || list.items.length > MANY.list) {
      bad(`${at}.items`, `[ ] 로 감싼 글자 목록이고 1개에서 ${MANY.list}개까지입니다.`);
      return step;
    }
    const items = list.items.map((v: unknown, j: number) => str({ [j]: v }, String(j), `${at}.items`, 200) ?? "");
    return { ...step, list: { title, items } };
  });

  const submitKeys = guide.flatMap((g) => (g.submit ?? []).map((f) => f.key));
  if (new Set(submitKeys).size !== submitKeys.length) bad("guide", "제출 칸 이름(upload · submit[].key)이 두 번 나옵니다. 칸마다 다르게 적습니다.");

  // 그림 · 영상 목록
  const media: BoardFileMedia[] = [];
  const kindOf = new Map<string, MediaKind>();
  if (input.media !== undefined && !isObject(input.media)) bad("media", "{ } 로 감싼 한 덩이여야 합니다(이름: { file, caption }).");
  for (const [id, raw] of Object.entries(isObject(input.media) ? input.media : {})) {
    const where = `media.${id}`;
    if (!ID.test(id)) bad(where, "이름은 영문 소문자 · 숫자 · 붙임표(-)만, 64자까지입니다.");
    if (!isObject(raw)) {
      bad(where, "{ } 로 감싼 한 덩이여야 합니다.");
      continue;
    }
    onlyKeys(raw, MEDIA_KEYS, where);
    const file = str(raw, "file", where, 100);
    const caption = str(raw, "caption", where, 60, false) ?? "";
    if (file === undefined) continue;
    const format = FORMATS[extensionOf(file)];
    if (!FILE_NAME.test(file)) {
      bad(`${where}.file`, "media 폴더 안의 파일 이름만 적습니다(영문 · 숫자 · 점 · 밑줄 · 붙임표. 폴더 경로는 쓸 수 없습니다).");
      continue;
    }
    if (!format) {
      bad(`${where}.file`, `받지 않는 파일 종류입니다(${file}). ${ACCEPTED}`);
      continue;
    }
    const entry: BoardFileMedia = { id, file, kind: format.kind, caption };
    const attached = format.kind === "pdf" || format.kind === "file";
    if (attached) {
      // 맥에서 복사한 한글 이름은 자모가 풀려 있을 수 있다. 모아서 적는다.
      entry.name = (str(raw, "name", where, 100, false) ?? file).normalize("NFC");
      if (BAD_IN_NAME.test(entry.name)) bad(`${where}.name`, '파일 이름에 쓸 수 없는 글자가 있습니다(\\ / : * ? " < > | 와 보이지 않는 글자).');
      if (extensionOf(entry.name) !== extensionOf(file)) bad(`${where}.name`, `확장자까지 적고, 파일과 같아야 합니다(.${extensionOf(file)}).`);
      if (raw.caption !== undefined) bad(`${where}.caption`, "그림 · 영상에만 적는 값입니다. 첨부의 이름은 name 에 적습니다.");
    } else if (raw.name !== undefined) bad(`${where}.name`, "첨부(pdf · 그 밖의 파일)에만 적는 값입니다. 그림 · 영상의 이름은 caption 에 적습니다.");
    if (format.kind === "video") {
      entry.seconds = int(raw, "seconds", where, 1, 600);
      entry.w = int(raw, "w", where, 1, 10000);
      entry.h = int(raw, "h", where, 1, 10000);
      const poster = str(raw, "poster", where, 100, false);
      if (poster !== undefined) {
        if (!FILE_NAME.test(poster) || FORMATS[extensionOf(poster)]?.kind !== "image") {
          bad(`${where}.poster`, "멈춘 그림은 media 폴더 안의 png · jpg · webp 파일 이름이어야 합니다.");
        } else entry.poster = poster;
      }
    } else {
      for (const k of ["seconds", "w", "h", "poster"]) {
        if (raw[k] !== undefined) bad(`${where}.${k}`, "영상에만 적는 값입니다. 크기는 파일에서 읽습니다.");
      }
    }
    kindOf.set(id, format.kind);
    media.push(entry);
  }

  /** 이름이 media 목록에 있고 그 자리에 쓸 수 있는 종류인가. */
  const ref = (value: unknown, where: string, use: "image" | "screen" | "any" = "screen"): string | undefined => {
    if (typeof value !== "string" || value === "") {
      bad(where, "그림의 이름(media 목록의 이름)을 적어야 합니다.");
      return undefined;
    }
    const kind = kindOf.get(value);
    if (!kind) {
      bad(where, `media 목록에 「${value}」가 없습니다.`);
      return undefined;
    }
    if (use !== "any" && (kind === "pdf" || kind === "file")) {
      bad(where, `「${value}」는 첨부 파일입니다. 항목의 files 에 적습니다.`);
      return undefined;
    }
    if (use === "image" && kind !== "image") {
      bad(where, `「${value}」는 영상입니다. 여기에는 그림만 쓸 수 있습니다.`);
      return undefined;
    }
    return value;
  };

  /** 차례대로 보일 그림 이름들. 비었거나 너무 많거나 두 번 나오면 알린다. */
  const pictures = (value: unknown, where: string, shape: string): string[] => {
    if (!Array.isArray(value) || value.length === 0 || value.length > OPTION_MEDIA_MAX) {
      bad(where, shape);
      return [];
    }
    const ids: string[] = [];
    value.forEach((m: unknown, k: number) => {
      const id = ref(m, `${where}[${k}]`, "image");
      if (!id) return;
      if (ids.includes(id)) bad(`${where}[${k}]`, `「${id}」가 두 번 나옵니다.`);
      else ids.push(id);
    });
    return ids;
  };

  /** 1개에서 max 개까지의 { } 목록. */
  const blocks = (value: unknown, where: string, max: number, keys: string[]): { raw: Record<string, unknown>; at: string }[] => {
    if (!Array.isArray(value) || value.length === 0 || value.length > max) {
      bad(where, `[ ] 로 감싼 { ${keys.join(", ")} } 목록이고 1개에서 ${max}개까지입니다.`);
      return [];
    }
    return value.flatMap((raw: unknown, i: number) => {
      const at = `${where}[${i}]`;
      if (!isObject(raw)) {
        bad(at, `{ ${keys.join(", ")} } 로 적습니다.`);
        return [];
      }
      onlyKeys(raw, keys, at);
      return [{ raw, at }];
    });
  };

  /** 질문의 버전(지금 것과 지난 기록). */
  const reviewOf = (raw: unknown, where: string): Review | undefined => {
    if (!isObject(raw)) {
      bad(where, `{ ${REVIEW_KEYS.join(", ")} } 로 적습니다.`);
      return undefined;
    }
    onlyKeys(raw, REVIEW_KEYS, where);
    const shape = `[ ] 로 감싼 그림 이름 목록이고 1개에서 ${OPTION_MEDIA_MAX}개까지입니다.`;
    const now = str(raw, "now", where, REVIEW_LIMITS.name) ?? "";
    const pics = pictures(raw.pics, `${where}.pics`, shape);
    // 번호는 적힌 목록의 길이로 본다. 이름 하나가 틀렸다고 번호까지 틀렸다고 하지 않는다.
    const count = Array.isArray(raw.pics) ? raw.pics.length : 0;
    const numbers = (value: unknown, at: string): number[] => {
      if (!Array.isArray(value) || value.length === 0) {
        bad(at, "[ ] 로 감싼 그림 번호 목록이고 1개 이상이어야 합니다.");
        return [];
      }
      value.forEach((n: unknown, i: number) => {
        if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > count) bad(`${at}[${i}]`, `그림 번호 ${JSON.stringify(n)} 이 pics 에 없습니다. 1에서 ${count} 사이의 정수로 적습니다.`);
        else if (value.indexOf(n) !== i) bad(`${at}[${i}]`, `${n} 이 두 번 나옵니다.`);
      });
      return value as number[];
    };
    const fixes = blocks(raw.fixes, `${where}.fixes`, REVIEW_LIMITS.fixes, ["text", "pics"]).map(({ raw: f, at }) => ({
      text: str(f, "text", at, REVIEW_LIMITS.fixText) ?? "",
      pics: numbers(f.pics, `${at}.pics`),
    }));
    const marked = numbers(raw.marked, `${where}.marked`);
    const names = new Set([now]);
    const past = blocks(raw.past, `${where}.past`, REVIEW_LIMITS.past, ["name", "said", "pics"]).map(({ raw: p, at }) => {
      const name = str(p, "name", at, REVIEW_LIMITS.name) ?? "";
      if (name && names.has(name)) bad(`${at}.name`, `「${name}」가 두 번 나옵니다.`);
      names.add(name);
      const said = blocks(p.said, `${at}.said`, REVIEW_LIMITS.said, ["from", "text"]).map(({ raw: q, at: spot }) => ({
        from: str(q, "from", spot, REVIEW_LIMITS.from) ?? "",
        text: str(q, "text", spot, REVIEW_LIMITS.saidText) ?? "",
      }));
      return { name, said, pics: pictures(p.pics, `${at}.pics`, shape) };
    });
    return { now, fixes, marked, pics, past };
  };

  // 항목
  const items: BoardFileItem[] = [];
  const seen = new Set<string>();
  for (const { key, label } of LISTS) {
    const list = input[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      bad(key, `「${label}」는 [ ] 로 감싼 목록이어야 합니다.`);
      continue;
    }
    list.forEach((raw: unknown, i: number) => {
      const where = `${key}[${i}]`;
      if (!isObject(raw)) {
        bad(where, "{ } 로 감싼 한 덩이여야 합니다.");
        return;
      }
      onlyKeys(raw, key === "ask" ? ASK_KEYS : ITEM_KEYS, where);
      const id = str(raw, "id", where, 64);
      if (id !== undefined) {
        if (!ID.test(id)) bad(`${where}.id`, "영문 소문자 · 숫자 · 붙임표(-)만, 64자까지입니다. 한 번 정한 이름은 바꾸지 않습니다(답이 이 이름에 달립니다).");
        else if (seen.has(id)) bad(`${where}.id`, `「${id}」가 두 번 나옵니다. 항목의 이름은 판 전체에서 하나뿐이어야 합니다.`);
        seen.add(id);
      }
      const title = str(raw, "title", where, 120);
      const when = str(raw, "when", where, 40, key !== "ask") ?? "";
      const item: BoardFileItem = { id: id ?? "", kind: key, title: title ?? "", when, order: 0, mediaIds: [] };

      if (key === "ask") {
        item.short = str(raw, "short", where, 60, false);
        item.why = str(raw, "why", where, 400, false);
        item.due = str(raw, "due", where, 40, false);
        item.memoHint = str(raw, "memoHint", where, 100, false);
        if (raw.closed !== undefined) {
          if (typeof raw.closed !== "boolean") bad(`${where}.closed`, "true 또는 false 여야 합니다.");
          else if (raw.closed) item.closed = true;
        }
        const options = raw.options ?? [];
        if (!Array.isArray(options) || options.length > 6) {
          bad(`${where}.options`, "선택지는 [ ] 로 감싼 목록이고 6개까지입니다.");
        } else {
          const labels = new Set<string>();
          let recommended = 0;
          item.options = [];
          options.forEach((o: unknown, j: number) => {
            const at = `${where}.options[${j}]`;
            if (!isObject(o)) {
              bad(at, "{ } 로 감싼 한 덩이여야 합니다.");
              return;
            }
            onlyKeys(o, OPTION_KEYS, at);
            const optLabel = str(o, "label", at, ANSWER_LIMITS.choice);
            if (optLabel !== undefined) {
              if (labels.has(optLabel)) bad(`${at}.label`, `「${optLabel}」가 두 번 나옵니다.`);
              labels.add(optLabel);
            }
            if (o.recommended !== undefined && typeof o.recommended !== "boolean") {
              bad(`${at}.recommended`, "true 또는 false 여야 합니다.");
            }
            if (o.recommended === true) recommended += 1;
            // 그림은 이름 하나 또는 이름 목록. 화면은 선택지 아래에 크게 늘어놓는다.
            const mediaIds: string[] = [];
            if (Array.isArray(o.media)) {
              mediaIds.push(...pictures(o.media, `${at}.media`, `그림 이름 하나, 또는 [ ] 로 감싼 그림 이름 목록(1개에서 ${OPTION_MEDIA_MAX}개까지)이어야 합니다.`));
            } else if (o.media !== undefined) {
              const id2 = ref(o.media, `${at}.media`, "image");
              if (id2) mediaIds.push(id2);
            }
            item.options!.push({
              label: optLabel ?? "",
              desc: str(o, "desc", at, 300, false) ?? "",
              recommended: o.recommended === true,
              ...(mediaIds.length > 0 ? { mediaIds } : {}),
            });
          });
          if (recommended > 1) bad(`${where}.options`, "추천은 한 선택지에만 표시합니다.");
        }
        if (raw.review !== undefined) {
          item.review = reviewOf(raw.review, `${where}.review`);
          if (item.options?.some((o) => o.mediaIds)) bad(`${where}.options`, "review 가 있는 질문의 선택지에는 그림(media)을 적지 않습니다. 그림은 review.pics 에 적습니다.");
        }
      } else {
        item.body = str(raw, "body", where, 2000, false);
        if (raw.files !== undefined) {
          if (!Array.isArray(raw.files) || raw.files.length > MANY.files) {
            bad(`${where}.files`, `[ ] 로 감싼 이름 목록(media 목록의 이름)이고 ${MANY.files}개까지입니다.`);
          } else {
            const ids = raw.files.map((f: unknown, j: number) => ref(f, `${where}.files[${j}]`, "any")).filter((f) => f !== undefined);
            if (new Set(ids).size !== ids.length) bad(`${where}.files`, "같은 이름이 두 번 나옵니다.");
            if (ids.length > 0) item.fileIds = ids;
          }
        }
        if (raw.media !== undefined) {
          if (!Array.isArray(raw.media)) bad(`${where}.media`, "[ ] 로 감싼 그림 이름 목록이어야 합니다.");
          else raw.media.forEach((m: unknown, j: number) => {
            const id2 = ref(m, `${where}.media[${j}]`);
            if (id2) item.mediaIds.push(id2);
          });
        }
        const hasBefore = raw.before !== undefined;
        const hasAfter = raw.after !== undefined;
        if (hasBefore !== hasAfter) bad(where, "고치기 전(before)과 고친 뒤(after)는 둘 다 적거나 둘 다 적지 않습니다.");
        else if (hasBefore) {
          item.before = ref(raw.before, `${where}.before`, "image");
          item.after = ref(raw.after, `${where}.after`, "image");
        }
      }
      items.push(item);
    });
  }
  items.forEach((it, i) => {
    it.order = i + 1;
  });

  // 「보내 주실 것」의 줄들. 질문의 id 나 제출 칸 이름으로 가리킨다. 가리킨 것이 판에 없으면 고객이 그 칸을 볼 수 없으므로 멈춘다.
  const askIds = new Set(items.filter((it) => it.kind === "ask").map((it) => it.id));
  /** 그 이름이 가리키는 것(질문 또는 단계)을 하나로 나타낸 글자. 없으면 undefined. */
  const targetOf = (part: string): string | undefined => {
    if (askIds.has(part)) return `ask:${part}`;
    const i = guide.findIndex((g) => g.submit?.some((f) => f.key === part));
    return i < 0 ? undefined : `guide:${i}`;
  };
  for (const k of submitKeys) if (askIds.has(k)) bad("tasks", `「${k}」가 질문의 id 와 제출 칸 이름에 함께 쓰였습니다. 다르게 적습니다.`);
  const placed = new Set<string>();
  const tasks: TaskRow[] = rows("tasks", TASK_KEYS).map(({ raw, where }) => {
    const row: TaskRow = { title: str(raw, "title", where, 40) ?? "", parts: [] };
    const due = str(raw, "due", where, 20, false);
    if (due !== undefined) {
      if (/^\d{4}-/.test(due) && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || new Date(`${due}T00:00:00Z`).toJSON()?.slice(0, 10) !== due)) {
        bad(`${where}.due`, '날짜는 "2026-12-30" 처럼 있는 날로 적습니다. 날짜가 아니면 짧은 글자로 적습니다("되도록 빨리").');
      } else row.due = due;
    }
    if (raw.after !== undefined) {
      const at = `${where}.after`;
      if (!isObject(raw.after)) bad(at, "{ part, label } 로 적습니다.");
      else {
        onlyKeys(raw.after, ["part", "label"], at);
        const part = str(raw.after, "part", at, 64) ?? "";
        const label = str(raw.after, "label", at, 20) ?? "";
        if (part && !placed.has(targetOf(part) ?? "")) bad(`${at}.part`, `「${part}」가 앞줄의 parts 에 없습니다. 먼저 받을 것을 앞줄에 둡니다.`);
        row.after = { part, label };
      }
    }
    if (!Array.isArray(raw.parts) || raw.parts.length === 0 || raw.parts.length > TASK_LIMITS.parts) {
      bad(`${where}.parts`, `질문의 id 나 제출 칸 이름의 목록이고 1개에서 ${TASK_LIMITS.parts}개까지입니다.`);
    } else {
      raw.parts.forEach((p: unknown, j: number) => {
        const target = typeof p === "string" ? targetOf(p) : undefined;
        if (typeof p !== "string" || !target) return bad(`${where}.parts[${j}]`, `「${String(p)}」라는 질문(ask 의 id)이나 제출 칸(guide 의 submit[].key)이 없습니다.`);
        if (placed.has(target)) return bad(`${where}.parts[${j}]`, `「${p}」가 가리키는 질문이나 단계가 두 번 나옵니다.`);
        placed.add(target);
        row.parts.push(p);
      });
    }
    const body = str(raw, "body", where, 400, false);
    if (body) row.body = body;
    if (row.after && !body) bad(`${where}.body`, "앞 단계를 기다리는 줄에는 그동안 보일 설명을 적습니다.");
    if (raw.link !== undefined) {
      const at = `${where}.link`;
      if (!isObject(raw.link)) bad(at, "{ label, url, done, steps } 로 적습니다.");
      else {
        onlyKeys(raw.link, ["label", "url", "done", "steps"], at);
        const label = str(raw.link, "label", at, 30) ?? "";
        const url = str(raw.link, "url", at, 300) ?? "";
        if (url && !/^https:\/\/[^\s"<>]+$/.test(url)) bad(`${at}.url`, "https:// 로 시작하는 주소여야 합니다.");
        const done = str(raw.link, "done", at, 40, false);
        const fields = guide.filter((_, i) => row.parts.some((p) => targetOf(p) === `guide:${i}`)).flatMap((g) => g.submit ?? []);
        if (done && !fields.some((f) => f.kind === "done" && f.key === done)) bad(`${at}.done`, `이 줄의 단계에 「${done}」라는 다 했습니다(done) 칸이 없습니다.`);
        // 화면 캡처로 따라 하는 안내. 단계마다 한 문장과 그림 하나.
        const steps: LinkStep[] = [];
        if (raw.link.steps !== undefined) {
          const list = raw.link.steps;
          if (!Array.isArray(list) || list.length === 0 || list.length > TASK_LIMITS.steps) {
            bad(`${at}.steps`, `[ ] 로 감싼 { text, media } 목록이고 1개에서 ${TASK_LIMITS.steps}개까지입니다.`);
          } else {
            list.forEach((s: unknown, j: number) => {
              const spot = `${at}.steps[${j}]`;
              if (!isObject(s)) return bad(spot, "{ text, media } 로 적습니다.");
              onlyKeys(s, ["text", "media"], spot);
              const text = str(s, "text", spot, TASK_LIMITS.stepText);
              const pic = ref(s.media, `${spot}.media`, "image");
              if (text && pic) steps.push({ text, media: pic });
            });
          }
        }
        row.link = { label, url, ...(done ? { done } : {}), ...(steps.length > 0 ? { steps } : {}) };
      }
    }
    return row;
  });
  const tasksNote = str(input, "tasksNote", "board.json", 100, false);

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    board: {
      projectId: projectId!,
      headline: headline!,
      week: week!,
      weeksTotal: weeksTotal!,
      ...(nextUpdate ? { nextUpdate } : {}),
      ...(deliveryDue ? { deliveryDue } : {}),
      ...(guide.length > 0 ? { guide } : {}),
      ...(stages.length > 0 ? { stages } : {}),
      ...(tasks.length > 0 ? { tasks } : {}),
      ...(tasksNote ? { tasksNote } : {}),
      ...(input.faq !== undefined ? { hasOldFaq: true as const } : {}),
      items,
      media,
    },
  };
}

/** board.json 의 글자를 읽어 확인한다. JSON 문법이 틀린 것도 한국어로 알려 준다. */
export function parseBoardFile(text: string): BoardFileResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      errors: [`board.json: JSON 문법이 틀렸습니다(${err instanceof Error ? err.message : String(err)}). 쉼표 · 따옴표 · 괄호를 확인하세요.`],
    };
  }
  return validateBoardFile(json);
}
