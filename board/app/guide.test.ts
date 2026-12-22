import { describe, expect, it } from "vitest";
import { toGuide } from "./guide";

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
