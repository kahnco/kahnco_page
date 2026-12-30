// 판 올리기 — 프로젝트 폴더(board.json + media/)를 읽어 현황판에 반영한다.
//
// 쓰는 법
//   yarn board:publish <프로젝트 폴더>            예: yarn board:publish board/examples/motungi-order-app
//   yarn board:publish <프로젝트 폴더> --dry-run  무엇이 바뀌는지만 보여 주고 아무것도 쓰지 않는다
//
// 지금은 에뮬레이터 전용이다(emulator.ts 의 잠금 장치). demo- 프로젝트가 아니거나, 내 컴퓨터 주소가 아니거나,
// 실제 서버 자격이 걸려 있거나, 에뮬레이터가 답하지 않으면 아무 요청도 보내지 않고 멈춘다.
//
// 하는 일
//   1) board.json 을 확인한다(board-file.ts). 틀린 곳을 전부 한국어로 알려 주고 멈춘다.
//   2) media/ 의 파일을 확인한다(media-file.ts): 종류, 크기 한도, 이름과 내용이 맞는지. 그림은 부가 정보를 지운다.
//   3) 프로젝트 문서의 「판의 내용」만 고친다: headline, week, weeksTotal, askOpen, updatedAt, nextUpdate, deliveryDue, guide, stages, tasks, tasksNote, uploadKeys, submitKeys.
//      예전 판이 남긴 faq 는 지운다(「자주 묻는 질문」은 모든 프로젝트가 같아서 화면 app/faq.ts 에 들어 있다).
//   4) 항목(items) · 그림 정보(media)를 이름(id) 그대로 다시 쓴다. 파일에서 빠진 것은 지운다. 그림 파일을 올린다.
// 여러 번 돌려도 결과가 같다(이름이 같으면 같은 문서를 덮어쓴다). 내용이 같은 파일은 다시 올리지 않는다.
//
// 절대 건드리지 않는 것: 답(answers), 열람 기록(events), 볼 수 있는 사람(memberEmails), 고객사 · 이름 · 상태.
// 답은 읽기만 한다(「확인해 주실 것 N건」을 세고, 답이 달린 질문을 지우지 않으려고).
// 프로젝트는 만들지 않는다. 관리 화면에서 먼저 만든다.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mediaFilePath, projectPath, SUBCOLLECTIONS, type GuideStep } from "../model.ts";
import { parseBoardFile, type BoardFile, type BoardFileMedia } from "./board-file.ts";
import {
  assertEmulatorsRunning,
  assertStorageRunning,
  deleteDocument,
  deleteFile,
  getDocumentFields,
  listDocuments,
  patchDocument,
  readTarget,
  setDocument,
  stringOf,
  uploadFileIfChanged,
  type EmulatorTarget,
  type Plain,
} from "./emulator.ts";
import { checkMedia, extensionOf, type CheckedMedia } from "./media-file.ts";

type Doc = { [key: string]: Plain | undefined };

/** 올리기가 쓰는 저장소. 실제 구현은 에뮬레이터(emulatorStore), 단위 시험은 메모리 안의 가짜. */
export interface PublishStore {
  /** 프로젝트 문서가 있으면 이름을, 없거나 지운 프로젝트(deletedAt 이 있음)면 null. */
  projectTitle(projectId: string): Promise<string | null>;
  /** 지금 있는 항목의 이름들. */
  itemIds(projectId: string): Promise<string[]>;
  /** 지금 있는 그림 정보: 이름과 파일 경로들. */
  mediaDocs(projectId: string): Promise<{ id: string; paths: string[] }[]>;
  /** 답이 하나라도 달린 항목의 이름들. 읽기만 한다. */
  answeredItemIds(projectId: string): Promise<string[]>;
  patchProject(projectId: string, data: Doc): Promise<void>;
  setDoc(path: string, data: Doc): Promise<void>;
  deleteDoc(path: string): Promise<void>;
  /** 파일을 올린다. 같은 내용이 이미 있어 올리지 않았으면 false. */
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<boolean>;
  deleteFile(path: string): Promise<void>;
}

/** 프로젝트 문서에서 올리기가 고칠 수 있는 필드. faq 는 언제나 지우기만 한다. 이 밖의 것(memberEmails, clientId, title, state …)은 쓰지 않는다. */
export const PROJECT_FIELDS = ["headline", "week", "weeksTotal", "askOpen", "updatedAt", "nextUpdate", "deliveryDue", "guide", "stages", "tasks", "tasksNote", "uploadKeys", "submitKeys", "faq"] as const;

export interface PublishPlan {
  projectId: string;
  project: Doc;
  setDocs: { path: string; data: Doc }[];
  deleteDocs: string[];
  uploads: { path: string; bytes: Uint8Array; contentType: string }[];
  deleteFiles: string[];
  summary: {
    items: number;
    itemsNew: number;
    itemsRemoved: number;
    media: number;
    mediaRemoved: number;
    /** 첨부(pdf · 그 밖의 파일)의 이름과 크기. 엉뚱한 파일을 올리지 않게 하나씩 보여 준다. */
    attached: { name: string; bytes: number }[];
    guide: number;
    /** 고객이 파일을 올릴 수 있는 칸 수. */
    uploadSteps: number;
    /** 고객이 글 · 다 했습니다를 보낼 수 있는 칸 수. */
    submitFields: number;
    /** 단계 줄의 칸 수와 지금 단계의 이름. 줄이 없으면 0 과 빈 글자. */
    stages: number;
    stageNow: string;
    /** 「보내 주실 것」의 줄 제목들. 적지 않은 판이면 빈 목록. */
    tasks: string[];
    /** 파일에 예전 faq 가 남아 있어 올리지 않고 뺐는가. */
    oldFaq: boolean;
    bytes: number;
    stripped: number;
    /** 아직 답이 없는 질문 수. 프로젝트 문서의 askOpen 이 된다. */
    askOpen: number;
  };
}

export interface Existing {
  itemIds: string[];
  media: { id: string; paths: string[] }[];
  answeredItemIds: string[];
}

/** 올리기가 써도 되는 경로인가. 답 · 열람 기록 · 다른 프로젝트 · 프로젝트 문서 자체는 아니다. */
export function assertWritablePath(projectId: string, path: string): void {
  const base = `${projectPath(projectId)}/`;
  const rest = path.startsWith(base) ? path.slice(base.length).split("/") : [];
  const ok = rest.length === 2 && (rest[0] === SUBCOLLECTIONS.items || rest[0] === SUBCOLLECTIONS.media) && rest[1] !== "";
  if (!ok) throw new Error(`거절: 올리기는 「${path}」를 쓰지 않습니다. 쓰는 곳은 이 프로젝트의 items 와 media 뿐입니다.`);
}

function storageName(m: BoardFileMedia, file: string, poster = false): string {
  return `${m.id}${poster ? ".poster" : ""}.${extensionOf(file)}`;
}

/**
 * 무엇을 쓰고 지울지 정한다. 아무것도 쓰지 않는다(순수 계산).
 * files 는 media/ 폴더의 파일 이름 → 확인을 마친 내용.
 */
export function planPublish(board: BoardFile, files: ReadonlyMap<string, CheckedMedia>, existing: Existing, now: Date): PublishPlan {
  const pid = board.projectId;
  const problems: string[] = [];
  const setDocs: PublishPlan["setDocs"] = [];
  const uploads: PublishPlan["uploads"] = [];
  let bytes = 0;
  let stripped = 0;

  const need = (file: string, where: string): CheckedMedia | undefined => {
    const hit = files.get(file);
    if (!hit) problems.push(`${where}: media 폴더에 「${file}」 파일이 없습니다.`);
    return hit;
  };

  const keptFiles = new Set<string>();
  for (const m of board.media) {
    const main = need(m.file, `media.${m.id}.file`);
    const poster = m.poster ? need(m.poster, `media.${m.id}.poster`) : undefined;
    if (!main || (m.poster && !poster)) continue;
    if (main.kind !== m.kind) {
      problems.push(`media.${m.id}.file: 파일의 종류가 이름과 다릅니다.`);
      continue;
    }
    const path = mediaFilePath(pid, storageName(m, m.file));
    const posterPath = m.poster ? mediaFilePath(pid, storageName(m, m.poster, true)) : undefined;
    uploads.push({ path, bytes: main.bytes, contentType: main.contentType });
    keptFiles.add(path);
    bytes += main.bytes.length;
    stripped += main.stripped;
    if (poster && posterPath) {
      uploads.push({ path: posterPath, bytes: poster.bytes, contentType: poster.contentType });
      keptFiles.add(posterPath);
      bytes += poster.bytes.length;
      stripped += poster.stripped;
    }
    setDocs.push({
      path: `${projectPath(pid)}/${SUBCOLLECTIONS.media}/${m.id}`,
      data: {
        path,
        type: m.kind,
        w: m.kind === "video" ? m.w : main.w,
        h: m.kind === "video" ? m.h : main.h,
        caption: m.caption,
        name: m.name,
        size: m.name === undefined ? undefined : main.bytes.length,
        seconds: m.seconds,
        poster: posterPath,
      },
    });
  }

  for (const it of board.items) {
    setDocs.push({
      path: `${projectPath(pid)}/${SUBCOLLECTIONS.items}/${it.id}`,
      data: {
        kind: it.kind,
        title: it.title,
        body: it.body ?? "",
        when: it.when,
        order: it.order,
        mediaIds: it.mediaIds,
        fileIds: it.fileIds,
        before: it.before,
        after: it.after,
        why: it.why,
        options: it.options,
        due: it.due,
        short: it.short,
        memoHint: it.memoHint,
        closed: it.closed,
        review: it.review && {
          ...it.review,
          fixes: it.review.fixes.map((f) => ({ ...f })),
          past: it.review.past.map((p) => ({ ...p, said: p.said.map((s) => ({ ...s })) })),
        },
      },
    });
  }

  const itemIds = new Set(board.items.map((it) => it.id));
  const mediaIds = new Set(board.media.map((m) => m.id));
  const answered = new Set(existing.answeredItemIds);
  const removedItems = existing.itemIds.filter((id) => !itemIds.has(id));
  for (const id of removedItems) {
    if (answered.has(id)) {
      problems.push(
        `「${id}」: 답이 달린 질문은 판에서 지울 수 없습니다(기록에서 질문의 이름이 사라집니다). board.json 의 ask 에 그대로 두고 "closed": true 를 적으세요.`,
      );
    }
  }
  const removedMedia = existing.media.filter((m) => !mediaIds.has(m.id));
  // 지울 파일: 사라진 그림의 파일, 그리고 이름은 같은데 파일 종류가 바뀌어 경로가 달라진 예전 파일.
  const deleteFiles = existing.media.flatMap((m) => m.paths).filter((p) => !keptFiles.has(p));

  if (problems.length > 0) throw new PublishProblems(problems);

  const askOpen = board.items.filter((it) => it.kind === "ask" && !it.closed && !answered.has(it.id)).length;
  const deleteDocs = [
    ...removedItems.map((id) => `${projectPath(pid)}/${SUBCOLLECTIONS.items}/${id}`),
    ...removedMedia.map((m) => `${projectPath(pid)}/${SUBCOLLECTIONS.media}/${m.id}`),
  ];
  for (const d of setDocs) assertWritablePath(pid, d.path);
  for (const p of deleteDocs) assertWritablePath(pid, p);
  const prefix = mediaFilePath(pid, "");
  for (const p of [...uploads.map((u) => u.path), ...deleteFiles]) {
    if (!p.startsWith(prefix) || p.slice(prefix.length).includes("/")) {
      throw new Error(`거절: 올리기는 이 프로젝트의 그림 폴더 밖의 파일 「${p}」를 건드리지 않습니다.`);
    }
  }

  return {
    projectId: pid,
    project: {
      headline: board.headline,
      week: board.week,
      weeksTotal: board.weeksTotal,
      askOpen,
      updatedAt: now,
      nextUpdate: board.nextUpdate,
      deliveryDue: board.deliveryDue,
      guide: board.guide?.map(({ list, ...step }) => (list ? { ...step, list: { ...list } } : step)),
      stages: board.stages?.map((s) => ({ ...s })),
      // 「보내 주실 것」의 줄들. 적지 않은 판을 올리면 지운다(질문과 절차가 하나씩 한 줄이 된다).
      tasks: board.tasks?.map(({ after, link, ...t }) => ({ ...t, ...(after ? { after: { ...after } } : {}), ...(link ? { link: { ...link } } : {}) })),
      tasksNote: board.tasksNote,
      // 고객이 파일을 올릴 수 있는 단계. 규칙이 이 목록을 본다. 없으면 지운다(그 뒤로는 아무 단계에도 올리지 못한다. 이미 올라온 파일과 정보는 그대로).
      uploadKeys: uploadKeysOf(board.guide),
      // 고객이 글 · 다 했습니다를 보낼 수 있는 칸. 없으면 지운다(이미 받은 것은 그대로).
      submitKeys: submitKeysOf(board.guide),
      faq: undefined, // 예전 판이 남긴 값을 지운다
    },
    setDocs,
    deleteDocs,
    uploads,
    deleteFiles,
    summary: {
      items: board.items.length,
      itemsNew: board.items.filter((it) => !existing.itemIds.includes(it.id)).length,
      itemsRemoved: removedItems.length,
      media: board.media.length,
      mediaRemoved: removedMedia.length,
      attached: board.media.flatMap((m) => (m.name === undefined ? [] : [{ name: m.name, bytes: files.get(m.file)?.bytes.length ?? 0 }])),
      guide: board.guide?.length ?? 0,
      uploadSteps: uploadKeysOf(board.guide)?.length ?? 0,
      submitFields: submitKeysOf(board.guide)?.length ?? 0,
      stages: board.stages?.length ?? 0,
      stageNow: board.stages?.find((s) => s.now)?.title ?? "",
      tasks: board.tasks?.map((t) => t.title) ?? [],
      oldFaq: board.hasOldFaq === true,
      bytes,
      stripped,
      askOpen,
    },
  };
}

/** 절차의 파일 칸 이름들. 하나도 없으면 undefined(프로젝트 문서에서 지운다). */
export function uploadKeysOf(guide: readonly GuideStep[] | undefined): string[] | undefined {
  const keys = (guide ?? []).flatMap((g) => (g.submit ?? []).flatMap((f) => (f.kind === "file" ? [f.key] : [])));
  return keys.length > 0 ? keys : undefined;
}

/** 절차의 글 · 다 했습니다 칸 이름들. 하나도 없으면 undefined(프로젝트 문서에서 지운다). */
export function submitKeysOf(guide: readonly GuideStep[] | undefined): string[] | undefined {
  const keys = (guide ?? []).flatMap((g) => (g.submit ?? []).flatMap((f) => (f.kind === "file" ? [] : [f.key])));
  return keys.length > 0 ? keys : undefined;
}

/** 올리기 전에 찾은 문제들. 하나라도 있으면 아무것도 쓰지 않는다. */
export class PublishProblems extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.problems = problems;
  }
}

export async function readExisting(store: PublishStore, projectId: string): Promise<Existing> {
  return {
    itemIds: await store.itemIds(projectId),
    media: await store.mediaDocs(projectId),
    answeredItemIds: await store.answeredItemIds(projectId),
  };
}

/** 정한 대로 쓴다. 파일 → 그림 정보 · 항목 → 지울 것 → 프로젝트 문서 순서(중간에 멈춰도 화면이 없는 파일을 가리키지 않게). */
export async function applyPlan(store: PublishStore, plan: PublishPlan): Promise<{ uploaded: number }> {
  let uploaded = 0;
  // 바뀌지 않은 파일은 다시 올리지 않는다.
  for (const u of plan.uploads) if (await store.upload(u.path, u.bytes, u.contentType)) uploaded += 1;
  for (const d of plan.setDocs) await store.setDoc(d.path, d.data);
  for (const p of plan.deleteDocs) await store.deleteDoc(p);
  for (const p of plan.deleteFiles) await store.deleteFile(p);
  const project: Doc = {};
  for (const k of PROJECT_FIELDS) project[k] = plan.project[k];
  await store.patchProject(plan.projectId, project);
  return { uploaded };
}

/** 확인을 마친 판을 올린다. dryRun 이면 계획만 세우고 쓰지 않는다. */
export async function publishBoard(
  store: PublishStore,
  board: BoardFile,
  files: ReadonlyMap<string, CheckedMedia>,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<{ title: string; plan: PublishPlan; uploaded: number }> {
  const title = await store.projectTitle(board.projectId);
  if (title === null) {
    throw new PublishProblems([
      `프로젝트 「${board.projectId}」가 없습니다(관리 화면에서 지운 프로젝트도 없는 것으로 봅니다). 올리기는 프로젝트를 만들지 않습니다. 관리 화면에서 먼저 만들고 그 번호를 board.json 의 projectId 에 적으세요.`,
    ]);
  }
  const plan = planPublish(board, files, await readExisting(store, board.projectId), options.now ?? new Date());
  const { uploaded } = options.dryRun ? { uploaded: 0 } : await applyPlan(store, plan);
  return { title, plan, uploaded };
}

/** 프로젝트 폴더를 읽는다: board.json 확인 + media/ 의 파일 확인. 문제가 있으면 PublishProblems. */
export function readProjectDir(dir: string): { board: BoardFile; files: Map<string, CheckedMedia> } {
  let text: string;
  try {
    text = readFileSync(resolve(dir, "board.json"), "utf8");
  } catch {
    throw new PublishProblems([`「${dir}」에 board.json 이 없습니다. 프로젝트 폴더(board.json 과 media 폴더가 든 곳)를 적어 주세요.`]);
  }
  const parsed = parseBoardFile(text);
  if (!parsed.ok) throw new PublishProblems(parsed.errors);

  const problems: string[] = [];
  const files = new Map<string, CheckedMedia>();
  const mediaDir = resolve(dir, "media");
  let names: string[] = [];
  try {
    names = readdirSync(mediaDir).filter((n) => !n.startsWith(".") && statSync(resolve(mediaDir, n)).isFile());
  } catch {
    if (parsed.board.media.length > 0) problems.push(`「${dir}」에 media 폴더가 없습니다.`);
  }
  // board.json 이 가리키는 파일만 살핀다. 폴더에 남아 있는 다른 파일은 올리지 않는다.
  const wanted = new Set(parsed.board.media.flatMap((m) => (m.poster ? [m.file, m.poster] : [m.file])));
  for (const name of names) {
    if (!wanted.has(name)) continue;
    try {
      files.set(name, checkMedia(name, readFileSync(resolve(mediaDir, name))));
    } catch (err) {
      problems.push(`media/${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (problems.length > 0) throw new PublishProblems(problems);
  return { board: parsed.board, files };
}

/** 에뮬레이터에 붙는 저장소. 요청마다 잠금 장치를 거친다(emulator.ts). */
export function emulatorStore(target: EmulatorTarget): PublishStore {
  const sub = (pid: string, name: string) => `${projectPath(pid)}/${name}`;
  return {
    async projectTitle(pid) {
      const fields = await getDocumentFields(target, projectPath(pid));
      // 지운 프로젝트(지움 표시가 붙은 것)는 없는 것으로 친다. 지운 프로젝트에는 올리지 않는다.
      return fields && !("deletedAt" in fields) ? (stringOf(fields.title) ?? "") : null;
    },
    async itemIds(pid) {
      return (await listDocuments(target, sub(pid, SUBCOLLECTIONS.items))).map((d) => d.id);
    },
    async mediaDocs(pid) {
      return (await listDocuments(target, sub(pid, SUBCOLLECTIONS.media))).map((d) => ({
        id: d.id,
        paths: [stringOf(d.fields.path), stringOf(d.fields.poster)].filter((p): p is string => Boolean(p)),
      }));
    },
    async answeredItemIds(pid) {
      const ids = (await listDocuments(target, sub(pid, SUBCOLLECTIONS.answers))).map((d) => stringOf(d.fields.itemId));
      return [...new Set(ids.filter((id): id is string => Boolean(id)))];
    },
    patchProject: (pid, data) => patchDocument(target, projectPath(pid), data),
    setDoc: (path, data) => setDocument(target, path, data),
    deleteDoc: (path) => deleteDocument(target, path),
    upload: (path, bytes, contentType) => uploadFileIfChanged(target, path, bytes, contentType),
    deleteFile: (path) => deleteFile(target, path),
  };
}

/** 프로젝트 폴더 하나를 에뮬레이터에 올린다. 에뮬레이터가 아니면 여기서 멈춘다. */
export async function publishDir(
  target: EmulatorTarget,
  dir: string,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<{ title: string; plan: PublishPlan; uploaded: number }> {
  await assertEmulatorsRunning(target);
  await assertStorageRunning(target);
  const { board, files } = readProjectDir(dir);
  return publishBoard(emulatorStore(target), board, files, options);
}

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export function summaryLines(title: string, plan: PublishPlan, dryRun: boolean, uploaded = 0): string[] {
  const s = plan.summary;
  return [
    `${title} (${plan.projectId}) ${dryRun ? "— 올리면 이렇게 됩니다(아무것도 쓰지 않았습니다)" : "에 올렸습니다"}`,
    `  항목 ${s.items}개 (새로 ${s.itemsNew} · 다시 씀 ${s.items - s.itemsNew} · 지움 ${s.itemsRemoved})`,
    `  그림 · 영상 · 첨부 ${s.media}개 (파일 ${plan.uploads.length}개 ${size(s.bytes)}${dryRun ? "" : ` 가운데 바뀐 ${uploaded}개를 올림`}, 지운 부가 정보 ${s.stripped}바이트, 지움 ${s.mediaRemoved})`,
    ...s.attached.map((a) => `    첨부 ${a.name} (${size(a.bytes)})`),
    s.stages > 0 ? `  단계 줄 ${s.stages}칸 (지금: ${s.stageNow})` : "  단계 줄 없음",
    `  진행해 주실 절차 ${s.guide}단계${s.uploadSteps + s.submitFields > 0 ? ` (제출 칸: 파일 ${s.uploadSteps}개 · 글 · 다 했습니다 ${s.submitFields}개)` : ""}`,
    s.tasks.length > 0 ? `  보내 주실 것 ${s.tasks.length}줄: ${s.tasks.join(" / ")}` : "  보내 주실 것의 묶음(tasks)이 없습니다. 질문과 절차가 하나씩 한 줄로 보입니다",
    ...(s.oldFaq ? ["  board.json 의 faq 는 올리지 않습니다. 자주 묻는 질문은 모든 프로젝트가 같은 글을 봅니다. 파일에서 빼 주세요."] : []),
    `  확인해 주실 것 ${s.askOpen}건이 답을 기다립니다`,
    "  건드리지 않은 것: 답, 열람 기록, 볼 수 있는 사람",
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const dir = args.find((a) => !a.startsWith("--"));
  const work = dir
    ? publishDir(readTarget(), dir, { dryRun })
    : Promise.reject(new Error("쓰는 법: yarn board:publish <프로젝트 폴더> [--dry-run]"));
  work.then(
    ({ title, plan, uploaded }) => {
      for (const line of summaryLines(title, plan, dryRun, uploaded)) console.log(line);
    },
    (err: unknown) => {
      if (err instanceof PublishProblems) {
        console.error(`올리지 않았습니다. 고칠 곳 ${err.problems.length}군데:`);
        for (const p of err.problems) console.error(`  - ${p}`);
      } else {
        console.error(err instanceof Error ? err.message : err);
      }
      process.exit(1);
    },
  );
}
