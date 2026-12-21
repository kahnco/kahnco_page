// CTO 보고판 에뮬레이터. 고객 현황판 에뮬레이터(board/firebase.json, 4941 · 8941 · 9941 · 9942)와 포트가 겹치지 않아 함께 띄울 수 있다.
//   node cto-board/scripts/emulators.ts start auth,firestore,storage
//   node cto-board/scripts/emulators.ts exec firestore,storage "<명령>"
// 규칙은 합친 파일(cto-board/firestore.rules · storage.rules)을 쓴다. 프로젝트 이름은 demo- 라 실제 프로젝트에 닿지 않는다.
// Storage 에뮬레이터가 멈추는 버릇을 고치는 끼움 코드는 고객 현황판 것을 그대로 쓴다.

import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeOptionsWithPreload } from "../../board/scripts/emulators.ts";

export const CTO_PROJECT_ID = "demo-kahnco-cto";
const CONFIG = resolve(dirname(fileURLToPath(import.meta.url)), "../firebase.json");

const [mode, only, command] = process.argv.slice(2);
if ((mode !== "start" && mode !== "exec") || !only || !/^[a-z,]+$/.test(only) || (mode === "exec") !== Boolean(command)) {
  console.error('쓰는 법: node cto-board/scripts/emulators.ts start <에뮬레이터들>  /  exec <에뮬레이터들> "<명령>"');
  process.exit(1);
}
const child = spawn(
  "firebase",
  [`emulators:${mode}`, "--config", CONFIG, "--project", CTO_PROJECT_ID, "--only", only, ...(command ? [command] : [])],
  { stdio: "inherit", env: { ...process.env, NODE_OPTIONS: nodeOptionsWithPreload(process.env.NODE_OPTIONS) } },
);
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => { if (!process.stdin.isTTY) child.kill("SIGINT"); });
child.on("error", (err) => { console.error(`firebase CLI 를 띄우지 못했습니다: ${err.message}`); process.exit(1); });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
