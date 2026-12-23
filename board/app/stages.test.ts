import { describe, expect, it } from "vitest";
import { stageSteps, toStages } from "./stages";

describe("단계 줄", () => {
  const stages = [{ title: "계약", when: "12월" }, { title: "설계", now: true as const }, { title: "제출" }];

  it("바른 값은 순서 그대로 옮기고, 지금보다 앞은 끝난 단계다", () => {
    expect(toStages(stages)).toEqual(stages);
    expect(stageSteps(stages, false)).toEqual(["done", "now", "next"]);
    expect(stageSteps(stages, true)).toEqual(["done", "done", "done"]);
  });

  it("없거나 모양이 다르거나 지금 단계가 하나가 아니면 그리지 않는다", () => {
    for (const v of [undefined, null, "글", {}, [], [{ title: "가" }], [{ title: "가", now: true }, { title: "나", now: true }], [{ now: true }]]) {
      expect(toStages(v)).toEqual([]);
    }
    expect(toStages([null, { title: "가", when: 3, now: true }])).toEqual([{ title: "가", now: true }]);
  });
});
