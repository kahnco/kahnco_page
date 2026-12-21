// 끼움 파일이 정말로 합친 규칙을 읽게 했는지 확인한다(가짜 통과 막기).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../board");

test("board/firestore.rules 를 읽으면 합친 규칙(CTO 조각 포함)이 나온다", () => {
  expect(readFileSync(resolve(boardDir, "firestore.rules"), "utf8")).toContain("match /cto_items/{id}");
  expect(readFileSync(resolve(boardDir, "storage.rules"), "utf8")).toContain("match /cto/{path=**}");
});
