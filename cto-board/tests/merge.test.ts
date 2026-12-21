import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { HEADER, merge, PAIRS, unmerge } from "../scripts/merge-rules.ts";

describe("규칙 합치기", () => {
  for (const p of PAIRS) {
    const board = readFileSync(p.board, "utf8");
    const part = readFileSync(p.part, "utf8");
    const out = readFileSync(p.out, "utf8");
    test(`${p.out.split("/").pop()} 가 지금 원본과 조각으로 만든 것과 같다`, () => {
      expect(out).toBe(merge(board, part));
    });
    test(`${p.out.split("/").pop()} 에서 조각과 머리말을 빼면 고객 현황판 원본과 바이트 단위로 같다`, () => {
      expect(out).toContain(HEADER);
      expect(unmerge(out, part)).toBe(board);
    });
  }
  test("CTO 조각은 cto 로 시작하지 않는 경로를 만들지 않는다", () => {
    for (const p of PAIRS) {
      const part = readFileSync(p.part, "utf8");
      for (const m of part.matchAll(/match \/([^/{ ]+)/g)) expect(m[1]).toMatch(/^cto/);
    }
  });
});
