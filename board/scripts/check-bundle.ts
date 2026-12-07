// 빌드한 묶음(board/dist)에 들어가면 안 되는 것이 없는지 본다. yarn build:board 의 마지막 단계이고,
// 호스팅을 올리기 직전에도 한 번 더 돈다(board/firebase.json 의 predeploy, --deploy).
//
// 쓰는 법
//   node board/scripts/check-bundle.ts [폴더]            들어가면 안 되는 것만 본다
//   node board/scripts/check-bundle.ts [폴더] --deploy   거기에 더해: 실제 프로젝트의 설정으로 빌드한 묶음인가
//
// 들어가면 안 되는 것: 에뮬레이터 주소 · 포트 · demo- 이름, 에뮬레이터 연결 코드, 개발용 도우미, 지어낸 이메일,
// 관리자 권한 코드(firebase-admin) · 실제용 스크립트의 글자, 시험용 빌드의 설정값.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PROJECT_ID } from "./emulator.ts";
import { ADMIN, INVITED, INVITED_B, PEOPLE, STRANGER } from "./fixtures.ts";
import { ALLOWED_PROJECTS } from "./prod/guard.ts";

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** 시험용 빌드(yarn test:board:csp)가 쓰는 지어낸 설정값의 머리글자. 이 값으로 만든 묶음은 올리지 않는다. */
export const SMOKE_MARK = "csp-smoke";

const FIXTURE_DOMAINS = [...new Set([...Object.values(PEOPLE), ADMIN, STRANGER, INVITED, INVITED_B].map((p) => p.email.split("@")[1]))];

/** 묶음에 있으면 안 되는 글자들. */
export function forbiddenMarkers(): string[] {
  const emulators = JSON.parse(readFileSync(resolve(boardDir, "firebase.json"), "utf8")).emulators as Record<string, { port?: number }>;
  const ports = Object.values(emulators)
    .map((e) => e.port)
    .filter((p): p is number => typeof p === "number")
    .map((p) => `:${p}`);
  return [
    "127.0.0.1",
    ...ports,
    DEFAULT_PROJECT_ID,
    "demo-api-key",
    // 화면 코드가 에뮬레이터에 붙는 호출. (Firestore SDK 안의 안내 문장에는 connectFirestoreEmulator 라는 글자가 원래 들어 있어 보지 않는다.
    // 화면 코드의 호출이 빠졌는지는 위의 주소 · 포트 · 이름으로 안다.)
    "connectAuthEmulator",
    "__BOARD_EMULATOR__",
    "oobCodes",
    "latestMail",
    "mail-link",
    "Bearer owner",
    // 지어낸 이메일의 도메인(씨앗 자료). 입력 칸의 예시 글자 name@example.com 은 화면의 것이라 괜찮다.
    ...FIXTURE_DOMAINS,
    "firebase-admin",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "zz-verify-",
    "i-understand-this-writes",
  ];
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** 문제를 한국어 문장으로 모아 돌려준다. 없으면 빈 목록. */
export function checkBundle(dir: string, options: { deploy?: boolean } = {}): string[] {
  let files: string[];
  try {
    files = filesUnder(dir);
  } catch {
    return [`「${dir}」가 없습니다. 먼저 yarn build:board 로 빌드하세요.`];
  }
  if (!files.some((f) => relative(dir, f) === "index.html")) return [`「${dir}」에 index.html 이 없습니다. 먼저 yarn build:board 로 빌드하세요.`];
  const problems: string[] = [];
  const texts = files.filter((f) => /\.(js|mjs|css|html|json|map|txt)$/.test(f)).map((f) => ({ name: relative(dir, f), text: readFileSync(f, "utf8") }));
  for (const marker of forbiddenMarkers()) {
    for (const { name, text } of texts) {
      if (text.includes(marker)) problems.push(`${name}: 묶음에 들어가면 안 되는 「${marker}」가 있습니다.`);
    }
  }
  if (options.deploy) {
    const all = texts.map((t) => t.text).join("\n");
    if (all.includes(SMOKE_MARK)) problems.push(`시험용 설정값(${SMOKE_MARK})으로 빌드한 묶음입니다. yarn build:board 로 다시 빌드하세요.`);
    if (!ALLOWED_PROJECTS.some((id) => all.includes(`"${id}"`))) {
      problems.push(`실제 프로젝트(${ALLOWED_PROJECTS.join(", ")})의 설정으로 빌드한 묶음이 아닙니다. board/.env.production.local 을 확인하고 yarn build:board 로 다시 빌드하세요.`);
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const dir = resolve(args.find((a) => !a.startsWith("--")) ?? resolve(boardDir, "dist"));
  const problems = checkBundle(dir, { deploy: args.includes("--deploy") });
  if (problems.length > 0) {
    console.error(`현황판 묶음 확인: 문제 ${problems.length}건. 이 묶음은 올리지 않습니다.`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`현황판 묶음 확인: 통과 (${relative(process.cwd(), dir) || "."})`);
}
