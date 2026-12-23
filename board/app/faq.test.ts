import { expect, it } from "vitest";
import { FAQ } from "./faq";

it("빈 글이나 같은 질문이 없고, 가장 자주 묻는 다섯이 맨 앞에 있다", () => {
  for (const e of FAQ) expect([e.q.trim(), e.a.trim()]).not.toContain("");
  expect(new Set(FAQ.map((e) => e.q)).size).toBe(FAQ.length);
  expect(FAQ.slice(0, 5).map((e) => e.q)).toEqual([
    "D-U-N-S 번호가 무엇이고, 어디서 받나요?",
    "어떤 이메일로 가입하는 게 좋나요?",
    "계정이 늦게 나오면 개발도 늦어지나요?",
    "서버 비용은 얼마나 드나요?",
    "테스트 앱은 어떻게 받아 보나요?",
  ]);
});

it("한 프로젝트에만 맞는 원화 금액이 없다", () => {
  for (const e of FAQ) expect(`${e.q} ${e.a}`).not.toMatch(/[0-9][0-9,]*\s*(만\s*)?원/);
});
