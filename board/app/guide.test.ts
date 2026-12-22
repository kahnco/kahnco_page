import { describe, expect, it } from "vitest";
import { firstLook, toGuide } from "./guide";

describe("프로젝트 문서의 guide 읽기", () => {
  it("바른 값은 순서 그대로 옮긴다", () => {
    const guide = [
      { title: "서명", body: "링크를 열어 서명합니다.", done: true as const },
      { title: "자료", body: "아래를 보내 주십시오.", list: { title: "보내 주실 자료", items: ["로고", "사진"] } },
    ];
    expect(toGuide(guide)).toEqual(guide);
  });

  it("필드가 없거나 모양이 다르면 버린다", () => {
    for (const v of [undefined, null, "글", 3, {}]) expect(toGuide(v)).toEqual([]);
    expect(toGuide([null, { title: "제목만" }, { title: "다", body: "라", done: "끝" }, { title: "가", body: "나", list: { title: "빈 목록", items: [] } }])).toEqual([{ title: "다", body: "라" }, { title: "가", body: "나" }]);
  });
});

describe("처음에 보일 단계", () => {
  const steps = (...done: boolean[]) => done.map((d) => ({ title: "가", body: "나", ...(d ? { done: true as const } : {}) }));
  it.each([
    ["아무것도 안 끝남", [false, false, false], { now: 0, next: 1 }],
    ["사이에 끝난 단계가 있으면 건너뛴다", [true, false, true, false], { now: 1, next: 3 }],
    ["마지막 하나만 남음", [true, false], { now: 1, next: -1 }],
    ["전부 끝남", [true, true], { now: -1, next: -1 }],
  ])("%s", (_, done, want) => expect(firstLook(steps(...done))).toEqual(want));
});
