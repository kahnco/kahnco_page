import { describe, expect, it } from "vitest";
import {
  answerLine,
  currentAnswers,
  draftProblem,
  OTHER,
  ownOptions,
  freshAt,
  needsRecount,
  openQuestions,
  recordLines,
  unansweredCount,
  type AnswerView,
} from "./answers";

const items = [
  { id: "done-1", kind: "done", title: "끝난 일" },
  { id: "ask-old", kind: "ask", title: "예전 질문", short: "예전 것", closed: true },
  { id: "ask-a", kind: "ask", title: "질문 가", short: "가" },
  { id: "ask-b", kind: "ask", title: "질문 나" },
];

const answer = (id: string, itemId: string, at: number, more: Partial<AnswerView> = {}): AnswerView => ({
  id,
  itemId,
  choice: "하나",
  memo: "",
  byName: "윤서진",
  byEmail: "seojin@motungi.example.com",
  at,
  ...more,
});

describe("지금 답을 받는 질문", () => {
  it("ask 항목 가운데 끝낸 것(closed)을 뺀 것, 놓인 순서 그대로", () => {
    expect(openQuestions(items).map((q) => q.id)).toEqual(["ask-a", "ask-b"]);
  });
});

describe("지금의 답 — 질문마다 가장 나중 답", () => {
  it("답이 없으면 비어 있다", () => {
    expect(currentAnswers([])).toEqual({});
  });

  it("같은 질문에 답이 여럿이면 시각이 가장 나중인 것", () => {
    const list = [answer("1", "ask-a", 100), answer("2", "ask-a", 300, { choice: "둘" }), answer("3", "ask-a", 200)];
    expect(currentAnswers(list)["ask-a"].id).toBe("2");
  });

  it("목록의 순서가 뒤섞여 있어도 시각으로 고른다", () => {
    const list = [answer("late", "ask-a", 900), answer("early", "ask-a", 100)];
    expect(currentAnswers(list)["ask-a"].id).toBe("late");
  });

  it("시각이 같으면 목록에서 뒤에 있는 것", () => {
    const list = [answer("1", "ask-a", 100), answer("2", "ask-a", 100)];
    expect(currentAnswers(list)["ask-a"].id).toBe("2");
  });

  it("다른 사람이 나중에 보낸 답이 지금의 답이 된다", () => {
    const list = [answer("1", "ask-a", 100), answer("2", "ask-a", 200, { byName: "한도현", byEmail: "dohyun@motungi.example.com" })];
    expect(currentAnswers(list)["ask-a"].byName).toBe("한도현");
  });

  it("질문마다 따로 고른다", () => {
    const now = currentAnswers([answer("1", "ask-a", 100), answer("2", "ask-b", 50)]);
    expect([now["ask-a"].id, now["ask-b"].id]).toEqual(["1", "2"]);
  });

  it("방금 보낸 답의 시각은 이미 받은 어떤 답보다도 나중이다(화면의 시계가 늦어도)", () => {
    const earlier = [answer("1", "ask-a", 5_000)];
    expect(freshAt(earlier, 1_000)).toBe(5_001);
    expect(freshAt(earlier, 9_000)).toBe(9_000);
    expect(freshAt([], 1_000)).toBe(1_000);
    const again = answer("2", "ask-a", freshAt(earlier, 1_000), { fresh: true });
    expect(currentAnswers([...earlier, again])["ask-a"].id).toBe("2");
  });
});

describe("결정해 주실 사항의 건수 — 아직 아무도 답하지 않은 질문", () => {
  it("답이 없으면 열린 질문 전부", () => {
    expect(unansweredCount(items, [])).toBe(2);
  });

  it("답이 달린 질문은 빠진다. 같은 질문에 답이 여럿이어도 한 번만 빠진다", () => {
    expect(unansweredCount(items, [answer("1", "ask-a", 1), answer("2", "ask-a", 2)])).toBe(1);
  });

  it("모두 답하면 0", () => {
    expect(unansweredCount(items, [answer("1", "ask-a", 1), answer("2", "ask-b", 2)])).toBe(0);
  });

  it("끝낸 질문 · 사라진 질문 · 질문이 아닌 항목에 달린 답은 세지 않는다", () => {
    const stray = [answer("1", "ask-old", 1), answer("2", "gone", 2), answer("3", "done-1", 3)];
    expect(unansweredCount(items, stray)).toBe(2);
  });

  it("질문이 없으면 0", () => {
    expect(unansweredCount([{ id: "t", kind: "todo", title: "남은 일" }], [])).toBe(0);
  });
});

describe("정한 것 기록", () => {
  it("답 전부를 나중 것부터. 바뀌기 전의 답도 남는다", () => {
    const list = [
      answer("1", "ask-a", 100, { choice: "처음" }),
      answer("2", "ask-old", 50, { choice: "옛날" }),
      answer("3", "ask-a", 300, { choice: "바꿈", memo: "생각이 바뀜", fresh: true }),
    ];
    expect(recordLines(items, list).map((l) => [l.id, l.label, l.text, l.fresh])).toEqual([
      ["3", "가", "바꿈 · 메모: 생각이 바뀜", true],
      ["1", "가", "처음", false],
      ["2", "예전 것", "옛날", false],
    ]);
  });

  it("짧은 이름이 없으면 질문 글, 질문이 판에서 사라졌으면 빈 이름", () => {
    const lines = recordLines(items, [answer("1", "ask-b", 1), answer("2", "gone", 2)]);
    expect(lines.map((l) => l.label)).toEqual(["", "질문 나"]);
  });

  it("누가 보냈는지 함께 싣는다", () => {
    expect(recordLines(items, [answer("1", "ask-a", 1, { byName: "한도현" })])[0].byName).toBe("한도현");
  });

  it("한 줄의 글: 선택지, 선택지 + 메모, 메모만", () => {
    expect(answerLine({ choice: "30분 간격", memo: "" })).toBe("30분 간격");
    expect(answerLine({ choice: "30분 간격", memo: "주말에는 1시간" })).toBe("30분 간격 · 메모: 주말에는 1시간");
    expect(answerLine({ choice: "", memo: "버튼이 작다" })).toBe("메모: 버튼이 작다");
    expect(answerLine({ choice: OTHER, memo: "15분 간격" })).toBe("다른 의견: 15분 간격");
  });
});

describe("보내기 전에 보는 것", () => {
  it("선택지도 메모도 없으면(빈칸만 있어도) 보내지 않는다", () => {
    expect(draftProblem("", "")).toBe("empty");
    expect(draftProblem("", "   \n ")).toBe("empty");
  });

  it("「다른 의견」은 글이 있어야 보낸다", () => {
    expect(draftProblem(OTHER, "")).toBe("empty");
    expect(draftProblem(OTHER, "  \n ")).toBe("empty");
    expect(draftProblem(OTHER, "15분 간격")).toBeNull();
  });

  it("판에 적힌 「기타」 같은 선택지는 빼고, 이름만 비슷한 것은 남긴다", () => {
    const left = (...labels: string[]) => ownOptions(labels.map((label) => ({ label }))).map((o) => o.label);
    expect(left("A4 프린터", "기타", "기타(직접 입력)", "기타 · 메모", "다른 의견", "직접 입력")).toEqual(["A4 프린터"]);
    expect(left("기타 연주", "기타리스트", "다른 의견 받기")).toEqual(["기타 연주", "기타리스트", "다른 의견 받기"]);
  });

  it("선택지만, 메모만, 둘 다 — 어느 것이든 된다", () => {
    expect(draftProblem("30분 간격", "")).toBeNull();
    expect(draftProblem("", "주말에는 1시간")).toBeNull();
    expect(draftProblem("30분 간격", "주말에는 1시간")).toBeNull();
  });

  it("규칙의 길이 한도를 넘으면 보내지 않는다", () => {
    expect(draftProblem("", "가".repeat(2000))).toBeNull();
    expect(draftProblem("", "가".repeat(2001))).toBe("long");
    expect(draftProblem("가".repeat(201), "")).toBe("long");
  });
});

describe("목록의 건수를 다시 셀 프로젝트", () => {
  it("진행 중이고 올릴 때 센 건수가 남아 있으면 다시 센다", () => {
    expect(needsRecount({ state: "진행 중", askOpen: 2 })).toBe(true);
  });

  it("올릴 때 0건이었으면 다시 세지 않는다(답이 와도 늘지 않으므로 읽을 것이 없다)", () => {
    expect(needsRecount({ state: "진행 중", askOpen: 0 })).toBe(false);
  });

  it("끝난 프로젝트는 건수를 보이지 않으므로 다시 세지 않는다", () => {
    expect(needsRecount({ state: "끝남", askOpen: 3 })).toBe(false);
  });
});
