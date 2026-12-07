// 에뮬레이터에만 닿게 하는 잠금 장치와 에뮬레이터 REST 도우미.
// 이 폴더의 스크립트는 실제 Firebase 프로젝트에 절대 닿지 않아야 한다.
// 주소는 언제나 board/firebase.json 의 에뮬레이터 포트에서 만들고,
// 아래 확인을 통과하지 못하면 아무 요청도 보내지 않고 멈춘다.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface HostPort {
  host: string;
  port: number;
}

export interface EmulatorTarget {
  projectId: string;
  auth: HostPort;
  firestore: HostPort;
  /** 그림 · 영상 파일의 에뮬레이터. 파일을 올리는 스크립트(판 올리기 · 씨앗)만 쓴다. */
  storage?: HostPort;
}

export const DEFAULT_PROJECT_ID = "demo-kahnco-board";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** board/firebase.json 의 포트와 환경 변수의 프로젝트 이름으로 대상을 정한다. */
export function readTarget(env: Record<string, string | undefined> = process.env): EmulatorTarget {
  const emulators = JSON.parse(readFileSync(resolve(boardDir, "firebase.json"), "utf8"))
    .emulators as Record<string, HostPort | undefined>;
  if (!emulators.auth || !emulators.firestore) {
    throw new Error("board/firebase.json 에 auth · firestore 에뮬레이터 포트가 없습니다.");
  }
  return {
    projectId: env.GCLOUD_PROJECT ?? DEFAULT_PROJECT_ID,
    auth: emulators.auth,
    firestore: emulators.firestore,
    ...(emulators.storage ? { storage: emulators.storage } : {}),
  };
}

function hostOf(value: string): string {
  // "127.0.0.1:8941", "[::1]:8941", "http://host:1" 모두에서 호스트만 꺼낸다.
  const withoutScheme = value.replace(/^[a-z]+:\/\//i, "");
  const bracket = withoutScheme.match(/^(\[[^\]]+\])/);
  if (bracket) return bracket[1];
  return withoutScheme.split(/[:/]/)[0];
}

/**
 * 에뮬레이터가 아니면 예외를 던진다. 요청을 보내기 전에 반드시 부른다.
 * 1) 프로젝트 이름이 demo- 로 시작해야 한다(demo- 이름은 실제 프로젝트가 될 수 없다).
 * 2) 주소가 내 컴퓨터(loopback)여야 한다.
 * 3) 에뮬레이터 주소 환경 변수가 있다면 그것도 내 컴퓨터여야 한다.
 * 4) 실제 서버용 자격(GOOGLE_APPLICATION_CREDENTIALS)이 걸려 있으면 거절한다.
 */
export function assertEmulatorTarget(
  target: EmulatorTarget,
  env: Record<string, string | undefined> = process.env,
): void {
  if (!/^demo-[a-z0-9-]+$/.test(target.projectId)) {
    throw new Error(
      `거절: 프로젝트 이름 "${target.projectId}" 은 demo- 로 시작하지 않습니다. 이 스크립트는 에뮬레이터 전용입니다.`,
    );
  }
  const hosts: [string, HostPort][] = [
    ["auth", target.auth],
    ["firestore", target.firestore],
  ];
  if (target.storage) hosts.push(["storage", target.storage]);
  for (const [name, hp] of hosts) {
    if (!LOOPBACK_HOSTS.has(hp.host)) {
      throw new Error(`거절: ${name} 주소 "${hp.host}" 는 내 컴퓨터가 아닙니다.`);
    }
    if (!Number.isInteger(hp.port) || hp.port <= 0 || hp.port === 443 || hp.port === 80) {
      throw new Error(`거절: ${name} 포트 "${hp.port}" 는 에뮬레이터 포트가 아닙니다.`);
    }
  }
  for (const name of [
    "FIRESTORE_EMULATOR_HOST",
    "FIREBASE_AUTH_EMULATOR_HOST",
    "FIREBASE_STORAGE_EMULATOR_HOST",
    "STORAGE_EMULATOR_HOST",
  ]) {
    const value = env[name];
    if (value && !LOOPBACK_HOSTS.has(hostOf(value))) {
      throw new Error(`거절: 환경 변수 ${name}="${value}" 가 내 컴퓨터를 가리키지 않습니다.`);
    }
  }
  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error(
      "거절: GOOGLE_APPLICATION_CREDENTIALS 가 걸려 있습니다. 실제 서버 자격이 있는 셸에서는 돌리지 않습니다.",
    );
  }
}

export function baseUrl(hp: HostPort): string {
  return `http://${hp.host}:${hp.port}`;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** 그 포트에서 실제로 에뮬레이터가 답하는지 확인한다. 아니면 예외. */
export async function assertEmulatorsRunning(
  target: EmulatorTarget,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  assertEmulatorTarget(target);
  let fsText = "";
  try {
    fsText = await (await fetchImpl(`${baseUrl(target.firestore)}/`)).text();
  } catch {
    // 아래에서 함께 처리한다.
  }
  if (fsText.trim() !== "Ok") {
    throw new Error(
      `거절: ${baseUrl(target.firestore)} 에서 Firestore 에뮬레이터가 답하지 않습니다. 먼저 yarn board:emulators 를 띄우세요.`,
    );
  }
  let authOk = false;
  try {
    const res = await fetchImpl(
      `${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/config`,
    );
    authOk = res.ok && typeof (await res.json()) === "object";
  } catch {
    authOk = false;
  }
  if (!authOk) {
    throw new Error(
      `거절: ${baseUrl(target.auth)} 에서 Auth 에뮬레이터가 답하지 않습니다. 먼저 yarn board:emulators 를 띄우세요.`,
    );
  }
}

// ---- 에뮬레이터 REST. "Bearer owner" 는 에뮬레이터에서만 통하는 관리자 표시다. ----

const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };

async function call(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${url} → ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

export async function clearAll(target: EmulatorTarget): Promise<void> {
  assertEmulatorTarget(target);
  await call(
    `${baseUrl(target.firestore)}/emulator/v1/projects/${target.projectId}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  await call(`${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/accounts`, {
    method: "DELETE",
  });
}

export async function createAccount(
  target: EmulatorTarget,
  account: { uid: string; email: string; password: string; name?: string; verified?: boolean },
): Promise<void> {
  assertEmulatorTarget(target);
  await call(
    `${baseUrl(target.auth)}/identitytoolkit.googleapis.com/v1/projects/${target.projectId}/accounts`,
    {
      method: "POST",
      headers: OWNER,
      body: JSON.stringify({
        localId: account.uid,
        email: account.email,
        password: account.password,
        displayName: account.name ?? "",
        // 씨앗 계정은 이메일 인증을 마친 것으로 넣는다. 인증 전 상태는 verified: false 로.
        emailVerified: account.verified ?? true,
      }),
    },
  );
}

export type Plain =
  | string
  | number
  | boolean
  | null
  | Date
  | Plain[]
  | { [key: string]: Plain | undefined };

/** 평범한 값을 Firestore REST 의 값 표기로 바꾼다. */
export function toValue(v: Plain): Record<string, unknown> {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: toFields(v) } };
}

export function toFields(obj: { [key: string]: Plain | undefined }): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toValue(v);
  }
  return fields;
}

/** 규칙을 건너뛰고 문서 하나를 쓴다(에뮬레이터 관리자 권한). */
export async function setDocument(
  target: EmulatorTarget,
  path: string,
  data: { [key: string]: Plain | undefined },
): Promise<void> {
  assertEmulatorTarget(target);
  await call(
    `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${path}`,
    { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: toFields(data) }) },
  );
}

/** 규칙을 건너뛰고 문서 하나를 읽는다. 없으면 null. 값은 Firestore REST 표기 그대로다. */
export async function getDocumentFields(
  target: EmulatorTarget,
  path: string,
): Promise<Record<string, unknown> | null> {
  assertEmulatorTarget(target);
  const res = await fetch(
    `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${path}`,
    { headers: OWNER },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return ((await res.json()) as { fields?: Record<string, unknown> }).fields ?? {};
}

/** 문서의 필드 몇 개만 고친다(나머지는 그대로). 값이 undefined 인 필드는 지운다. 문서가 없으면 예외. */
export async function patchDocument(
  target: EmulatorTarget,
  path: string,
  data: { [key: string]: Plain | undefined },
): Promise<void> {
  assertEmulatorTarget(target);
  const mask = Object.keys(data)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");
  await call(
    `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${path}?${mask}&currentDocument.exists=true`,
    { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: toFields(data) }) },
  );
}

/** 규칙을 건너뛰고 문서 하나를 지운다. 없던 문서여도 그냥 지나간다. */
export async function deleteDocument(target: EmulatorTarget, path: string): Promise<void> {
  assertEmulatorTarget(target);
  await call(
    `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${path}`,
    { method: "DELETE", headers: OWNER },
  );
}

/** 컬렉션의 문서를 전부 읽는다(규칙을 건너뜀). 값은 Firestore REST 표기 그대로다. */
export async function listDocuments(
  target: EmulatorTarget,
  collectionPath: string,
): Promise<{ id: string; fields: Record<string, unknown> }[]> {
  assertEmulatorTarget(target);
  const out: { id: string; fields: Record<string, unknown> }[] = [];
  let pageToken = "";
  do {
    const body = (await call(
      `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${collectionPath}?pageSize=300${
        pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""
      }`,
      { method: "GET", headers: OWNER },
    )) as { documents?: { name: string; fields?: Record<string, unknown> }[]; nextPageToken?: string } | null;
    for (const d of body?.documents ?? []) out.push({ id: d.name.split("/").pop()!, fields: d.fields ?? {} });
    pageToken = body?.nextPageToken ?? "";
  } while (pageToken);
  return out;
}

/** Firestore REST 표기에서 글자 값만 꺼낸다. 글자가 아니면 undefined. */
export function stringOf(value: unknown): string | undefined {
  const v = (value as { stringValue?: unknown } | undefined)?.stringValue;
  return typeof v === "string" ? v : undefined;
}

// ---- 그림 · 영상 파일(Storage 에뮬레이터). 여기서도 "Bearer owner" 로 규칙을 건너뛴다. ----

/** 에뮬레이터의 기본 저장소 이름. 화면(app/firebase.ts)의 에뮬레이터 설정과 같은 값이다. */
export function bucketOf(target: EmulatorTarget): string {
  return `${target.projectId}.appspot.com`;
}

function storageBase(target: EmulatorTarget): string {
  assertEmulatorTarget(target);
  if (!target.storage) throw new Error("거절: board/firebase.json 에 storage 에뮬레이터 포트가 없습니다.");
  return baseUrl(target.storage);
}

/** 그 포트에서 실제로 Storage 에뮬레이터가 답하는지 확인한다. 아니면 예외. */
export async function assertStorageRunning(target: EmulatorTarget, fetchImpl: FetchLike = fetch): Promise<void> {
  const base = storageBase(target);
  let ok = false;
  try {
    // "Bearer owner" 로 목록이 열리는 것은 에뮬레이터뿐이다.
    const res = await fetchImpl(`${base}/v0/b/${bucketOf(target)}/o?maxResults=1`, {
      headers: { Authorization: "Bearer owner" },
    });
    ok = res.ok && typeof (await res.json()) === "object";
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new Error(`거절: ${base} 에서 Storage 에뮬레이터가 답하지 않습니다. 먼저 yarn board:emulators 를 띄우세요.`);
  }
}

/** 파일 하나를 올린다(규칙을 건너뜀). 같은 경로에 이미 있으면 바꿔 놓는다. */
export async function uploadFile(
  target: EmulatorTarget,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const base = storageBase(target);
  const boundary = `board-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: path, contentType })}\r\n` +
      `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  await call(`${base}/upload/storage/v1/b/${bucketOf(target)}/o?uploadType=multipart`, {
    method: "POST",
    headers: { Authorization: "Bearer owner", "Content-Type": `multipart/related; boundary=${boundary}` },
    body: Buffer.concat([head, bytes, tail]),
  });
}

/**
 * 파일 하나를 올리되, 같은 경로에 같은 내용이 이미 있으면 올리지 않는다. 올렸으면 true.
 * 다시 올릴 때 바뀌지 않은 파일을 건드리지 않게 한다(그 파일을 받고 있는 화면이 있어도 안전하다).
 */
export async function uploadFileIfChanged(
  target: EmulatorTarget,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<boolean> {
  const base = storageBase(target);
  const res = await fetch(`${base}/v0/b/${bucketOf(target)}/o/${encodeURIComponent(path)}`, {
    headers: { Authorization: "Bearer owner" },
  });
  if (res.ok) {
    const meta = (await res.json()) as { md5Hash?: string; contentType?: string };
    const md5 = createHash("md5").update(bytes).digest("base64");
    if (meta.md5Hash === md5 && meta.contentType === contentType) return false;
  } else if (res.status !== 404) {
    throw new Error(`GET ${path} → ${res.status}`);
  }
  await uploadFile(target, path, bytes, contentType);
  return true;
}

/** 파일 하나를 지운다(규칙을 건너뜀). 없던 파일이어도 그냥 지나간다. */
export async function deleteFile(target: EmulatorTarget, path: string): Promise<void> {
  const base = storageBase(target);
  const res = await fetch(`${base}/v0/b/${bucketOf(target)}/o/${encodeURIComponent(path)}`, {
    method: "DELETE",
    headers: { Authorization: "Bearer owner" },
  });
  if (!res.ok && res.status !== 404) throw new Error(`DELETE ${path} → ${res.status}`);
}

/**
 * 에뮬레이터의 「이메일 열거 방지」를 켜고 끈다. 에뮬레이터의 기본값은 꺼짐이다.
 * 실제 프로젝트의 설정은 건드리지 않는다(에뮬레이터 전용 주소).
 */
export async function setEmailPrivacy(target: EmulatorTarget, on: boolean): Promise<void> {
  assertEmulatorTarget(target);
  await call(`${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/config`, {
    method: "PATCH",
    headers: OWNER,
    body: JSON.stringify({ emailPrivacyConfig: { enableImprovedEmailPrivacy: on } }),
  });
}

export type MailKind = "PASSWORD_RESET" | "VERIFY_EMAIL";

interface OobCode {
  email: string;
  requestType: string;
  oobCode: string;
  oobLink: string;
}

/**
 * 메일 속 링크에 실린 「돌아올 주소」(continueUrl). 없으면 null.
 * 실제 메일에서는 Firebase 의 기본 화면이 이 주소로 돌아가는 버튼을 보여 준다.
 */
export function continueUrlOf(link: string): string | null {
  try {
    return new URL(link).searchParams.get("continueUrl");
  } catch {
    return null;
  }
}

/**
 * 에뮬레이터가 「보낸 것으로 친」 메일의 코드를 꺼낸다. 그 이메일 앞으로 간 가장 나중 것.
 * 에뮬레이터는 실제로 메일을 보내지 않으므로 시험과 개발은 이 길로 코드를 얻는다.
 */
export async function latestMail(
  target: EmulatorTarget,
  email: string,
  kind?: MailKind,
): Promise<{ kind: MailKind; code: string; link: string } | null> {
  assertEmulatorTarget(target);
  const body = (await call(
    `${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/oobCodes`,
    { method: "GET" },
  )) as { oobCodes?: OobCode[] };
  const mine = (body.oobCodes ?? []).filter(
    (c) =>
      (c.requestType === "PASSWORD_RESET" || c.requestType === "VERIFY_EMAIL") &&
      (!kind || c.requestType === kind) &&
      c.email.toLowerCase() === email.trim().toLowerCase(),
  );
  const last = mine[mine.length - 1];
  return last ? { kind: last.requestType as MailKind, code: last.oobCode, link: last.oobLink } : null;
}

/** 그 이메일 앞으로 간 메일이 몇 통인가(종류별). */
export async function mailCount(target: EmulatorTarget, email: string, kind: MailKind): Promise<number> {
  assertEmulatorTarget(target);
  const body = (await call(
    `${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/oobCodes`,
    { method: "GET" },
  )) as { oobCodes?: OobCode[] };
  return (body.oobCodes ?? []).filter(
    (c) => c.requestType === kind && c.email.toLowerCase() === email.trim().toLowerCase(),
  ).length;
}

export async function latestResetCode(target: EmulatorTarget, email: string): Promise<string | null> {
  return (await latestMail(target, email, "PASSWORD_RESET"))?.code ?? null;
}

export async function latestVerifyCode(target: EmulatorTarget, email: string): Promise<string | null> {
  return (await latestMail(target, email, "VERIFY_EMAIL"))?.code ?? null;
}

const MODE: Record<MailKind, string> = { PASSWORD_RESET: "resetPassword", VERIFY_EMAIL: "verifyEmail" };

/**
 * 코드를 이 앱에서 처리하는 주소(/reset). 남겨 둔 /reset 화면을 시험 · 개발할 때 쓴다.
 * 지금 실제 메일의 링크는 이 꼴이 아니다. Firebase 의 기본 화면(…/__/auth/action)으로 간다(README 「메일의 링크」).
 */
export function actionUrl(appOrigin: string, kind: MailKind, oobCode: string): string {
  return `${appOrigin}/reset?mode=${MODE[kind]}&oobCode=${encodeURIComponent(oobCode)}`;
}

export function resetUrl(appOrigin: string, oobCode: string): string {
  return actionUrl(appOrigin, "PASSWORD_RESET", oobCode);
}

export function verifyUrl(appOrigin: string, oobCode: string): string {
  return actionUrl(appOrigin, "VERIFY_EMAIL", oobCode);
}
