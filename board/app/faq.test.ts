import { describe, expect, it } from "vitest";
import { FAQ } from "./faq";

describe("공용 「자주 묻는 질문」", () => {
  const entries = FAQ.flatMap((g) => g.entries);

  it("소제목 셋으로 묶여 있고, 빈 글이나 같은 질문이 없다", () => {
    expect(FAQ.map((g) => g.title)).toEqual(["개발자 계정 · 카드 준비", "비용 · 결제", "개발 진행 · 검수"]);
    for (const g of FAQ) expect(g.entries.length).toBeGreaterThan(0);
    for (const e of entries) expect([e.q.trim(), e.a.trim()]).not.toContain("");
    expect(new Set(entries.map((e) => e.q)).size).toBe(entries.length);
  });

  it("한 프로젝트에만 맞는 원화 금액이 없다(금액은 프로젝트의 「준비해 주실 것」에 적는다)", () => {
    for (const e of entries) expect(`${e.q} ${e.a}`).not.toMatch(/[0-9][0-9,]*\s*(만\s*)?원/);
  });
});
