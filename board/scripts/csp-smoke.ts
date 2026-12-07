// 실제로 올라갈 것과 같은 방법으로 빌드한 묶음이, 올라갈 응답 머리(CSP 등) 아래에서 도는지 본다. yarn test:board:csp
//
//   1) 지어낸 웹 설정값(csp-smoke-…)으로 빌드한다 → board/dist-smoke. 올리는 폴더(board/dist)는 건드리지 않는다.
//      에뮬레이터 연결 코드가 빠진, 실제와 같은 묶음이다(묶음 확인도 거친다).
//   2) 에뮬레이터를 띄우고, 묶음을 board/firebase.json 의 호스팅 설정대로 내어 주며(serve-dist.ts), 화면 시험을 돌린다.
//      묶음은 진짜 주소(https://…googleapis.com)로 요청하고, 시험이 그 요청을 받아 에뮬레이터로 넘긴다(e2e-csp/smoke.spec.ts).
//      CSP 는 브라우저가 요청을 보내기 전에 판정하므로, 머리가 필요한 주소를 막고 있으면 시험이 실패한다.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SMOKE_MARK } from "./check-bundle.ts";

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(boardDir, "dist-smoke");

/** 시험용 빌드의 설정값. 전부 지어낸 것이고 어느 프로젝트의 것도 아니다. */
export const SMOKE_ENV = {
  VITE_BOARD_FIREBASE_API_KEY: `${SMOKE_MARK}-key`,
  VITE_BOARD_FIREBASE_AUTH_DOMAIN: `${SMOKE_MARK}-project.firebaseapp.com`,
  VITE_BOARD_FIREBASE_PROJECT_ID: `${SMOKE_MARK}-project`,
  VITE_BOARD_FIREBASE_STORAGE_BUCKET: `${SMOKE_MARK}-project.firebasestorage.app`,
  VITE_BOARD_FIREBASE_APP_ID: `${SMOKE_MARK}-app`,
} as const;

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const done = spawnSync(command, args, { stdio: "inherit", env, cwd: resolve(boardDir, "..") });
  if (done.status !== 0) process.exit(done.status ?? 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run("yarn", ["-s", "tsc", "-p", "board/tsconfig.app.json"]);
  run("yarn", ["-s", "vite", "build", "--config", "board/vite.config.ts", "--outDir", out, "--emptyOutDir"], { ...process.env, ...SMOKE_ENV });
  run("node", ["board/scripts/check-bundle.ts", out]);
  run("node", ["board/scripts/emulators.ts", "exec", "auth,firestore,storage", "playwright test --config board/playwright.csp.config.ts"]);
}
