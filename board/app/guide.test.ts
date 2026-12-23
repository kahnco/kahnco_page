import { describe, expect, it } from "vitest";
import { fileKeys, sendKeys, splitSteps, toGuide } from "./guide";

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

describe("단계의 제출 칸 읽기", () => {
  it("옛 upload 는 파일 칸으로, submit 은 모양이 맞는 칸만 옮긴다", () => {
    const submit = [
      { kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" },
      { kind: "done", key: "duns-done", hint: "메모" },
      { kind: "file", key: "logo", label: "로고" },
    ];
    expect(toGuide([{ title: "가", body: "나", upload: "brand", submit }])).toEqual([{ title: "가", body: "나", submit: [{ kind: "file", key: "brand" }, ...submit] }]);
    const bad = [{ kind: "text", key: "a" }, { kind: "x", key: "b" }, { kind: "done", key: "Bad Key" }, { kind: "done", key: "brand" }, { kind: "text", key: "c", label: "다", format: "phone" }, null];
    expect(toGuide([{ title: "가", body: "나", upload: "brand", submit: bad }])).toEqual([{ title: "가", body: "나", submit: [{ kind: "file", key: "brand" }, { kind: "text", key: "c", label: "다" }] }]);
    const step = toGuide([{ title: "가", body: "나", submit }])[0];
    expect([fileKeys(step), sendKeys(step)]).toEqual([["logo"], ["duns", "duns-done"]]);
  });
});

describe("절차 나누기", () => {
  const steps = (...done: boolean[]) => done.map((d) => ({ title: "가", body: "나", ...(d ? { done: true as const } : {}) }));
  it.each([
    ["아무것도 안 끝남", [false, false, false], { now: 0, left: [0, 1, 2], done: [] }],
    ["사이에 끝난 단계가 있어도 순서대로 나눈다", [true, false, true, false], { now: 1, left: [1, 3], done: [0, 2] }],
    ["마지막 하나만 남음", [true, false], { now: 1, left: [1], done: [0] }],
    ["전부 끝남", [true, true], { now: -1, left: [], done: [0, 1] }],
    ["단계 없음", [], { now: -1, left: [], done: [] }],
  ])("%s", (_, done, want) => expect(splitSteps(steps(...done))).toEqual(want));
});
