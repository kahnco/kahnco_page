// 고객 현황판의 규칙 시험(board/tests)을 「합친 규칙」으로 돌리기 위한 끼움 파일.
// board/tests/helpers.ts 는 board/firestore.rules · board/storage.rules 를 읽는다. 그 두 경로를 읽을 때만
// cto-board/firestore.rules · storage.rules(고객 현황판 규칙 + CTO 조각)를 대신 돌려준다. 시험 파일은 한 글자도 고치지 않는다.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";

const ctoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const boardDir = resolve(ctoDir, "../board");
const SWAP = new Map([
  [resolve(boardDir, "firestore.rules"), resolve(ctoDir, "firestore.rules")],
  [resolve(boardDir, "storage.rules"), resolve(ctoDir, "storage.rules")],
]);
export const swapped: string[] = [];

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const readFileSync = ((p: unknown, ...rest: unknown[]) => {
    const to = typeof p === "string" ? SWAP.get(resolve(p)) : undefined;
    if (to) swapped.push(to);
    return (fs.readFileSync as (...a: unknown[]) => unknown)(to ?? p, ...rest);
  }) as typeof fs.readFileSync;
  return { ...fs, default: { ...fs, readFileSync }, readFileSync };
});
