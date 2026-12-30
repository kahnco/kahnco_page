// 고객 현황판 자료 구조.
// 규칙 파일(firestore.rules, storage.rules)과 시험이 같은 이름을 쓴다.
// 이름을 바꾸면 규칙 · 시험 · 이 파일을 함께 바꾼다.

import type { Timestamp } from "firebase/firestore";

/** 최상위 컬렉션 이름. 예전 수집기 자료와 섞이지 않게 모두 board 로 시작한다. */
export const COLLECTIONS = {
  clients: "boardClients",
  people: "boardPeople",
  projects: "boardProjects",
  /** 관리자 명단. 문서가 있으면 그 이메일이 관리자다. 화면 쪽에서는 아무도 쓰지 못한다. */
  admins: "boardAdmins",
} as const;

/** 프로젝트 문서 아래 컬렉션 이름. */
export const SUBCOLLECTIONS = {
  items: "items",
  answers: "answers",
  media: "media",
  events: "events",
  /** 고객이 올린 파일의 정보(누가 · 언제 · 이름 · 크기 · 단계). 파일 자체는 Storage 의 uploads 폴더에 있다. */
  uploads: "uploads",
  /** 고객이 절차 단계에서 보낸 글 · 「다 했습니다」(submissions). 파일은 uploads. */
  submissions: "submissions",
} as const;

/** 화면 쪽에서 아무도 읽고 쓰지 못하게 막아 둔 예전 컬렉션. */
export const LEGACY_COLLECTIONS = [
  "community_keywords",
  "news_keywords",
  "raw_news",
  "raw_posts",
] as const;

/**
 * 이메일을 문서 번호로 쓸 때의 모양: 앞뒤 빈칸을 떼고 소문자로.
 * 사람 문서의 번호(boardPeople/{이 값})와 프로젝트의 memberEmails 에는 언제나 이 값을 넣는다.
 * 규칙은 로그인 표의 이메일을 소문자로 바꿔(lower()) 이 값과 견준다.
 * 대문자가 섞인 채로 넣으면 규칙과 맞지 않아 아무도 들어오지 못한다(열리는 쪽이 아니라 닫히는 쪽으로 틀린다).
 */
export function emailKey(email: string): string {
  return email.trim().toLowerCase();
}

/** 문서 번호로 쓸 수 있는 이메일인가. 빗금(/)이 들어가면 경로가 달라지므로 받지 않는다. */
export function isUsableEmailKey(key: string): boolean {
  return /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(key) && key === emailKey(key);
}

/** 프로젝트 문서 경로. */
export const projectPath = (projectId: string) =>
  `${COLLECTIONS.projects}/${projectId}`;

/** Storage 에서 그림 · 영상 파일이 놓이는 경로. */
export const mediaFilePath = (projectId: string, fileName: string) =>
  `${COLLECTIONS.projects}/${projectId}/media/${fileName}`;

/** Storage 에서 고객이 올린 파일이 놓이는 경로. 단계(stepKey)마다 폴더가 하나. */
export const uploadFilePath = (projectId: string, stepKey: string, fileName: string) =>
  `${COLLECTIONS.projects}/${projectId}/uploads/${stepKey}/${fileName}`;

/**
 * 고객이 올리는 파일의 한도. 규칙(storage.rules, firestore.rules)과 같은 값이다. 바꾸면 규칙도 함께 바꾼다.
 * 형식은 확장자로만 본다. 파일은 언제나 application/octet-stream · 내려받기(attachment)로 저장해,
 * 받는 쪽 브라우저가 svg 같은 것을 화면 안에서 열지 않게 한다.
 */
export const UPLOAD_LIMITS = {
  bytes: 50 * 1024 * 1024,
  exts: ["pdf", "xlsx", "xls", "csv", "docx", "hwp", "png", "jpg", "jpeg", "svg", "ai", "eps", "zip"],
  /** 원래 이름의 길이. */
  name: 200,
} as const;

/** Storage 에 놓는 파일 이름: 「올린 시각(밀리초 13자리)-영문 숫자 이름.확장자」. 규칙이 같은 모양만 받는다. */
export const UPLOAD_FILE_NAME = /^[0-9]{13}-[a-z0-9-]{0,40}[.](pdf|xlsx|xls|csv|docx|hwp|png|jpg|jpeg|svg|ai|eps|zip)$/;

/**
 * 고객 컴퓨터의 원래 이름을 적어 둘 모양으로: 보이지 않는 글자(글의 방향을 뒤집어 확장자를 속이는 것 포함) · 폴더 구분 ·
 * 윈도우가 막는 글자를 빼고, 200자를 넘으면 확장자를 남기고 줄인다. 화면과 운영 스크립트(내려받는 이름)가 같이 쓴다.
 */
export function cleanUploadName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, "").trim() || "file";
  if (clean.length <= UPLOAD_LIMITS.name) return clean;
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 ? clean.slice(dot + 1).toLowerCase() : "";
  return `${clean.slice(0, UPLOAD_LIMITS.name - ext.length - 1)}.${ext}`;
}

/** 제출 칸 이름(판 파일의 guide[].submit[].key, 옛 guide[].upload). 파일 칸은 uploadKeys, 글 · 다 했습니다 칸은 submitKeys 에서 규칙이 찾는다. */
export const UPLOAD_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** 고객이 보내는 글 · 메모의 길이 한도. 규칙(firestore.rules)과 같은 값이다. */
export const SUBMIT_LIMITS = { value: 200, note: 200 } as const;

/** 글 칸의 형식 검사. duns: 숫자 9자리(붙임표 · 띄어쓰기는 빼고 받는다), email: 이메일 주소. */
export const TEXT_FORMATS = ["duns", "email"] as const;
export type TextFormat = (typeof TEXT_FORMATS)[number];

/**
 * 절차 단계의 제출 칸 하나. 한 단계에 여러 개를 둘 수 있다(예: 글 + 다 했습니다).
 * key 는 판 안에서 하나뿐이다(UPLOAD_KEY 모양). 고객이 보낸 것은 이 key 로 모인다.
 * - file: 파일 올리기(Storage uploads/{key}/…). label 은 「보내 주신 파일」 위의 이름(없어도 된다).
 * - text: 한 줄 입력. label 은 이름표(예: "D-U-N-S 번호"), example 은 입력칸의 예시, format 은 형식 검사.
 * - done: 「다 했습니다」 버튼 + 고르는 메모 한 줄. label 은 버튼 글(기본 「다 했습니다」), hint 는 메모 칸의 예시.
 * 비밀번호 · 카드 번호 · 계좌 · 주민번호 · 인증 코드는 어떤 칸으로도 받지 않는다(화면이 막고 규칙도 막는다).
 */
export type SubmitField =
  | { kind: "file"; key: string; label?: string }
  | { kind: "text"; key: string; label: string; example?: string; format?: TextFormat }
  | { kind: "done"; key: string; label?: string; hint?: string };

/**
 * 받으면 안 되는 것처럼 보이는가. 띄어쓰기 · 붙임표 · 점을 빼고 숫자가 13자리 넘게 이어지면(카드 번호 · 주민번호 · 계좌),
 * 또는 비밀번호를 뜻하는 낱말이 있으면. 화면이 보내기 전에 막는다. 규칙(firestore.rules 의 looksSecret)도 같은 것을 막는다.
 */
export function looksSecret(text: string): "card" | "password" | null {
  if (/[0-9]{13,}/.test(text.replace(/[\s.-]/g, ""))) return "card";
  if (/비밀\s*번호|비번|패스워드|password|passwd|pw\s*[:=]/i.test(text)) return "password";
  return null;
}

/**
 * boardAdmins/{emailKey} — 관리자. 문서가 있으면 그 이메일(인증을 마친 계정)이 관리자다.
 * 누가 관리자인지는 코드가 아니라 이 자료가 정한다. 화면 쪽에서는 관리자 자신도 쓰지 못하고,
 * 관리자 권한(서버 스크립트)으로만 넣고 뺀다. 문서를 지우면 다음 요청부터 관리자 권한이 사라진다.
 */
export interface BoardAdmin {
  /** 문서 번호와 같은 값(emailKey). */
  email: string;
  createdAt: Timestamp;
}

/** 관리 화면에서 받는 글자의 길이 한도. 규칙(firestore.rules)과 같은 값이다. */
export const LIMITS = {
  clientName: 60,
  personName: 60,
  projectTitle: 80,
  email: 200,
} as const;

/** 관리 화면에서 새로 만든 프로젝트의 첫 「지금 상태」 문장. 규칙은 200자까지의 글자면 받는다. */
export const NEW_PROJECT_HEADLINE = "프로젝트를 준비하고 있습니다";

/** boardClients/{clientId} — 고객사. 관리자만 읽고 만든다. 고객은 읽지 못한다. */
export interface BoardClient {
  name: string;
  active: boolean;
  createdAt: Timestamp;
}

/**
 * boardPeople/{emailKey} — 문서 번호가 그 사람의 이메일(emailKey 로 다듬은 것)이다.
 * 사장님이 이메일만으로 미리 등록한다. 그 사람이 가입했는지, 계정의 고유 번호가 무엇인지는 몰라도 된다.
 * 이메일 인증을 마친 본인만 자기 문서 하나를 읽는다.
 */
export interface BoardPerson {
  /** 문서 번호와 같은 값(emailKey). 답의 byEmail 과 견준다. */
  email: string;
  name: string;
  /** 이 사람이 속한 고객사. 한 사람은 한 고객사에만 속한다. */
  clientId: string;
  /**
   * 고객사 이름(목록 화면의 「모퉁이빵집 · 2개」). 고객사 문서는 화면에서 읽지 못하므로
   * 사람을 등록할 때 함께 적어 둔다. 없으면 화면은 이름 없이 개수만 보여 준다.
   */
  clientName?: string;
  /** false 로 바꾸면 그 사람의 모든 접근이 바로 끊긴다. */
  active: boolean;
  createdAt: Timestamp;
}

export type ProjectState = "진행 중" | "끝남";

/** 고객이 하실 절차의 한 단계. 화면에서는 「보내 주실 것」의 한 줄(또는 묶은 줄의 한 칸)이 된다. */
export interface GuideStep {
  title: string;
  body: string;
  /** 설명 아래에 붙는 작은 목록(「보내 주실 자료」). 없어도 된다. */
  list?: { title: string; items: string[] };
  /** 끝난 단계. 목록에서 빠지고 「끝난 일」에 보인다. */
  done?: true;
  /**
   * 고객이 이 단계에서 바로 보내는 칸들(파일 · 글 · 다 했습니다). 본문 아래에 놓이고, 보낸 것은 「끝난 일」에도 쌓인다. 옛 판의 upload: "이름" 은 [{ kind: "file", key: "이름" }] 과 같다.
   */
  submit?: SubmitField[];
}

/** 맨 위 「단계 줄」의 한 칸. 순서대로 적고, 지금 단계 하나에만 now 를 적는다(그 앞은 끝난 단계로 그린다). */
export interface Stage {
  title: string;
  /** 「1~3일차」처럼 때를 적은 글자. 없어도 된다. */
  when?: string;
  now?: true;
}

/**
 * 「보내 주실 것」 목록의 한 줄(판 파일의 tasks). 질문(ask)과 절차 단계(guide)를 어느 줄에 어떤 이름으로 묶을지만 적는다.
 * 답 · 제출 · 파일이 저장되는 자리와 열쇠는 여기서 정하지 않는다: 질문의 id 와 submit[].key 그대로다.
 */
export interface TaskRow {
  title: string;
  /** 「2026-12-30」이면 「12월 30일(수)까지」, 그날이 오면 「오늘까지」로 바뀐다. 그 밖의 글자는 그대로(「되도록 빨리」). */
  due?: string;
  /** 이 줄에 넣을 것, 차례대로. 질문의 id 또는 그 단계의 제출 칸 이름(submit[].key 가운데 하나). */
  parts: string[];
  /** 앞 단계. part 를 받기 전에는 이 줄에 설명(body)만 보이고 오른쪽에 label 이 붙는다. */
  after?: { part: string; label: string };
  /** 줄을 열면 보이는 설명. 없으면 질문의 why, 단계의 body. */
  body?: string;
  /**
   * 칸 아래의 바깥 링크(「번호가 없어요」). done 을 적으면 누른 뒤에 그 「다 했습니다」 칸의 버튼이 조용히 나온다.
   * steps 가 있으면 바로 나가지 않고 화면 캡처로 따라 하는 안내 창이 먼저 열린다.
   */
  link?: { label: string; url: string; done?: string; steps?: LinkStep[] };
}

/** 안내의 한 단계: 짧은 한 문장과 캡처 한 장(media 목록의 이름). */
export type LinkStep = { text: string; media: string };

/** 한 판에 적을 수 있는 줄 수, 한 줄에 묶을 수 있는 수, 안내의 단계 수와 한 문장의 길이. */
export const TASK_LIMITS = { rows: 12, parts: 6, steps: 8, stepText: 60 } as const;

/** 「자주 묻는 질문」 하나. 글은 모든 프로젝트가 같고 화면(app/faq.ts)에 들어 있다. */
export interface FaqEntry {
  q: string;
  a: string;
}

/** boardProjects/{projectId} — 문서 번호는 추측할 수 없는 무작위 20자. */
export interface BoardProject {
  clientId: string;
  title: string;
  state: ProjectState;
  /** 「지금은 … 만들고 있습니다」 한 문장. */
  headline: string;
  week: number;
  weeksTotal: number;
  /** 확인해 주실 것 건수. */
  askOpen: number;
  updatedAt: Timestamp;
  deliveredAt: Timestamp | null;
  /** 볼 수 있는 사람의 이메일 목록. 값은 언제나 emailKey 로 다듬은 것. */
  memberEmails: string[];
  /** 「일정」의 다음 갱신 날짜 글자(「11월 24일(화)」). 없으면 그 줄을 그리지 않는다. 판 올리기가 넣는다. */
  nextUpdate?: string;
  /** 「일정」의 납품 예정 날짜 글자. 없으면 그 줄을 그리지 않는다. 판 올리기가 넣는다. */
  deliveryDue?: string;
  /**
   * 절차의 단계. 고객이 보낼 칸(submit)이 여기 있다. 없어도 된다. 판 올리기만 넣는다:
   * 규칙이 화면 쪽에서 고치게 해 주는 것은 memberEmails 와 지움 표시뿐이라, 관리자도 화면으로는 쓰지 못한다.
   */
  guide?: GuideStep[];
  /** 맨 위의 단계 줄. 없으면 그리지 않는다. guide 와 같이 판 올리기만 넣는다. */
  stages?: Stage[];
  /** 「보내 주실 것」 목록의 줄들. 없으면 화면이 질문과 절차를 하나씩 한 줄로 놓는다. guide 와 같이 판 올리기만 넣는다. */
  tasks?: TaskRow[];
  /** 목록 맨 아래의 한 줄(「… 칸코테크가 먼저 연락드립니다.」). */
  tasksNote?: string;
  /**
   * 고객이 파일을 올릴 수 있는 단계 이름들(guide[].upload 를 모은 것). 판 올리기가 넣는다.
   * 규칙이 이 목록으로 올리기를 허용한다(Storage 규칙은 문서를 2개까지만 읽으므로 guide 를 훑지 않고 이것을 본다).
   */
  uploadKeys?: string[];
  /** 고객이 글 · 「다 했습니다」를 보낼 수 있는 칸 이름들(guide[].submit 의 text · done 칸). 판 올리기가 넣고 규칙이 본다. */
  submitKeys?: string[];
  /**
   * 「지움」 표시. 관리자가 화면에서 프로젝트를 지우면 서버 시각이 적히고 memberEmails 가 비워진다.
   * 이 필드가 있는 프로젝트는 어느 고객에게도 보이지 않고 관리 화면에도 나오지 않는다. 화면 쪽에서는 되돌릴 수 없다.
   * 문서와 그 아래의 것 · 파일은 정리 스크립트(board:prod:purge)가 실제로 지운다. 예전에 만든 프로젝트에는 이 필드가 없다(없으면 살아 있는 것).
   */
  deletedAt?: Timestamp;
}

/** 지움 표시가 붙은 프로젝트 문서인가. 필드가 있기만 하면(값이 무엇이든) 지운 것으로 본다. 규칙과 같은 판정이다. */
export function isDeletedProject(data: { deletedAt?: unknown } | undefined): boolean {
  return data !== undefined && "deletedAt" in data;
}

export type ItemKind = "done" | "doing" | "ask" | "todo";

export interface AskOption {
  label: string;
  desc: string;
  recommended: boolean;
  /** 선택지 아래에 크게 보이는 그림들(mediaId, 차례대로, OPTION_MEDIA_MAX 장까지). 없어도 된다. */
  mediaIds?: string[];
  /** 예전(12-24 이전)에 올린 판의 그림 한 장. 읽기만 한다. 새로 올리는 판은 mediaIds 를 쓴다. */
  mediaId?: string;
}

/** 선택지 하나에 붙일 수 있는 그림 수. */
export const OPTION_MEDIA_MAX = 30;

/** 선택지의 그림 목록. 예전 판(그림 한 장, mediaId)도 한 장짜리 목록으로 읽는다. */
export function optionMediaIds(o: { mediaIds?: unknown; mediaId?: unknown }): string[] {
  if (Array.isArray(o.mediaIds)) return o.mediaIds.filter((id: unknown): id is string => typeof id === "string" && id !== "").slice(0, OPTION_MEDIA_MAX);
  return typeof o.mediaId === "string" && o.mediaId !== "" ? [o.mediaId] : [];
}

/**
 * 고쳐서 다시 보여 드리는 질문의 「지금 것」과 지난 기록. 번호는 1부터, 그 pics 안의 자리다.
 * 옛 그림(past[].pics)도 판의 media 목록에 있어야 한다. 목록에서 빼면 판 올리기가 파일까지 지운다.
 */
export interface Review {
  /** 지금 것의 이름(「2차」). */
  now: string;
  fixes: { text: string; pics: number[] }[];
  /** 고친 그림의 번호. 먼저 놓이고 파란 테두리가 붙는다. */
  marked: number[];
  /** mediaId, 차례대로. */
  pics: string[];
  /** 지난 기록, 새것부터. */
  past: { name: string; said: { from: string; text: string }[]; pics: string[] }[];
}

/** review 의 한도. 전부 다 채워도 항목 문서 하나(1MB)에 들어간다: 의견 10 x 10 x 2000자(한글 3바이트) = 약 600KB, 그림 이름 11 x 30개 = 약 21KB, 다 더해 약 660KB. */
export const REVIEW_LIMITS = { name: 20, fixes: 20, fixText: 100, past: 10, said: 10, from: 60, saidText: 2000 } as const;

/** boardProjects/{projectId}/items/{itemId} */
export interface BoardItem {
  kind: ItemKind;
  title: string;
  /** 「끝난 일」의 제목 아래에 보이는 상세 글. 없으면 빈 글자. 줄바꿈과 「- 」 목록을 살려 그린다. */
  body: string;
  when: string;
  order: number;
  mediaIds: string[];
  /** 「끝난 일」에서 여는 첨부(mediaId). 그림 · 영상 · PDF · 그 밖의 파일. 예전에 올린 판에는 없다. */
  fileIds?: string[];
  /** 고친 전 · 후 그림의 mediaId. */
  before?: string;
  after?: string;
  /** 아래는 kind 가 "ask" 일 때만 쓴다. 전부 없어도 된다. */
  why?: string;
  options?: AskOption[];
  due?: string;
  /** 「보내 주실 것」과 「끝난 일」의 줄에 적는 짧은 이름(「받으러 오는 시간 간격」). 없으면 title. */
  short?: string;
  /** 메모 칸에 흐리게 보이는 예시 글. */
  memoHint?: string;
  /**
   * 이미 답대로 작업을 마친 질문. 「보내 주실 것」에서 빠지고 건수에도 세지 않는다.
   * 받은 답은 「끝난 일」에 그대로 남는다(답은 지우지 않는다).
   */
  closed?: boolean;
  /** 있으면 버전을 나눠 보인다. 그때 선택지에는 그림이 없다. */
  review?: Review;
}

/**
 * boardProjects/{projectId}/answers/{answerId}
 * 고객이 만든다. 한 번 만들면 고치거나 지울 수 없다.
 * 규칙이 확인하는 것: 필드는 이 7개뿐, byUid 는 로그인한 계정의 번호, byEmail 은 로그인 표의 이메일(소문자),
 * byName 은 사람 문서의 이름,
 * at 은 서버 시각, itemId 는 이 프로젝트의 "ask" 항목, choice 와 memo 가운데 하나는 채움.
 */
export interface BoardAnswer {
  itemId: string;
  /** 고른 선택지의 label. 고르지 않았으면 빈 글자. 200자까지. */
  choice: string;
  /** 메모. 없으면 빈 글자. 2000자까지. */
  memo: string;
  byUid: string;
  byEmail: string;
  byName: string;
  at: Timestamp;
}

/** pdf 는 새 탭에서 미리 보고, file(zip · xlsx · docx …)은 내려받기만 한다. */
export type MediaType = "image" | "video" | "pdf" | "file";

/** boardProjects/{projectId}/media/{mediaId} — 파일 자체는 Storage 에 있다. */
export interface BoardMedia {
  /** Storage 경로. mediaFilePath() 로 만든다. */
  path: string;
  type: MediaType;
  /** 그림 · 영상의 가로 · 세로. pdf · file 에는 없다. */
  w?: number;
  h?: number;
  caption: string;
  /** pdf · file 일 때: 화면에 보이고 내려받을 때 붙는 이름(확장자 포함)과 크기(바이트). */
  name?: string;
  size?: number;
  /** 영상일 때 길이(초). */
  seconds?: number;
  /** 영상일 때, 누르기 전에 보여 줄 멈춘 그림의 Storage 경로. 없으면 빈 틀에 재생 표시만 보인다. */
  poster?: string;
}

/** 답의 길이 한도. 규칙(firestore.rules)과 같은 값이다. */
export const ANSWER_LIMITS = { choice: 200, memo: 2000, itemId: 64 } as const;

/**
 * boardProjects/{projectId}/uploads/{uploadId} — 고객이 올린 파일 하나의 정보. 파일을 올린 뒤에 고객이 만든다.
 * 고치거나 지울 수 없다(실수로 남의 파일을 덮거나 지우지 않게). 같은 프로젝트의 고객과 관리자가 읽는다.
 */
export interface BoardUpload {
  /** guide[].submit[] 의 file 칸 key(옛 guide[].upload). */
  stepKey: string;
  /** Storage 의 파일 이름(UPLOAD_FILE_NAME). 경로는 uploadFilePath(projectId, stepKey, file). */
  file: string;
  /** 고객 컴퓨터에서의 원래 이름. */
  name: string;
  /** 바이트. */
  size: number;
  byUid: string;
  byEmail: string;
  byName: string;
  at: Timestamp;
}

/**
 * boardProjects/{projectId}/submissions/{id} — 고객이 절차 단계에서 보낸 글 하나 또는 「다 했습니다」 하나.
 * 배정된 고객이 본인 이름 · 서버 시각으로만 만든다. 고치거나 지울 수 없다(다시 보내면 새 줄로 쌓인다).
 * 같은 프로젝트의 고객과 관리자가 읽는다. 「다 했습니다」를 받아도 단계의 done 은 바뀌지 않는다(확인 뒤 판에서 끝낸다).
 */
export interface BoardSubmission {
  /** guide[].submit[].key(text · done 칸). */
  stepKey: string;
  kind: "text" | "done";
  /** text: 보낸 글(형식 검사를 거친 것). done: 빈 글자. */
  value: string;
  /** done: 고른 메모(없으면 빈 글자). text: 빈 글자. */
  note: string;
  byUid: string;
  byEmail: string;
  byName: string;
  at: Timestamp;
}

export type EventType = "view" | "media";

/**
 * boardProjects/{projectId}/events/{eventId} — 열람 기록.
 * 고객이 만들기만 한다. 고객은 읽지 못한다. 필드는 이 3개뿐이다.
 */
export interface BoardEvent {
  type: EventType;
  byUid: string;
  at: Timestamp;
}
