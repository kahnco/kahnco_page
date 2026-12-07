import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  type DocumentData,
} from "firebase/firestore/lite";
import { COLLECTIONS, emailKey, SUBCOLLECTIONS, type ItemKind, type ProjectState } from "../model";
import { db } from "./firebase";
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
  title: string;
  state: ProjectState;
  headline: string;
  week: number;
  weeksTotal: number;
  askOpen: number;
  /** 밀리초. */
  updatedAt: number;
  deliveredAt: Date | null;
}

export interface ItemView {
  id: string;
  kind: ItemKind;
  title: string;
  when: string;
  order: number;
  mediaIds: string[];
  before?: string;
  after?: string;
  why?: string;
}

export interface MediaView {
  id: string;
  type: "image" | "video";
  caption: string;
  seconds?: number;
}

export interface BoardView {
  project: ProjectView;
  items: ItemView[];
  media: Record<string, MediaView>;
}

function millis(value: unknown): number {
  return value && typeof (value as { toMillis?: unknown }).toMillis === "function"
    ? (value as { toMillis: () => number }).toMillis()
    : 0;
}

function toProject(id: string, d: DocumentData): ProjectView {
  const delivered = millis(d.deliveredAt);
  return {
    id,
    title: String(d.title ?? ""),
    state: d.state === "끝남" ? "끝남" : "진행 중",
    headline: String(d.headline ?? ""),
    week: Number(d.week ?? 0),
    weeksTotal: Number(d.weeksTotal ?? 0),
    askOpen: Number(d.askOpen ?? 0),
    updatedAt: millis(d.updatedAt),
    deliveredAt: delivered ? new Date(delivered) : null,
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

/** 내 프로젝트 목록. 조건 두 개를 단 질의로만 묻는다(queries.ts). */
export async function loadProjects(person: PersonView): Promise<ProjectView[]> {
  const snap = await getDocs(projectListQuery(db, person.email, person.clientId));
  return snap.docs.map((d) => toProject(d.id, d.data()));
}

/** 「없음」과 「볼 수 없음」은 서버가 똑같이 거절한다. 화면도 구분하지 않는다. */
export function isDenied(err: unknown): boolean {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  return code === "permission-denied" || code === "not-found";
}

/**
 * 현황판 하나. 볼 수 없으면 null.
 * 2단계에서는 프로젝트 문서 · 항목 · 그림 정보(글자)만 읽는다. 그림 파일 자체는 3단계.
 */
export async function loadBoard(projectId: string): Promise<BoardView | null> {
  const ref = doc(db, COLLECTIONS.projects, projectId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const [itemsSnap, mediaSnap] = await Promise.all([
      getDocs(query(collection(ref, SUBCOLLECTIONS.items), orderBy("order"))),
      getDocs(collection(ref, SUBCOLLECTIONS.media)),
    ]);
    const items: ItemView[] = itemsSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        kind: v.kind as ItemKind,
        title: String(v.title ?? ""),
        when: String(v.when ?? ""),
        order: Number(v.order ?? 0),
        mediaIds: Array.isArray(v.mediaIds) ? v.mediaIds.map(String) : [],
        before: typeof v.before === "string" ? v.before : undefined,
        after: typeof v.after === "string" ? v.after : undefined,
        why: typeof v.why === "string" ? v.why : undefined,
      };
    });
    const media: Record<string, MediaView> = {};
    for (const d of mediaSnap.docs) {
      const v = d.data();
      media[d.id] = {
        id: d.id,
        type: v.type === "video" ? "video" : "image",
        caption: String(v.caption ?? ""),
        seconds: typeof v.seconds === "number" ? v.seconds : undefined,
      };
    }
    return { project: toProject(snap.id, snap.data()), items, media };
  } catch (err) {
    if (isDenied(err)) return null;
    throw err;
  }
}

export interface ReelCell {
  id: string;
  label: string;
  /** 고치기 전 · 후 한 쌍이면 true. */
  pair: boolean;
  video: boolean;
  seconds?: number;
  doing: boolean;
}

const REEL_MAX = 5;

/**
 * 「이번에 만든 화면」 줄에 올릴 것. 그림이 달린 끝난 일 · 하는 중인 일 가운데
 * 가장 최근 5개를 한 순서대로. 이름은 그림 설명(caption)을 쓰고 없으면 항목 제목.
 */
export function reelCells(board: BoardView): ReelCell[] {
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
      pair,
      video: m?.type === "video",
      seconds: m?.seconds,
      doing: it.kind === "doing",
    });
  }
  return cells.slice(-REEL_MAX);
}
