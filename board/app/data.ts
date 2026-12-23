import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  where,
  type DocumentData,
} from "firebase/firestore/lite";
import { COLLECTIONS, emailKey, isDeletedProject, mediaFilePath, optionMediaIds, SUBCOLLECTIONS, type EventType, type GuideStep, type Stage, type ItemKind, type MediaType, type ProjectState } from "../model";
import { freshAt, needsRecount, unansweredCount, type AnswerView } from "./answers";
import { db } from "./firebase";
import { fileKeys, sendKeys, toGuide } from "./guide";
import { loadSubmissions } from "./sendSubmission";
import { loadUploads } from "./sendUpload";
import { toStages } from "./stages";
import type { SubmissionView } from "./submissions";
import type { UploadView } from "./uploads";
import { projectListQuery } from "./queries";

// 화면이 쓰는 모양. Firestore 의 값을 그대로 들고 다니지 않는다.

export interface PersonView {
  /** 등록된 이메일(소문자). 사람 문서의 번호이기도 하다. */
  email: string;
  name: string;
  clientId: string;
  /** 고객사 이름. 고객사 문서는 화면에서 읽지 못하므로 사람 문서에 함께 적어 둔 값. */
  clientName?: string;
}

export interface ProjectView {
  id: string;
  clientId: string;
  title: string;
  state: ProjectState;
  headline: string;
  week: number;
  weeksTotal: number;
  askOpen: number;
  /** 밀리초. */
  updatedAt: number;
  deliveredAt: Date | null;
  /** 「일정」의 날짜 글자. 없으면 그 줄을 그리지 않는다. */
  nextUpdate?: string;
  deliveryDue?: string;
}

export interface ItemView {
  id: string;
  kind: ItemKind;
  title: string;
  when: string;
  order: number;
  /** 줄을 누르면 펼쳐지는 상세 글. 없으면 빈 글자. */
  body: string;
  mediaIds: string[];
  /** 펼치면 보이는 첨부(mediaId). */
  fileIds: string[];
  before?: string;
  after?: string;
  why?: string;
  options: OptionView[];
  due?: string;
  short?: string;
  memoHint?: string;
  closed: boolean;
}

export interface OptionView {
  label: string;
  desc: string;
  recommended: boolean;
  /** 선택지 아래에 크게 보이는 그림들(차례대로). 없으면 빈 목록. */
  mediaIds: string[];
}

export interface MediaView {
  id: string;
  type: MediaType;
  caption: string;
  /** 첨부(pdf · file)일 때 보이는 이름이자 내려받는 이름. 적힌 이름이 없으면 저장된 파일 이름. */
  name: string;
  /** 첨부의 크기(바이트). 모르면 0. */
  size: number;
  seconds?: number;
  /** Storage 경로. 이 프로젝트의 그림 폴더 안의 것만 받는다. */
  path: string;
  w: number;
  h: number;
  /** 영상일 때 누르기 전에 보이는 멈춘 그림의 경로. */
  poster?: string;
}

export interface BoardView {
  project: ProjectView;
  items: ItemView[];
  media: Record<string, MediaView>;
  /** 받은 답 전부, 보낸 순서대로. */
  answers: AnswerView[];
  /** 「진행해 주실 절차」. 프로젝트 문서에 들어 있다. 없으면 빈 목록. */
  guide: GuideStep[];
  /** 맨 위의 단계 줄. 없으면 빈 목록. */
  stages: Stage[];
  /** 고객이 올린 파일. 절차에 파일 받는 단계가 없으면 읽지 않고 빈 목록. */
  uploads: UploadView[];
  /** 고객이 보낸 글 · 다 했습니다. 절차에 그런 칸이 없으면 읽지 않고 빈 목록. */
  submissions: SubmissionView[];
}

function millis(value: unknown): number {
  return value && typeof (value as { toMillis?: unknown }).toMillis === "function"
    ? (value as { toMillis: () => number }).toMillis()
    : 0;
}

/** 비어 있지 않은 글자만. */
function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** 이 프로젝트의 그림 폴더 안에 있는 파일 경로만 받는다. 다른 곳을 가리키면 버린다. */
function ownMediaPath(projectId: string, value: unknown): string | undefined {
  const prefix = mediaFilePath(projectId, "");
  if (typeof value !== "string" || !value.startsWith(prefix)) return undefined;
  const name = value.slice(prefix.length);
  return name !== "" && !name.includes("/") ? value : undefined;
}

function toProject(id: string, d: DocumentData): ProjectView {
  const delivered = millis(d.deliveredAt);
  return {
    id,
    clientId: String(d.clientId ?? ""),
    title: String(d.title ?? ""),
    state: d.state === "끝남" ? "끝남" : "진행 중",
    headline: String(d.headline ?? ""),
    week: Number(d.week ?? 0),
    weeksTotal: Number(d.weeksTotal ?? 0),
    askOpen: Number(d.askOpen ?? 0),
    updatedAt: millis(d.updatedAt),
    deliveredAt: delivered ? new Date(delivered) : null,
    nextUpdate: text(d.nextUpdate),
    deliveryDue: text(d.deliveryDue),
  };
}

/**
 * 로그인한 사람의 등록 문서. 등록되지 않았거나 꺼 둔 사람이면 null.
 * 문서 번호는 이메일(소문자)이다. 규칙상 이메일 인증을 마친 본인만 자기 문서 하나를 읽을 수 있다.
 */
export async function loadPerson(email: string): Promise<PersonView | null> {
  const key = emailKey(email);
  if (key === "") return null;
  const snap = await getDoc(doc(db, COLLECTIONS.people, key));
  if (!snap.exists()) return null;
  const d = snap.data();
  if (d.active !== true || typeof d.clientId !== "string" || d.clientId === "") return null;
  return {
    email: key,
    name: String(d.name ?? ""),
    clientId: d.clientId,
    clientName: typeof d.clientName === "string" && d.clientName ? d.clientName : undefined,
  };
}

/**
 * 내 프로젝트 목록. 조건 두 개를 단 질의로만 묻는다(queries.ts).
 * 「확인해 주실 것 N건」은 답을 보고 다시 센다(프로젝트 문서의 askOpen 은 판을 올릴 때의 값이라, 그 뒤에 온 답이 빠져 있다).
 */
export async function loadProjects(person: PersonView): Promise<ProjectView[]> {
  const snap = await getDocs(projectListQuery(db, person.email, person.clientId));
  const projects = snap.docs.map((d) => toProject(d.id, d.data()));
  return Promise.all(projects.map(async (p) => (needsRecount(p) ? { ...p, askOpen: await loadOpenCount(p.id, p.askOpen) } : p)));
}

/**
 * 아직 아무도 답하지 않은 질문의 수를 서버의 자료로 센다. 현황판의 「결정해 주실 사항 N건」과 같은 셈이다(answers.ts 의 unansweredCount).
 * 읽는 것: 그 프로젝트의 질문(ask) 항목 + 답 전부. 질의는 둘이고 둘 다 이 프로젝트 아래다.
 * 읽지 못하면 프로젝트 문서의 값(fallback)을 그대로 쓴다. 목록이 이것 때문에 막히지 않게 한다.
 */
async function loadOpenCount(projectId: string, fallback: number): Promise<number> {
  const ref = doc(db, COLLECTIONS.projects, projectId);
  try {
    const [asks, answers] = await Promise.all([
      getDocs(query(collection(ref, SUBCOLLECTIONS.items), where("kind", "==", "ask"))),
      getDocs(collection(ref, SUBCOLLECTIONS.answers)),
    ]);
    return unansweredCount(
      asks.docs.map((d) => ({ id: d.id, kind: "ask" as const, title: "", closed: d.data().closed === true })),
      answers.docs.map((d) => ({ id: d.id, itemId: String(d.data().itemId ?? ""), choice: "", memo: "", byName: "", byEmail: "", at: 0 })),
    );
  } catch {
    return fallback;
  }
}

/** 「없음」과 「볼 수 없음」은 서버가 똑같이 거절한다. 화면도 구분하지 않는다. */
export function isDenied(err: unknown): boolean {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  return code === "permission-denied" || code === "not-found";
}

/**
 * 현황판 하나. 볼 수 없으면 null.
 * 읽는 것: 프로젝트 문서 1 + 항목 전부 + 그림 정보 전부 + 답 전부(+ 절차에 파일 칸이 있으면 올라온 파일의 정보 전부, 글 · 다 했습니다 칸이 있으면 보낸 것 전부). 질의는 넷(많으면 여섯)이고 전부 이 프로젝트 아래다
 * (여러 프로젝트를 한 번에 읽는 질의는 쓰지 않는다. 규칙이 거절한다).
 * 「확인해 주실 것 N건」은 항목과 답으로 화면에서 센다. 그래서 답을 읽는 만큼(답 1개 = 읽기 1건) 더 든다.
 * 그림 파일 자체는 여기서 받지 않는다. 화면에 보일 때 하나씩 받는다(media.ts).
 */
export async function loadBoard(projectId: string): Promise<BoardView | null> {
  const ref = doc(db, COLLECTIONS.projects, projectId);
  try {
    const snap = await getDoc(ref);
    // 지운 프로젝트는 없는 것과 같다(고객에게는 규칙이 거절하고, 관리자에게는 여기서 거른다).
    if (!snap.exists() || isDeletedProject(snap.data())) return null;
    const guide = toGuide(snap.data().guide);
    const [itemsSnap, mediaSnap, answersSnap, uploads, submissions] = await Promise.all([
      getDocs(query(collection(ref, SUBCOLLECTIONS.items), orderBy("order"))),
      getDocs(collection(ref, SUBCOLLECTIONS.media)),
      getDocs(query(collection(ref, SUBCOLLECTIONS.answers), orderBy("at"))),
      guide.some((s) => fileKeys(s).length > 0) ? loadUploads(projectId) : Promise.resolve([]),
      guide.some((s) => sendKeys(s).length > 0) ? loadSubmissions(projectId) : Promise.resolve([]),
    ]);
    const items: ItemView[] = itemsSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        kind: v.kind as ItemKind,
        title: String(v.title ?? ""),
        when: String(v.when ?? ""),
        order: Number(v.order ?? 0),
        body: String(v.body ?? "").trim(),
        mediaIds: Array.isArray(v.mediaIds) ? v.mediaIds.map(String) : [],
        fileIds: Array.isArray(v.fileIds) ? v.fileIds.map(String) : [],
        before: text(v.before),
        after: text(v.after),
        why: text(v.why),
        options: Array.isArray(v.options)
          ? v.options
              .filter((o: unknown) => typeof (o as { label?: unknown } | null)?.label === "string")
              .map((o: DocumentData) => ({
                label: String(o.label),
                desc: String(o.desc ?? ""),
                recommended: o.recommended === true,
                mediaIds: optionMediaIds(o),
              }))
          : [],
        due: text(v.due),
        short: text(v.short),
        memoHint: text(v.memoHint),
        closed: v.closed === true,
      };
    });
    const media: Record<string, MediaView> = {};
    for (const d of mediaSnap.docs) {
      const v = d.data();
      const path = ownMediaPath(projectId, v.path);
      if (!path) continue;
      media[d.id] = {
        id: d.id,
        type: v.type === "video" || v.type === "pdf" || v.type === "file" ? v.type : "image",
        caption: String(v.caption ?? ""),
        name: text(v.name) ?? path.slice(path.lastIndexOf("/") + 1),
        size: Number(v.size) > 0 ? Number(v.size) : 0,
        seconds: typeof v.seconds === "number" ? v.seconds : undefined,
        path,
        w: Number(v.w) > 0 ? Number(v.w) : 0,
        h: Number(v.h) > 0 ? Number(v.h) : 0,
        poster: ownMediaPath(projectId, v.poster),
      };
    }
    const answers: AnswerView[] = answersSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        itemId: String(v.itemId ?? ""),
        choice: String(v.choice ?? ""),
        memo: String(v.memo ?? ""),
        byName: String(v.byName ?? ""),
        byEmail: String(v.byEmail ?? ""),
        at: millis(v.at),
      };
    });
    const d = snap.data();
    return { project: toProject(snap.id, d), items, media, answers, guide, stages: toStages(d.stages), uploads, submissions };
  } catch (err) {
    if (isDenied(err)) return null;
    throw err;
  }
}

export interface AnswerDraft {
  itemId: string;
  choice: string;
  memo: string;
}

/**
 * 답 하나를 보낸다. 필드는 규칙이 받는 7개뿐이고 시각은 서버가 적는다.
 * 답은 고칠 수 없으므로 「다시 고르기」도 이 함수로 새 답을 하나 더 만든다.
 * 돌려주는 값은 화면에 바로 끼워 넣을 답이다(시각은 화면의 것. 다음에 열면 서버의 시각으로 보인다).
 */
export async function sendAnswer(
  projectId: string,
  by: { uid: string; email: string; name: string },
  draft: AnswerDraft,
  earlier: readonly AnswerView[],
): Promise<AnswerView> {
  const memo = draft.memo.trim();
  const byEmail = emailKey(by.email);
  const ref = await addDoc(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.answers), {
    itemId: draft.itemId,
    choice: draft.choice,
    memo,
    byUid: by.uid,
    byEmail,
    byName: by.name,
    at: serverTimestamp(),
  });
  return {
    id: ref.id,
    itemId: draft.itemId,
    choice: draft.choice,
    memo,
    byName: by.name,
    byEmail,
    at: freshAt(earlier, Date.now()),
    fresh: true,
  };
}

/**
 * 열람 기록 하나. view 는 현황판을 연 것, media 는 첨부를 미리 보거나 내려받은 것.
 * 필드는 규칙이 받는 3개뿐이라 어느 파일인지는 남지 않는다. 실패해도 화면은 모른 척한다(부르는 쪽이 삼킨다).
 */
export async function recordEvent(projectId: string, uid: string, type: EventType): Promise<void> {
  await addDoc(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.events), {
    type,
    byUid: uid,
    at: serverTimestamp(),
  });
}

/** 줄을 펼치면 보일 것: 그 항목의 화면 그림 · 영상(고치기 전 · 후 포함)과 첨부. 같은 것은 한 번만, 그림 정보가 없는 것은 뺀다. */
export function itemFiles(item: ItemView, media: Record<string, MediaView>): MediaView[] {
  const ids = new Set([item.before, item.after, ...item.mediaIds, ...item.fileIds]);
  return [...ids].flatMap((id) => (id && media[id] ? [media[id]] : []));
}

export interface ReelCell {
  id: string;
  label: string;
  /** 그림 하나(또는 영상). 한 쌍이면 고친 뒤의 것. 그림 정보가 없으면 undefined. */
  media?: MediaView;
  /** 고치기 전 · 후 한 쌍이면 고치기 전의 것. */
  before?: MediaView;
  pair: boolean;
  doing: boolean;
}

const REEL_MAX = 5;

function cellsOf(board: BoardView): ReelCell[] {
  const cells: ReelCell[] = [];
  for (const it of board.items) {
    if (it.kind !== "done" && it.kind !== "doing") continue;
    const pair = Boolean(it.before && it.after);
    const firstId = pair ? it.after : it.mediaIds[0];
    if (!firstId) continue;
    const m = board.media[firstId];
    cells.push({
      id: it.id,
      label: m?.caption || it.title,
      media: m,
      before: pair && it.before ? board.media[it.before] : undefined,
      pair,
      doing: it.kind === "doing",
    });
  }
  return cells;
}

/**
 * 「이번에 만든 화면」 줄에 올릴 것. 그림이 달린 끝난 일 · 하는 중인 일 가운데
 * 가장 최근 5개를 한 순서대로. 이름은 그림 설명(caption)을 쓰고 없으면 항목 제목.
 */
export function reelCells(board: BoardView): ReelCell[] {
  return cellsOf(board).slice(-REEL_MAX);
}

/**
 * 「끝난 일」 아래의 지난 화면. 맨 위 줄에 오르지 못한(더 오래된) 끝난 일의 그림이다.
 * 맨 위 줄에 있는 화면은 여기서 다시 그리지 않는다.
 */
export function pastCells(board: BoardView): ReelCell[] {
  const all = cellsOf(board);
  return all.slice(0, Math.max(0, all.length - REEL_MAX)).filter((c) => !c.doing && c.media);
}
