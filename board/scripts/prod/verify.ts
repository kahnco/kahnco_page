// 배포 직후 확인 — 실제 프로젝트에서 「남의 것이 보이지 않는가」를 직접 물어본다. 끝나면 만든 것을 전부 지운다.
//
// 쓰는 법
//   yarn board:prod:verify --project yourthoughts-5138d --i-understand-this-writes-to-production
//
// 하는 일
//   1) 관리자 권한(Admin SDK)으로 확인용 자료를 만든다. 이름은 전부 zz-verify- 로 시작한다:
//      고객사 2곳, 프로젝트 2개(항목 · 답 · 그림 정보 · 작은 그림 파일 하나씩), 사람 2명, 확인용 계정 3개(고객 A, 고객 B, 관리자).
//   2) 규칙을 거치는 길(클라이언트 REST, 로그인 표)로 묻는다: 로그인 없이 / 고객 A 로 / 고객 B 로 / 확인용 관리자로.
//      서로의 프로젝트 · 항목 · 답 · 그림 파일이 보이지 않는지, 목록을 통째로 읽을 수 없는지, 쓰기가 막히는지,
//      Storage 규칙이 Firestore 문서를 읽어 판정하는지(문서 읽기 한도 2개), 저장소의 CORS 가 현황판 주소를 받는지.
//      지우기: 고객은 아무것도 지우지 못하는지, 관리자도 살아 있는 프로젝트의 답은 지우지 못하는지, 관리자가 프로젝트를 지우면
//      (지움 표시) 그 고객이 글 · 기록 · 그림 파일을 바로 잃는지, 지운 사람이 아무것도 보지 못하는지, 정리 스크립트가 문서와 파일을 실제로 지우는지.
//   3) 알리기만 하는 것(통과 · 실패로 치지 않음): 멤버가 내려받기 주소(getDownloadURL)를 만들 수 있는가, 그 주소가 로그인 없이 열리는가,
//      접근을 끊은 뒤에도 열리는가, 로그인 실패 응답이 계정의 있고 없음을 드러내는가, 짧은 비밀번호로 가입이 되는가.
//   4) 만든 것을 전부 지우고(계정 포함), 남은 것이 없는지 다시 세고, 표를 찍는다.
// 실제 고객의 자료는 읽지도 쓰지도 않는다. 아무것도 묻지 않는다. 비밀번호 · 로그인 표 · 웹 설정값은 찍지 않는다.
// 하나라도 실패했거나 지우지 못한 것이 있으면 종료 코드 1.

import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { connectStorageEmulator, getDownloadURL, getStorage, ref } from "firebase/storage";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { COLLECTIONS, mediaFilePath, projectPath, SUBCOLLECTIONS } from "../../model.ts";
import { solidPng } from "../png.ts";
import { bucketNameFrom, connect, exitWith, webConfigValue, type ProdConnection } from "./connect.ts";
import { assertBucket, assertProdTarget, parseArgs, type ProdTarget } from "./guard.ts";
import { runPurge } from "./purge.ts";

/** 확인용 자료의 이름은 전부 이것으로 시작한다. 지울 때도 이 머리글자로 찾는다. */
export const PREFIX = "zz-verify-";
const MAIL = "@zz-verify.example.com";

/** 현황판이 열리는 주소. 저장소의 CORS 가 이 둘을 받아야 한다. */
export const BOARD_ORIGINS = ["https://board.kahnco.me", "https://kahnco-board.web.app"] as const;

export interface Endpoints {
  /** …/identitytoolkit.googleapis.com/v1 */
  auth: string;
  /** …/v1 (Firestore REST) */
  firestore: string;
  /** …/v0 (Firebase Storage REST) */
  storage: string;
  /** 에뮬레이터일 때만: 클라이언트 SDK 가 붙을 주소. */
  emulator?: { auth: string; storage: { host: string; port: number } };
}

export const PROD_ENDPOINTS: Endpoints = {
  auth: "https://identitytoolkit.googleapis.com/v1",
  firestore: "https://firestore.googleapis.com/v1",
  storage: "https://firebasestorage.googleapis.com/v0",
};

/** 시험 전용: 에뮬레이터의 주소. 에뮬레이터 주소 환경 변수에서 만든다. */
export function emulatorEndpoints(env: Record<string, string | undefined>): Endpoints {
  const [host, port] = (env.FIREBASE_STORAGE_EMULATOR_HOST ?? "").split(":");
  return {
    auth: `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`,
    firestore: `http://${env.FIRESTORE_EMULATOR_HOST}/v1`,
    storage: `http://${env.FIREBASE_STORAGE_EMULATOR_HOST}/v0`,
    emulator: { auth: `http://${env.FIREBASE_AUTH_EMULATOR_HOST}`, storage: { host, port: Number(port) } },
  };
}

export interface Row {
  who: string;
  what: string;
  expect: string;
  got: string;
  /** true 통과, false 실패, null 알리기만 하는 것. */
  ok: boolean | null;
}

export interface VerifyResult {
  rows: Row[];
  failed: number;
  /** 지운 뒤에도 남아 있는 확인용 자료의 수. 0 이어야 한다. */
  leftovers: number;
}

const SIDES = ["a", "b"] as const;
type Side = (typeof SIDES)[number];
const ids = (s: Side) => ({
  client: `${PREFIX}client-${s}`,
  project: `${PREFIX}project-${s}`,
  uid: `${PREFIX}user-${s}`,
  email: `${PREFIX}${s}${MAIL}`,
  name: `확인용 ${s.toUpperCase()}`,
  file: mediaFilePath(`${PREFIX}project-${s}`, "m-1.png"),
});
const ADMIN = { uid: `${PREFIX}user-admin`, email: `${PREFIX}admin${MAIL}` };
const SHORT = { email: `${PREFIX}short${MAIL}` };
const UIDS = [ids("a").uid, ids("b").uid, ADMIN.uid];
const EMAILS = [ids("a").email, ids("b").email, ADMIN.email, SHORT.email];

/** 확인용 자료를 전부 지운다. 지운 뒤 다시 세어 남은 수를 돌려준다. 여러 번 불러도 된다. */
export async function sweep(conn: ProdConnection): Promise<number> {
  const { db, auth } = conn;
  const found = async () => {
    const refs = [];
    for (const name of Object.values(COLLECTIONS)) {
      const snap = await db
        .collection(name)
        .where(FieldPath.documentId(), ">=", PREFIX)
        // 붙임표(-) 바로 다음 글자가 마침표(.)다. zz-verify- 로 시작하는 번호만 걸린다.
        .where(FieldPath.documentId(), "<", `${PREFIX.slice(0, -1)}.`)
        .get();
      refs.push(...snap.docs.map((d) => d.ref));
    }
    // 프로젝트 문서 없이 아래 문서만 남은 경우도 찾는다(만들다 멈춘 경우).
    for (const s of SIDES) {
      for (const sub of Object.values(SUBCOLLECTIONS)) {
        const snap = await db.collection(`${projectPath(ids(s).project)}/${sub}`).select().get();
        refs.push(...snap.docs.map((d) => d.ref));
      }
    }
    return refs;
  };
  const users = async () => {
    const res = await auth.getUsers([...UIDS.map((uid) => ({ uid })), ...EMAILS.map((email) => ({ email }))]);
    return [...new Set(res.users.map((u) => u.uid))];
  };
  const files = async () => (await conn.bucket().getFiles({ prefix: `${COLLECTIONS.projects}/${PREFIX}` }))[0];

  for (const ref of await found()) await ref.delete();
  for (const file of await files()) await file.delete({ ignoreNotFound: true });
  const uids = await users();
  if (uids.length > 0) await auth.deleteUsers(uids);
  return (await found()).length + (await files()).length + (await users()).length;
}

const PNG = solidPng(8, 8, [120, 130, 160]);

async function create(conn: ProdConnection, passwords: Record<string, string>): Promise<void> {
  const { db, auth } = conn;
  const now = Timestamp.now();
  for (const s of SIDES) {
    const me = ids(s);
    await db.doc(`${COLLECTIONS.clients}/${me.client}`).set({ name: `확인용 고객사 ${s.toUpperCase()}`, active: true, createdAt: now });
    await db.doc(`${COLLECTIONS.people}/${me.email}`).set({
      email: me.email,
      name: me.name,
      clientId: me.client,
      clientName: `확인용 고객사 ${s.toUpperCase()}`,
      active: true,
      createdAt: now,
    });
    const base = projectPath(me.project);
    await db.doc(base).set({
      clientId: me.client,
      title: `확인용 프로젝트 ${s.toUpperCase()}`,
      state: "진행 중",
      headline: "배포 확인용입니다. 곧 지워집니다",
      week: 0,
      weeksTotal: 0,
      askOpen: 1,
      updatedAt: now,
      deliveredAt: null,
      memberEmails: [me.email],
    });
    await db.doc(`${base}/items/ask-1`).set({ kind: "ask", title: "확인용 질문", body: "", when: "", order: 1, mediaIds: [] });
    await db.doc(`${base}/items/done-1`).set({ kind: "done", title: "확인용 항목", body: "", when: "", order: 0, mediaIds: ["m-1"] });
    await db.doc(`${base}/media/m-1`).set({ path: me.file, type: "image", w: 8, h: 8, caption: "확인용 그림" });
    await db.doc(`${base}/answers/seed-answer`).set({
      itemId: "ask-1",
      choice: "확인용 답",
      memo: `${s.toUpperCase()}만 아는 메모`,
      byUid: me.uid,
      byEmail: me.email,
      byName: me.name,
      at: now,
    });
    // 내려받기 토큰 없이 올린다(판 올리기와 같은 방법).
    await conn.bucket().file(me.file).save(Buffer.from(PNG), { resumable: false, contentType: "image/png", metadata: { contentType: "image/png" } });
    await auth.createUser({ uid: me.uid, email: me.email, password: passwords[me.uid], emailVerified: true });
  }
  await auth.createUser({ uid: ADMIN.uid, email: ADMIN.email, password: passwords[ADMIN.uid], emailVerified: true });
  await db.doc(`${COLLECTIONS.admins}/${ADMIN.email}`).set({ email: ADMIN.email, createdAt: now });
}

interface Res {
  status: number;
  text: string;
  headers: Headers;
  bytes: number;
}

async function http(url: string, init: RequestInit = {}): Promise<Res> {
  const res = await fetch(url, init);
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, text: buf.toString("utf8"), headers: res.headers, bytes: buf.length };
}

/** 확인을 돌린다. 만든 것은 어떤 경우에도 지운다. apiKey 는 웹 설정값(공개 식별자)이고 찍지 않는다. */
export async function runVerify(
  conn: ProdConnection,
  options: { endpoints: Endpoints; apiKey: string; bucket: string; origins?: readonly string[] },
): Promise<VerifyResult> {
  const { endpoints: ep, apiKey, bucket } = options;
  const origins = options.origins ?? BOARD_ORIGINS;
  const pid = conn.target.projectId;
  const rows: Row[] = [];
  const docs = `${ep.firestore}/projects/${pid}/databases/(default)/documents`;
  const A = ids("a");
  const B = ids("b");
  const passwords: Record<string, string> = {};
  for (const uid of UIDS) passwords[uid] = `${randomBytes(24).toString("base64url")}aA1!`;

  const row = (who: string, what: string, expect: string, got: string, ok: boolean | null) => rows.push({ who, what, expect, got, ok });
  const bearer = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
  const fb = (token?: string): Record<string, string> => (token ? { Authorization: `Firebase ${token}` } : {});
  const obj = (path: string) => `${ep.storage}/b/${bucket}/o/${encodeURIComponent(path)}`;

  /** 응답 상태가 기대와 같은지 한 줄로 남긴다. */
  const status = async (who: string, what: string, want: number, call: Promise<Res>, bytes?: number) => {
    let got: string;
    let ok: boolean;
    try {
      const res = await call;
      ok = res.status === want && (bytes === undefined || res.bytes === bytes);
      got = `${res.status}${bytes !== undefined && res.status === 200 ? ` (${res.bytes}바이트)` : ""}`;
    } catch (err) {
      ok = false;
      got = `요청 실패: ${err instanceof Error ? err.message.slice(0, 80) : "알 수 없음"}`;
    }
    row(who, what, String(want), got, ok);
  };
  const getDoc = (path: string, token?: string) => http(`${docs}/${path}`, { headers: bearer(token) });
  const listDocs = (path: string, token?: string) => http(`${docs}/${path}?pageSize=5`, { headers: bearer(token) });
  const media = (path: string, token?: string) => http(`${obj(path)}?alt=media`, { headers: fb(token) });
  /** 질의. 통과하면 문서 번호들, 거절되면 null. */
  const query = async (structuredQuery: unknown, token?: string): Promise<string[] | null> => {
    const res = await http(`${docs}:runQuery`, {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "application/json" },
      body: JSON.stringify({ structuredQuery }),
    });
    if (res.status !== 200 || res.text.includes("PERMISSION_DENIED")) return null;
    return (JSON.parse(res.text) as { document?: { name: string } }[])
      .filter((r) => r.document)
      .map((r) => r.document!.name.split("/").pop()!)
      .sort();
  };
  const filter = (field: string, op: string, value: string) => ({ fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } });
  const mine = (email: string, clientId: string) => ({
    from: [{ collectionId: COLLECTIONS.projects }],
    where: { compositeFilter: { op: "AND", filters: [filter("memberEmails", "ARRAY_CONTAINS", email), filter("clientId", "EQUAL", clientId)] } },
  });
  const denied = async (who: string, what: string, structuredQuery: unknown, token?: string) => {
    const got = await query(structuredQuery, token).catch(() => null);
    row(who, what, "거절", got === null ? "거절" : `통과 (${got.length}건)`, got === null);
  };
  /** 답 하나를 만든다(화면이 보내는 것과 같은 모양: 필드 7개, 시각은 서버가 적음). */
  const answer = (project: string, who: { uid: string; email: string; name: string }, token: string) =>
    http(`${docs}:commit`, {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `projects/${pid}/databases/(default)/documents/${projectPath(project)}/answers/${PREFIX}answer-${who.uid.slice(PREFIX.length)}`,
              fields: {
                itemId: { stringValue: "ask-1" },
                choice: { stringValue: "확인용 답" },
                memo: { stringValue: "" },
                byUid: { stringValue: who.uid },
                byEmail: { stringValue: who.email },
                byName: { stringValue: who.name },
              },
            },
            updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }],
            currentDocument: { exists: false },
          },
        ],
      }),
    });
  const signIn = async (email: string, password: string): Promise<{ token?: string; code: string }> => {
    const res = await http(`${ep.auth}/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const body = JSON.parse(res.text || "{}") as { idToken?: string; error?: { message?: string } };
    return { token: body.idToken, code: body.idToken ? "OK" : (body.error?.message ?? String(res.status)).split(" ")[0] };
  };

  let leftovers = -1;
  try {
    const stale = await sweep(conn);
    if (stale > 0) throw new Error(`지난번 확인용 자료가 ${stale}개 지워지지 않습니다. 콘솔에서 ${PREFIX} 로 시작하는 것을 확인하세요.`);
    await create(conn, passwords);

    // ---- 로그인 ----
    const tokens: Record<string, string | undefined> = {};
    for (const [who, user] of [["고객 A", A], ["고객 B", B], ["확인용 관리자", ADMIN]] as const) {
      const got = await signIn(user.email, passwords[user.uid]);
      tokens[user.uid] = got.token;
      row(who, "이메일 · 비밀번호로 로그인(이메일/비밀번호 로그인이 켜져 있는가)", "OK", got.code, Boolean(got.token));
    }
    const a = tokens[A.uid];
    const b = tokens[B.uid];
    const admin = tokens[ADMIN.uid];
    if (!a || !b || !admin) throw new Error("확인용 계정으로 로그인하지 못해 나머지 확인을 건너뜁니다.");

    // ---- 로그인 없이 ----
    for (const s of [A, B]) {
      await status("로그인 없이", `${s.name}의 프로젝트 문서`, 403, getDoc(projectPath(s.project)));
      await status("로그인 없이", `${s.name}의 그림 파일`, 403, media(s.file));
    }
    await status("로그인 없이", "프로젝트 목록 통째로", 403, listDocs(COLLECTIONS.projects));
    await status("로그인 없이", "저장소 폴더 목록", 403, http(`${ep.storage}/b/${bucket}/o?prefix=${encodeURIComponent(`${COLLECTIONS.projects}/`)}`));
    await status("로그인 없이", "예전 컬렉션(raw_news)", 403, listDocs("raw_news"));

    // ---- 고객 A, 고객 B: 자기 것은 보이고 남의 것은 보이지 않는다 ----
    for (const [who, me, token, other] of [["고객 A", A, a, B], ["고객 B", B, b, A]] as const) {
      const own = projectPath(me.project);
      const theirs = projectPath(other.project);
      await status(who, "자기 사람 문서", 200, getDoc(`${COLLECTIONS.people}/${me.email}`, token));
      await status(who, "자기 프로젝트 문서", 200, getDoc(own, token));
      await status(who, "자기 항목 목록", 200, listDocs(`${own}/items`, token));
      await status(who, "자기 답 목록", 200, listDocs(`${own}/answers`, token));
      await status(who, "자기 그림 파일(Storage 규칙이 Firestore 문서 2개를 읽음: 프로젝트 + 사람)", 200, media(me.file, token), PNG.length);
      const list = await query(mine(me.email, me.client), token).catch(() => null);
      row(who, "내 프로젝트 목록 질의(조건 두 개)", `[${me.project}]`, list === null ? "거절" : `[${list.join(", ")}]`, list?.join() === me.project);

      await status(who, "남의 프로젝트 문서", 403, getDoc(theirs, token));
      await status(who, "남의 항목 하나", 403, getDoc(`${theirs}/items/ask-1`, token));
      await status(who, "남의 항목 목록", 403, listDocs(`${theirs}/items`, token));
      await status(who, "남의 답 하나", 403, getDoc(`${theirs}/answers/seed-answer`, token));
      await status(who, "남의 답 목록", 403, listDocs(`${theirs}/answers`, token));
      await status(who, "남의 그림 정보", 403, getDoc(`${theirs}/media/m-1`, token));
      await status(who, "남의 그림 파일", 403, media(other.file, token));
      await status(who, "남의 사람 문서", 403, getDoc(`${COLLECTIONS.people}/${other.email}`, token));

      await status(who, "프로젝트 목록 통째로", 403, listDocs(COLLECTIONS.projects, token));
      await denied(who, "조건이 하나뿐인 목록 질의(이메일만)", { from: [{ collectionId: COLLECTIONS.projects }], where: filter("memberEmails", "ARRAY_CONTAINS", me.email) }, token);
      await denied(who, "남의 고객사를 적은 목록 질의", mine(me.email, other.client), token);
      await denied(who, "여러 프로젝트의 항목을 한 번에(컬렉션 그룹)", { from: [{ collectionId: "items", allDescendants: true }] }, token);
      await denied(who, "여러 프로젝트의 답을 한 번에(컬렉션 그룹)", { from: [{ collectionId: "answers", allDescendants: true }] }, token);
      await status(who, "고객사 목록", 403, listDocs(COLLECTIONS.clients, token));
      await status(who, "자기 고객사 문서", 403, getDoc(`${COLLECTIONS.clients}/${me.client}`, token));
      await status(who, "사람 목록", 403, listDocs(COLLECTIONS.people, token));
      await status(who, "관리자 명단 목록", 403, listDocs(COLLECTIONS.admins, token));
      await status(who, "관리자 명단의 남의 자리", 403, getDoc(`${COLLECTIONS.admins}/${ADMIN.email}`, token));
      await status(who, "관리자 명단의 자기 자리(관리자가 아니므로 빈 자리)", 404, getDoc(`${COLLECTIONS.admins}/${me.email}`, token));
      await status(who, "열람 기록 읽기", 403, listDocs(`${own}/events`, token));
      await status(who, "예전 컬렉션(raw_news)", 403, listDocs("raw_news", token));

      await status(who, "저장소 폴더 목록", 403, http(`${ep.storage}/b/${bucket}/o?prefix=${encodeURIComponent(`${own}/media/`)}`, { headers: fb(token) }));
      await status(
        who,
        "자기 폴더에 파일 올리기",
        403,
        http(`${ep.storage}/b/${bucket}/o?name=${encodeURIComponent(`${own}/media/${PREFIX}upload.png`)}`, {
          method: "POST",
          headers: { ...fb(token), "Content-Type": "image/png" },
          body: Buffer.from(PNG),
        }),
      );
      await status(who, "자기 그림 파일 지우기", 403, http(obj(me.file), { method: "DELETE", headers: fb(token) }));
      await status(who, "자기 프로젝트의 질문에 답 만들기", 200, answer(me.project, me, token));
      await status(who, "남의 프로젝트에 답 만들기", 403, answer(other.project, me, token));
    }

    // ---- 확인용 관리자: 명단에 없는 프로젝트의 그림(Storage 규칙의 다른 갈래: 프로젝트 + 관리자 명단) ----
    await status("확인용 관리자", "고객사 목록", 200, listDocs(COLLECTIONS.clients, admin));
    await status("확인용 관리자", "고객 A 의 프로젝트 문서", 200, getDoc(projectPath(A.project), admin));
    await status("확인용 관리자", "고객 A 의 그림 파일(Storage 규칙이 Firestore 문서 2개를 읽음: 프로젝트 + 관리자 명단)", 200, media(A.file, admin), PNG.length);
    await status("확인용 관리자", "답 만들기(관리자도 못 함)", 403, answer(A.project, { uid: ADMIN.uid, email: ADMIN.email, name: "관리자" }, admin));
    await status("확인용 관리자", "관리자 명단에 쓰기", 403, http(`${docs}/${COLLECTIONS.admins}/${PREFIX}x${MAIL}`, { method: "PATCH", headers: { ...bearer(admin), "Content-Type": "application/json" }, body: JSON.stringify({ fields: { email: { stringValue: `${PREFIX}x${MAIL}` } } }) }));

    // ---- 저장소의 CORS: 현황판 주소에서 로그인 표를 실어 그림을 받을 수 있는가 ----
    for (const origin of origins) {
      const acceptable = (h: Headers) => h.get("access-control-allow-origin") === origin || h.get("access-control-allow-origin") === "*";
      try {
        const pre = await http(`${obj(A.file)}?alt=media`, {
          method: "OPTIONS",
          headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
        });
        const allowHeaders = (pre.headers.get("access-control-allow-headers") ?? "").toLowerCase();
        const preOk = pre.status < 300 && acceptable(pre.headers) && (allowHeaders.includes("authorization") || allowHeaders.includes("*"));
        row("CORS", `${origin} 의 사전 요청(OPTIONS, Authorization 머리)`, "허용", preOk ? "허용" : `${pre.status}, 허용 주소 「${pre.headers.get("access-control-allow-origin") ?? "없음"}」, 허용 머리 「${allowHeaders || "없음"}」`, preOk);
        const get = await http(`${obj(A.file)}?alt=media`, { headers: { ...fb(a), Origin: origin } });
        const getOk = get.status === 200 && acceptable(get.headers);
        row("CORS", `${origin} 에서 그림 받기(GET)`, "200 + 허용", getOk ? "200 + 허용" : `${get.status}, 허용 주소 「${get.headers.get("access-control-allow-origin") ?? "없음"}」`, getOk);
      } catch (err) {
        row("CORS", `${origin}`, "허용", `요청 실패: ${err instanceof Error ? err.message.slice(0, 80) : "알 수 없음"}`, false);
      }
    }

    // ---- 지우기: 고객 B 의 프로젝트 · 사람 · 고객사를 관리 화면과 같은 쓰기로 지운다(규칙을 거친다) ----
    const docName = (path: string) => `projects/${pid}/databases/(default)/documents/${path}`;
    const commit = (token: string, writes: unknown[]) =>
      http(`${docs}:commit`, { method: "POST", headers: { ...bearer(token), "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
    const del = (path: string) => ({ delete: docName(path) });
    const members = (project: string, emails: string[]) => ({
      update: { name: docName(projectPath(project)), fields: { memberEmails: { arrayValue: { values: emails.map((e) => ({ stringValue: e })) } } } },
      updateMask: { fieldPaths: ["memberEmails"] },
      currentDocument: { exists: true },
    });
    /** 관리 화면의 「프로젝트 지우기」가 보내는 쓰기: 명단을 비우고 deletedAt 에 서버 시각. */
    const mark = (project: string) => ({ ...members(project, []), updateTransforms: [{ fieldPath: "deletedAt", setToServerValue: "REQUEST_TIME" }] });
    const ownB = projectPath(B.project);

    await status("고객 B", "자기 프로젝트 지우기(지움 표시. 고객은 못 함)", 403, commit(b, [mark(B.project)]));
    await status("고객 B", "자기 사람 문서 지우기", 403, commit(b, [del(`${COLLECTIONS.people}/${B.email}`)]));
    await status("고객 B", "자기 고객사 지우기", 403, commit(b, [del(`${COLLECTIONS.clients}/${B.client}`)]));
    await status("확인용 관리자", "살아 있는 프로젝트의 답 지우기(관리자도 못 함)", 403, commit(admin, [del(`${ownB}/answers/seed-answer`)]));
    await status("확인용 관리자", "프로젝트 문서를 통째로 지우기(화면 쪽에서는 못 함)", 403, commit(admin, [del(ownB)]));
    await status("확인용 관리자", "고객 B 의 프로젝트 지우기(지움 표시)", 200, commit(admin, [mark(B.project)]));
    await status("고객 B (프로젝트를 지운 뒤)", "자기 프로젝트 문서", 403, getDoc(ownB, b));
    await status("고객 B (프로젝트를 지운 뒤)", "자기 항목 목록", 403, listDocs(`${ownB}/items`, b));
    await status("고객 B (프로젝트를 지운 뒤)", "자기 답 목록", 403, listDocs(`${ownB}/answers`, b));
    await status("고객 B (프로젝트를 지운 뒤)", "자기 그림 파일(Storage 규칙이 지움 표시를 봄)", 403, media(B.file, b));
    const gone = await query(mine(B.email, B.client), b).catch(() => null);
    row("고객 B (프로젝트를 지운 뒤)", "내 프로젝트 목록 질의(지운 프로젝트가 빠짐)", "[]", gone === null ? "거절" : `[${gone.join(", ")}]`, gone?.length === 0);
    await status("확인용 관리자 (프로젝트를 지운 뒤)", "지운 프로젝트의 그림 파일(관리자도 못 받음)", 403, media(B.file, admin));
    await status("확인용 관리자 (프로젝트를 지운 뒤)", "지운 프로젝트에 다시 배정(되돌리기)", 403, commit(admin, [members(B.project, [B.email])]));
    await status("확인용 관리자 (프로젝트를 지운 뒤)", "지운 프로젝트의 답 지우기", 403, commit(admin, [del(`${ownB}/answers/seed-answer`)]));
    await status("확인용 관리자", "고객 B 의 사람 지우기", 200, commit(admin, [del(`${COLLECTIONS.people}/${B.email}`)]));
    await status("고객 B (사람을 지운 뒤)", "자기 사람 문서(빈 자리)", 404, getDoc(`${COLLECTIONS.people}/${B.email}`, b));
    await denied("고객 B (사람을 지운 뒤)", "내 프로젝트 목록 질의", mine(B.email, B.client), b);
    await status("확인용 관리자", "비어 있는 고객사 지우기", 200, commit(admin, [del(`${COLLECTIONS.clients}/${B.client}`)]));
    // 정리 스크립트(board:prod:purge)의 코드로 그 프로젝트 하나만 실제로 지운다. 다른 프로젝트는 번호를 주지 않았으므로 보지도 않는다.
    const purged = await runPurge(conn, { only: [B.project] });
    row(
      "정리 스크립트",
      "지운 프로젝트의 문서 · 파일을 실제로 지움",
      "1개 지움 · 0개 남음",
      `${purged.purged.length}개 지움 · ${purged.leftovers}개 남음${purged.candidates[0]?.skip ? ` (${purged.candidates[0].skip})` : ""}`,
      purged.purged.length === 1 && purged.leftovers === 0,
    );
    await status("고객 A (고객 B 의 것을 지운 뒤)", "자기 프로젝트 문서(그대로 보임)", 200, getDoc(projectPath(A.project), a));
    await status("고객 A (고객 B 의 것을 지운 뒤)", "자기 그림 파일(그대로 받음)", 200, media(A.file, a), PNG.length);

    // ---- 알리기만 하는 것: 내려받기 주소(토큰이 붙은 주소) ----
    const link = await memberDownloadUrl({ apiKey, projectId: pid, bucket, email: A.email, password: passwords[A.uid], path: A.file, emulator: ep.emulator });
    row("알림", "멤버가 클라이언트 SDK 의 getDownloadURL 로 내려받기 주소를 만들 수 있는가", "-", link.url ? "만들 수 있음" : `만들 수 없음 (${link.code})`, null);
    const openLink = async () => (link.url ? String((await http(link.url)).status) : "-");
    if (link.url) row("알림", "그 주소가 로그인 없이 열리는가", "-", (await openLink()) === "200" ? "열림 (200)" : `열리지 않음 (${await openLink()})`, null);

    // ---- 접근 끊기: 사람을 끄면 다음 요청부터 닫힌다 ----
    await conn.db.doc(`${COLLECTIONS.people}/${A.email}`).update({ active: false });
    await status("고객 A (꺼 둔 뒤)", "자기 프로젝트 문서", 403, getDoc(projectPath(A.project), a));
    await status("고객 A (꺼 둔 뒤)", "자기 그림 파일", 403, media(A.file, a));
    if (link.url) row("알림", "사람을 꺼 둔 뒤에도 그 주소가 열리는가", "-", (await openLink()) === "200" ? "열림 (200)" : `열리지 않음 (${await openLink()})`, null);
    await conn.db.doc(`${COLLECTIONS.admins}/${ADMIN.email}`).delete();
    await status("확인용 관리자 (명단에서 뺀 뒤)", "고객 A 의 그림 파일", 403, media(A.file, admin));
    await status("확인용 관리자 (명단에서 뺀 뒤)", "고객사 목록", 403, listDocs(COLLECTIONS.clients, admin));

    // ---- 알리기만 하는 것: 로그인 설정 ----
    const wrong = await signIn(B.email, "틀린-비밀번호-zz-verify");
    const nobody = await signIn(`${PREFIX}nobody${MAIL}`, "틀린-비밀번호-zz-verify");
    row("알림", "틀린 비밀번호와 없는 이메일의 로그인 응답이 같은가(이메일 열거 방지)", "-", wrong.code === nobody.code ? `같음 (${wrong.code})` : `다름 (${wrong.code} / ${nobody.code})`, null);
    const short = await http(`${ep.auth}/accounts:signUp?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: SHORT.email, password: "abc123", returnSecureToken: false }),
    });
    row("알림", "6자 비밀번호로 가입이 되는가(비밀번호 정책 10자)", "-", short.status === 200 ? "가입됨 — 정책이 서버에 걸려 있지 않음" : "거절됨", null);
  } catch (err) {
    row("준비", "확인을 끝까지 돌리기", "끝까지", `멈춤: ${err instanceof Error ? err.message.slice(0, 200) : "알 수 없음"}`, false);
  } finally {
    try {
      leftovers = await sweep(conn);
    } catch (err) {
      row("정리", "확인용 자료 지우기", "0개 남음", `지우다 멈춤: ${err instanceof Error ? err.message.slice(0, 200) : "알 수 없음"}`, false);
    }
  }
  if (leftovers >= 0) row("정리", "만든 것을 전부 지움(문서 · 파일 · 계정)", "0개 남음", `${leftovers}개 남음`, leftovers === 0);
  return { rows, failed: rows.filter((r) => r.ok === false).length, leftovers };
}

/** 멤버의 자격으로 클라이언트 SDK 의 getDownloadURL 을 불러 본다. 주소는 돌려줄 뿐 찍지 않는다. */
async function memberDownloadUrl(o: {
  apiKey: string;
  projectId: string;
  bucket: string;
  email: string;
  password: string;
  path: string;
  emulator?: Endpoints["emulator"];
}): Promise<{ url?: string; code: string }> {
  const app = initializeApp({ apiKey: o.apiKey, projectId: o.projectId, storageBucket: o.bucket }, `board-verify-${Date.now()}`);
  try {
    const auth = getAuth(app);
    const storage = getStorage(app);
    storage.maxOperationRetryTime = 8_000;
    if (o.emulator) {
      connectAuthEmulator(auth, o.emulator.auth, { disableWarnings: true });
      connectStorageEmulator(storage, o.emulator.storage.host, o.emulator.storage.port);
    }
    await signInWithEmailAndPassword(auth, o.email, o.password);
    return { url: await getDownloadURL(ref(storage, o.path)), code: "OK" };
  } catch (err) {
    return { code: String((err as { code?: string }).code ?? "알 수 없음") };
  } finally {
    await deleteApp(app).catch(() => undefined);
  }
}

const MARK = { true: "통과", false: "실패", null: "알림" } as const;

/** 결과를 한국어 표로. */
export function summaryTable(target: ProdTarget, result: VerifyResult): string[] {
  const lines = [`현황판 배포 확인 — 프로젝트 ${target.projectId}`, "", "판정 | 누가 | 무엇을 | 기대 | 결과", "--- | --- | --- | --- | ---"];
  for (const r of result.rows) lines.push(`${MARK[String(r.ok) as keyof typeof MARK]} | ${r.who} | ${r.what} | ${r.expect} | ${r.got}`);
  const passed = result.rows.filter((r) => r.ok === true).length;
  const notes = result.rows.filter((r) => r.ok === null).length;
  lines.push("", `통과 ${passed} · 실패 ${result.failed} · 알림 ${notes} · 지운 뒤 남은 확인용 자료 ${result.leftovers < 0 ? "셀 수 없음" : `${result.leftovers}개`}`);
  if (result.failed > 0) {
    lines.push(
      "실패가 있습니다. 자주 있는 까닭: 규칙을 올린 지 1~2분이 지나지 않음, Storage 규칙이 Firestore 를 읽는 권한(roles/firebaserules.firestoreServiceAgent)이 없음,",
      "저장소의 CORS 를 넣지 않음, 이메일/비밀번호 로그인을 켜지 않음. board/README.md 의 「실제로 올리기」를 보세요.",
    );
  }
  return lines;
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<{ lines: string[]; ok: boolean }> {
  const args = parseArgs(argv, ["--bucket"]);
  const target = assertProdTarget(args, env, { writes: true });
  const bucket = assertBucket(target, bucketNameFrom(args, env));
  const apiKey = webConfigValue("VITE_BOARD_FIREBASE_API_KEY", env);
  if (!apiKey) {
    throw new Error("거절: 웹 API 키가 없습니다. board/.env.production.local 의 VITE_BOARD_FIREBASE_API_KEY 에 넣으세요(빌드가 읽는 파일과 같습니다).");
  }
  console.log(`프로젝트 ${target.projectId} (저장소 ${bucket}) 에 ${PREFIX} 로 시작하는 확인용 자료를 만들었다가 지웁니다. 1분쯤 걸립니다.`);
  const conn = connect(target, bucket);
  try {
    const result = await runVerify(conn, { endpoints: PROD_ENDPOINTS, apiKey, bucket });
    return { lines: summaryTable(target, result), ok: result.failed === 0 && result.leftovers === 0 };
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(({ lines, ok }) => {
    for (const line of lines) console.log(line);
    process.exit(ok ? 0 : 1);
  }, exitWith);
}
