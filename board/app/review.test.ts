import { describe, expect, it } from "vitest";
import { inOrder, toReview } from "./review";

describe("질문의 버전", () => {
  it("고친 것이 먼저 오고, 번호는 원래 자리 그대로다", () => {
    expect(inOrder(["a", "b", "c", "d"], [4, 2]).map((p) => [p.id, p.n, p.fixed])).toEqual([
      ["b", 2, true],
      ["d", 4, true],
      ["a", 1, false],
      ["c", 3, false],
    ]);
    expect(inOrder(["a", "b"]).map((p) => p.n)).toEqual([1, 2]);
  });

  it("review 가 없거나 그림이 없으면 여느 질문이다. 빠진 값은 빈 것으로 읽는다", () => {
    for (const v of [undefined, null, "글", [], { now: "2차" }]) expect(toReview(v)).toBeUndefined();
    expect(toReview({ now: "2차", pics: ["a", 3], past: [{ name: "1차" }] })).toEqual({ now: "2차", fixes: [], marked: [], pics: ["a"], past: [{ name: "1차", said: [], pics: [] }] });
  });
});
