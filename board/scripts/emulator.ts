// 에뮬레이터에만 닿게 하는 잠금 장치와 에뮬레이터 REST 도우미.
// 이 폴더의 스크립트는 실제 Firebase 프로젝트에 절대 닿지 않아야 한다.
// 주소는 언제나 board/firebase.json 의 에뮬레이터 포트에서 만들고,
// 아래 확인을 통과하지 못하면 아무 요청도 보내지 않고 멈춘다.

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
  for (const [name, hp] of [
    ["auth", target.auth],
    ["firestore", target.firestore],
  ] as const) {
    if (!LOOPBACK_HOSTS.has(hp.host)) {
      throw new Error(`거절: ${name} 주소 "${hp.host}" 는 내 컴퓨터가 아닙니다.`);
    }
    if (!Number.isInteger(hp.port) || hp.port <= 0 || hp.port === 443 || hp.port === 80) {
      throw new Error(`거절: ${name} 포트 "${hp.port}" 는 에뮬레이터 포트가 아닙니다.`);
    }
  }
  for (const name of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"]) {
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
  account: { uid: string; email: string; password: string; name?: string },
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
        emailVerified: true,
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

interface OobCode {
  email: string;
  requestType: string;
  oobCode: string;
  oobLink: string;
}

/**
 * 에뮬레이터가 「보낸 것으로 친」 비밀번호 설정 메일의 코드를 꺼낸다. 가장 나중 것.
 * 에뮬레이터는 실제로 메일을 보내지 않으므로 시험은 이 길로 코드를 얻는다.
 */
export async function latestResetCode(
  target: EmulatorTarget,
  email: string,
): Promise<string | null> {
  assertEmulatorTarget(target);
  const body = (await call(
    `${baseUrl(target.auth)}/emulator/v1/projects/${target.projectId}/oobCodes`,
    { method: "GET" },
  )) as { oobCodes?: OobCode[] };
  const mine = (body.oobCodes ?? []).filter(
    (c) => c.requestType === "PASSWORD_RESET" && c.email.toLowerCase() === email.toLowerCase(),
  );
  return mine.length ? mine[mine.length - 1].oobCode : null;
}

/** 화면이 받는 비밀번호 설정 주소. 실제 메일 속 링크와 같은 꼴이다. */
export function resetUrl(appOrigin: string, oobCode: string): string {
  return `${appOrigin}/reset?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`;
}
