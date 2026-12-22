import { describe, expect, it } from "vitest";
import { stageLine, stageSteps, toStages } from "./stages";

describe("단계 줄", () => {
  const stages = [{ title: "계약", when: "12월" }, { title: "설계", now: true as const }, { title: "제출" }];

  it("바른 값은 순서 그대로 옮기고, 지금보다 앞은 끝난 단계다", () => {
    expect(toStages(stages)).toEqual(stages);
    expect(stageSteps(stages, false)).toEqual(["done", "now", "next"]);
    expect(stageSteps(stages, true)).toEqual(["done", "done", "done"]);
  });

  it("아래 한 줄은 몇 번째 단계인지와 다음 단계를 말한다", () => {
    const line = (list: Parameters<typeof stageLine>[0], finished = false) => {
      const l = stageLine(list, finished);
      return l && l.at + l.rest;
    };
    const six = [{ title: "계약", when: "12월", now: true as const }, { title: "설계 · 디자인", when: "1~3일차" }, { title: "제출", when: "30일차" }];
    expect(line(six)).toBe("1 / 3 단계 · 계약 · 다음은 설계 · 디자인(착수 1~3일차)");
    // 날짜로 적은 때에는 「착수」를 붙이지 않고, 때가 없으면 괄호도 없다.
    expect(line([{ title: "가", now: true }, { title: "나", when: "4주차" }])).toBe("1 / 2 단계 · 가 · 다음은 나(4주차)");
    expect(line(stages)).toBe("2 / 3 단계 · 설계 · 다음은 제출");
    expect(line([{ title: "가" }, { title: "나", now: true }])).toBe("2 / 2 단계 · 나 · 마지막 단계입니다");
    expect(line(stages, true)).toBeNull();
    expect(line([])).toBeNull();
  });

  it("없거나 모양이 다르거나 지금 단계가 하나가 아니면 그리지 않는다", () => {
    for (const v of [undefined, null, "글", {}, [], [{ title: "가" }], [{ title: "가", now: true }, { title: "나", now: true }], [{ now: true }]]) {
      expect(toStages(v)).toEqual([]);
    }
    expect(toStages([null, { title: "가", when: 3, now: true }])).toEqual([{ title: "가", now: true }]);
  });
});
