// 실제 프로젝트에 관리자 권한(Admin SDK)으로 붙는다. 붙기 전에 잠금 장치(guard.ts)를 통과한 대상만 받는다.
//
// 자격은 Application Default Credentials 로만 얻는다. 둘 가운데 하나를 셸에 걸어 둔다.
//   ① 서비스 계정 키: export GOOGLE_APPLICATION_CREDENTIALS=/리포 밖/어딘가/key.json
//   ② 사용자 자격:    gcloud auth application-default login
// 이 스크립트는 키 파일을 직접 열거나 내용을 찍지 않는다(경로를 Google 인증 라이브러리에 넘길 뿐이다).

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateKeyPairSync } from "node:crypto";
import { applicationDefault, cert, deleteApp, initializeApp, type App, type Credential } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { ProdArgs, ProdTarget } from "./guard.ts";

export type Bucket = ReturnType<ReturnType<typeof getStorage>["bucket"]>;

export interface ProdConnection {
  target: ProdTarget;
  db: Firestore;
  auth: Auth;
  /** 저장소. 이름을 주지 않고 붙었으면 쓰려는 순간 예외. */
  bucket(): Bucket;
  close(): Promise<void>;
}

let serial = 0;
let throwaway: Credential | undefined;

/**
 * 시험(에뮬레이터)용 자격. 그 자리에서 만든, 어디에도 등록되지 않은 열쇠다.
 * 이 컴퓨터에 있는 진짜 자격(Application Default Credentials)을 찾지도 읽지도 않게 한다. 에뮬레이터는 자격을 확인하지 않는다.
 */
function throwawayCredential(projectId: string): Credential {
  if (!throwaway) {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    throwaway = cert({ projectId, clientEmail: `emulator-test@${projectId}.iam.gserviceaccount.com`, privateKey });
  }
  return throwaway;
}

/** 대상에 붙는다. bucketName 은 파일을 다루는 명령만 준다. */
export function connect(target: ProdTarget, bucketName?: string): ProdConnection {
  const app: App = initializeApp(
    {
      projectId: target.projectId,
      ...(bucketName ? { storageBucket: bucketName } : {}),
      credential: target.kind === "production" ? applicationDefault() : throwawayCredential(target.projectId),
    },
    `board-prod-${(serial += 1)}`,
  );
  const db = getFirestore(app);
  // 값이 없는 필드(undefined)는 적지 않는다. 에뮬레이터용 판 올리기와 같은 문서가 되게 한다.
  db.settings({ ignoreUndefinedProperties: true });
  return {
    target,
    db,
    auth: getAuth(app),
    bucket() {
      if (!bucketName) throw new Error("거절: 저장소 이름 없이 붙었습니다.");
      return getStorage(app).bucket(bucketName);
    },
    close: () => deleteApp(app),
  };
}

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** 빌드가 읽는 것과 같은 파일. 커밋되지 않는다(.gitignore 의 .env*.local). */
export const ENV_FILE = resolve(boardDir, ".env.production.local");

/** `이름=값` 줄을 읽는다. 따옴표는 뗀다. 파일이 없으면 빈 것. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const hit = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (hit && !line.trim().startsWith("#")) out[hit[1]] = hit[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

/**
 * 웹 설정값 하나를 찾는다: 환경 변수 → board/.env.production.local. 없으면 undefined.
 * 값은 돌려줄 뿐 찍지 않는다.
 */
export function webConfigValue(name: string, env: Record<string, string | undefined> = process.env, file = ENV_FILE): string | undefined {
  if (env[name]) return env[name];
  try {
    return parseEnvFile(readFileSync(file, "utf8"))[name] || undefined;
  } catch {
    return undefined;
  }
}

/** 저장소 이름: --bucket → 환경 변수 → board/.env.production.local. */
export function bucketNameFrom(args: ProdArgs, env: Record<string, string | undefined> = process.env, file = ENV_FILE): string | undefined {
  return args.values.get("--bucket") ?? webConfigValue("VITE_BOARD_FIREBASE_STORAGE_BUCKET", env, file);
}

/** 명령 줄 실행의 끝: 오류는 한 줄로 찍고 종료 코드 1. 자격 · 키의 내용은 오류에도 싣지 않는다. */
export function exitWith(err: unknown): never {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
