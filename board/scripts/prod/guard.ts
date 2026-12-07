// 실제 프로젝트용 스크립트가 함께 쓰는 잠금 장치.
// 에뮬레이터용 잠금 장치(../emulator.ts)의 거울이다: 저쪽은 「에뮬레이터가 아니면 멈춤」, 이쪽은 「실제 프로젝트임을 스스로 밝히지 않으면 멈춤」.
//
// 실제 프로젝트에 닿는 조건(전부 맞아야 한다)
//   1) --project 를 명령에 직접 적었다. 환경 변수(GCLOUD_PROJECT)나 .firebaserc 의 기본값으로는 정하지 않는다.
//   2) 그 이름이 demo- 로 시작하지 않고, 아래 허용 목록에 있다.
//   3) 에뮬레이터 주소 환경 변수가 하나도 걸려 있지 않다(걸려 있으면 Admin SDK 가 에뮬레이터로 간다. 어디에 쓰는지 흐려진다).
//   4) 쓰는 명령이면 --i-understand-this-writes-to-production 을 적었다.
//   5) 모르는 옵션이 없다(--dry-run 을 --dryrun 으로 잘못 적으면 실제로 쓰게 되므로, 오타는 여기서 멈춘다).
// 아무것도 묻지 않는다. 조건이 맞지 않으면 요청을 하나도 보내지 않고 예외를 던진다.

/** 실제 프로젝트 허용 목록. 이 밖의 프로젝트에는 --project 를 적어도 닿지 않는다. */
export const ALLOWED_PROJECTS: readonly string[] = ["yourthoughts-5138d"];

/** 쓰는 명령에 반드시 적어야 하는 옵션. */
export const WRITE_FLAG = "--i-understand-this-writes-to-production";

/** 걸려 있으면 Admin SDK · 클라이언트가 에뮬레이터로 가는 환경 변수. */
export const EMULATOR_ENV = [
  "FIRESTORE_EMULATOR_HOST",
  "FIREBASE_AUTH_EMULATOR_HOST",
  "FIREBASE_STORAGE_EMULATOR_HOST",
  "STORAGE_EMULATOR_HOST",
  "FIREBASE_EMULATOR_HUB",
] as const;

type Env = Record<string, string | undefined>;

export interface ProdArgs {
  /** --project 로 적은 값. 적지 않았으면 undefined. */
  project?: string;
  /** 값이 없는 옵션(--dry-run 등). */
  flags: Set<string>;
  /** 값이 있는 옵션(--bucket 이름 등). */
  values: Map<string, string>;
  /** 옵션이 아닌 인자(이메일, 폴더). */
  positionals: string[];
}

export interface ProdTarget {
  /** production: 실제 프로젝트. emulator-test: 시험 실행기 안에서만 만들 수 있는 에뮬레이터 대상. */
  kind: "production" | "emulator-test";
  projectId: string;
}

/** 명령 줄을 읽는다. `--이름 값`과 `--이름=값` 둘 다 받는다. valueOptions 에 없는 옵션은 값 없는 옵션으로 본다. */
export function parseArgs(argv: readonly string[], valueOptions: readonly string[] = []): ProdArgs {
  const withValue = new Set(["--project", ...valueOptions]);
  const out: ProdArgs = { flags: new Set(), values: new Map(), positionals: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      out.positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!withValue.has(name)) {
      out.flags.add(arg);
      continue;
    }
    const value = eq === -1 ? argv[(i += 1)] : arg.slice(eq + 1);
    if (value === undefined || value === "" || value.startsWith("--")) {
      throw new Error(`거절: ${name} 뒤에 값이 없습니다.`);
    }
    if (name === "--project") out.project = value;
    else out.values.set(name, value);
  }
  return out;
}

/**
 * 실제 프로젝트에 닿아도 되는지 확인한다. 아니면 예외. 요청을 보내기 전에 반드시 부른다.
 * writes: 이 명령이 무엇이든 쓰는가. knownFlags: 이 명령이 아는 값 없는 옵션.
 */
export function assertProdTarget(
  args: ProdArgs,
  env: Env,
  options: { writes: boolean; knownFlags?: readonly string[] },
): ProdTarget {
  const known = new Set([WRITE_FLAG, ...(options.knownFlags ?? [])]);
  for (const flag of args.flags) {
    if (!known.has(flag)) throw new Error(`거절: 모르는 옵션 「${flag.split("=")[0]}」입니다. 오타가 아닌지 확인하세요.`);
  }
  if (!args.project) {
    throw new Error(
      `거절: --project 를 적지 않았습니다. 실제 프로젝트용 스크립트는 프로젝트 이름을 명령에 직접 적어야 합니다(예: --project ${ALLOWED_PROJECTS[0]}). 환경 변수나 .firebaserc 의 기본값은 쓰지 않습니다.`,
    );
  }
  if (/^demo-/.test(args.project)) {
    throw new Error(
      `거절: 「${args.project}」는 에뮬레이터용 이름(demo-)입니다. 에뮬레이터에는 yarn board:publish · board:admin-add 를 쓰세요.`,
    );
  }
  if (!ALLOWED_PROJECTS.includes(args.project)) {
    throw new Error(
      `거절: 「${args.project}」는 허용된 프로젝트가 아닙니다. 허용: ${ALLOWED_PROJECTS.join(", ")} (board/scripts/prod/guard.ts 의 ALLOWED_PROJECTS).`,
    );
  }
  for (const name of EMULATOR_ENV) {
    if (env[name]) {
      throw new Error(
        `거절: 환경 변수 ${name} 가 걸려 있습니다. 에뮬레이터 주소가 걸린 셸에서는 실제 프로젝트용 스크립트를 돌리지 않습니다(unset ${name}).`,
      );
    }
  }
  if (options.writes && !args.flags.has(WRITE_FLAG)) {
    throw new Error(`거절: 실제 프로젝트(${args.project})에 쓰는 명령입니다. 알고 하는 것이면 ${WRITE_FLAG} 를 붙이세요.`);
  }
  return { kind: "production", projectId: args.project };
}

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;

/** 지금 vitest 일꾼 안에서 돌고 있는가. 환경 변수만으로는 통과하지 못한다(일꾼이 심어 둔 전역 값도 본다). */
export function underTestRunner(env: Env = process.env, globals: object = globalThis): boolean {
  return env.VITEST === "true" && "__vitest_worker__" in globals;
}

/**
 * 시험 전용: 실제용 스크립트의 코드를 에뮬레이터에 대고 돌릴 대상을 만든다.
 * 시험 실행기(vitest) 안이 아니면 예외. 명령 줄에서는 이 함수에 닿는 길이 없다.
 * 에뮬레이터 쪽 조건은 실제 쪽의 반대다: demo- 이름이어야 하고, 에뮬레이터 주소 셋이 모두 내 컴퓨터를 가리켜야 하며,
 * 실제 서버 자격(GOOGLE_APPLICATION_CREDENTIALS)이 걸려 있으면 안 된다.
 */
export function emulatorTestTarget(env: Env = process.env, globals: object = globalThis): ProdTarget {
  if (!underTestRunner(env, globals)) {
    throw new Error("거절: 에뮬레이터 대상은 시험 실행기(vitest) 안에서만 만들 수 있습니다.");
  }
  const projectId = env.GCLOUD_PROJECT ?? "";
  if (!/^demo-[a-z0-9-]+$/.test(projectId)) {
    throw new Error(`거절: 시험 대상의 프로젝트 이름 「${projectId}」가 demo- 로 시작하지 않습니다.`);
  }
  for (const name of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) {
    if (!LOOPBACK.test(env[name] ?? "")) {
      throw new Error(`거절: 시험 대상은 ${name} 가 내 컴퓨터의 에뮬레이터를 가리켜야 합니다.`);
    }
  }
  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error("거절: GOOGLE_APPLICATION_CREDENTIALS 가 걸린 셸에서는 에뮬레이터 시험을 돌리지 않습니다.");
  }
  return { kind: "emulator-test", projectId };
}

/**
 * 저장소(버킷) 이름을 확인한다. 그 프로젝트의 기본 저장소 이름만 받는다
 * ({프로젝트}.firebasestorage.app 또는 예전 꼴 {프로젝트}.appspot.com). 다른 프로젝트의 저장소에 쓰는 길을 막는다.
 */
export function assertBucket(target: ProdTarget, bucket: string | undefined): string {
  if (!bucket) {
    throw new Error(
      "거절: 저장소 이름이 없습니다. --bucket 으로 적거나 board/.env.production.local 의 VITE_BOARD_FIREBASE_STORAGE_BUCKET 에 넣으세요.",
    );
  }
  if (bucket !== `${target.projectId}.firebasestorage.app` && bucket !== `${target.projectId}.appspot.com`) {
    throw new Error(`거절: 저장소 「${bucket}」는 프로젝트 ${target.projectId} 의 기본 저장소 이름이 아닙니다.`);
  }
  return bucket;
}

/**
 * 이메일을 가려서 적는다. 「s…@example.com」처럼 @ 앞은 첫 글자만 남긴다.
 * 실제용 스크립트는 인자로 받은 이메일을 화면에 그대로 찍지 않고, 파일에도 적지 않는다.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "(이메일 모양이 아님)";
  return `${email[0]}${"*".repeat(Math.min(Math.max(at - 1, 1), 6))}${email.slice(at)}`;
}
