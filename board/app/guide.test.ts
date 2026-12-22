import { describe, expect, it } from "vitest";
import { toFaq, toGuide } from "./guide";

describe("프로젝트 문서의 guide · faq 읽기", () => {
  it("바른 값은 순서 그대로 옮긴다", () => {
    const guide = [
      { title: "서명", body: "링크를 열어 서명합니다." },
      { title: "자료", body: "아래를 보내 주십시오.", list: { title: "보내 주실 자료", items: ["로고", "사진"] } },
    ];
    expect(toGuide(guide)).toEqual(guide);
    expect(toFaq([{ q: "가?", a: "나." }, { q: "다?", a: "라." }])).toEqual([{ q: "가?", a: "나." }, { q: "다?", a: "라." }]);
  });

  it("필드가 없거나 모양이 다르면 버린다", () => {
    for (const v of [undefined, null, "글", 3, {}]) {
      expect(toGuide(v)).toEqual([]);
      expect(toFaq(v)).toEqual([]);
    }
    expect(toGuide([null, { title: "제목만" }, { title: "가", body: "나", list: { title: "빈 목록", items: [] } }])).toEqual([{ title: "가", body: "나" }]);
    expect(toFaq([null, { q: "답 없음" }, { q: "", a: "질문 없음" }])).toEqual([]);
  });
});
