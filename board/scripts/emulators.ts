// 현황판 에뮬레이터를 띄우는 한 곳. yarn board:emulators · test:rules · test:board:e2e · test:board:prod 가 모두 이 길로 띄운다.
//
// 쓰는 법
//   node board/scripts/emulators.ts start <에뮬레이터들>            예: start auth,firestore,storage
//   node board/scripts/emulators.ts exec <에뮬레이터들> "<명령>"    띄우고, 명령을 돌리고, 끈다
//
// 하는 일은 둘이다.
//   1) 설정 파일과 프로젝트 이름을 고정한다(board/firebase.json, demo-kahnco-board). demo- 이름은 실제 프로젝트에 닿지 않는다.
//   2) Storage 에뮬레이터가 멈추는 버릇을 고치는 끼움 코드를 firebase CLI 프로세스에 싣는다(storage-rules-lines.cjs).

import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PROJECT_ID } from "./emulator.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const PRELOAD = resolve(here, "storage-rules-lines.cjs");
const CONFIG = resolve(here, "../firebase.json");

/** firebase CLI 에 넘길 인자. */
export function emulatorArgs(mode: string | undefined, only: string | undefined, command?: string): string[] {
  if ((mode !== "start" && mode !== "exec") || !only || !/^[a-z,]+$/.test(only) || (mode === "exec") !== Boolean(command)) {
    throw new Error('쓰는 법: node board/scripts/emulators.ts start <에뮬레이터들>  /  exec <에뮬레이터들> "<명령>"');
  }
  return [`emulators:${mode}`, "--config", CONFIG, "--project", DEFAULT_PROJECT_ID, "--only", only, ...(command ? [command] : [])];
}

/** 끼움 코드를 실은 NODE_OPTIONS. 원래 있던 값은 그대로 둔다. 경로에 빈칸이 있어도 되게 따옴표로 싼다. */
export function nodeOptionsWithPreload(current: string | undefined, preload = PRELOAD): string {
  return `${current ?? ""} --require ${JSON.stringify(preload)}`.trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let args: string[];
  try {
    args = emulatorArgs(process.argv[2], process.argv[3], process.argv[4]);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
  const child = spawn("firebase", args, {
    stdio: "inherit",
    env: { ...process.env, NODE_OPTIONS: nodeOptionsWithPreload(process.env.NODE_OPTIONS) },
  });
  // 끄라는 신호는 firebase CLI 에 넘긴다(에뮬레이터를 스스로 정리하고 끝난다).
  // 터미널의 Ctrl-C 는 CLI 에도 바로 가므로 넘기지 않는다(두 번 받으면 CLI 가 정리를 건너뛸 수 있다).
  process.on("SIGTERM", () => child.kill("SIGTERM"));
  process.on("SIGINT", () => {
    if (!process.stdin.isTTY) child.kill("SIGINT");
  });
  child.on("error", (err) => {
    console.error(`firebase CLI 를 띄우지 못했습니다: ${err.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
