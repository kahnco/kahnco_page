import { expect, it } from "vitest";
import { dayAt, fileLabel, logLines } from "./log";

const at = (s: string) => new Date(`${s}T12:00:00+09:00`).getTime();
const item = (id: string, kind: string, title: string, when: string, more = {}) => ({ id, kind, title, when, body: "", mediaIds: [], fileIds: [], options: [], closed: false, ...more });
const media = {
  pdf: { id: "pdf", type: "pdf", name: "계약서(서명본).pdf", path: "p", caption: "" },
  pic: { id: "pic", type: "image", name: "a.png", path: "q", caption: "홈" },
};
const board = {
  project: { updatedAt: at("2027-01-05") },
  items: [
    item("d1", "done", "범위 확정", "12월 18일"),
    item("d2", "done", "계약서 서명", "12월 23일", { fileIds: ["pdf"] }),
    item("w1", "doing", "보일 것 없음", "1주차"),
    item("w2", "doing", "홈 화면", "1주차", { mediaIds: ["pic"] }),
    item("ask-a", "ask", "긴 질문", "", { short: "질문" }),
  ],
  media,
  guide: [
    { title: "전자서명", body: "", done: true },
    { title: "번호", body: "", submit: [{ kind: "text", key: "duns", label: "D-U-N-S 번호" }, { kind: "done", key: "duns-done", label: "신청했습니다" }] },
    { title: "로고", body: "", submit: [{ kind: "file", key: "logo", label: "로고 파일" }] },
  ],
};
const who = { byName: "", byEmail: "" };

it("답 · 파일 · 글 · 끝난 일을 나중 것부터 한 목록으로, 보여 드릴 화면이 있는 만드는 중은 맨 위, 끝난 단계는 맨 아래", () => {
  const lines = logLines(
    board as never,
    [
      { id: "a1", itemId: "ask-a", choice: "처음", memo: "", at: at("2026-12-20"), ...who },
      { id: "a2", itemId: "ask-a", choice: "바꿈", memo: "", at: at("2026-12-25"), ...who },
    ],
    [{ id: "u1", stepKey: "logo", name: "로고.ai", at: at("2026-12-24") } as never],
    [
      { id: "s1", stepKey: "duns", kind: "text", value: "123456789", note: "", at: at("2027-01-02"), ...who },
      { id: "s2", stepKey: "duns-done", kind: "done", value: "", note: "", at: at("2026-12-26"), ...who },
    ],
  );
  expect(lines.map((l) => `${l.when} ${l.text}`)).toEqual([
    "만드는 중 홈 화면",
    "1월 2일 D-U-N-S 번호: 123456789",
    "12월 26일 번호: 신청했습니다",
    "12월 25일 질문: 바꿈",
    "12월 24일 로고 파일: 로고.ai",
    "12월 23일 계약서 서명",
    "12월 20일 질문: 처음",
    "12월 18일 범위 확정",
    " 전자서명",
  ]);
  expect(lines[5].files.map((f) => fileLabel(f))).toEqual(["서명본 보기"]);
});

it("해가 적히지 않은 날짜는 판을 올린 날보다 앞의 가장 가까운 해다", () => {
  expect(new Date(dayAt("12월 23일", at("2027-01-05"))).toISOString()).toBe("2026-12-22T15:00:00.000Z");
  expect(new Date(dayAt("1월 3일", at("2027-01-05"))).toISOString()).toBe("2027-01-02T15:00:00.000Z");
  expect(dayAt("3주차", at("2027-01-05"))).toBe(0);
});

it("괄호가 없는 파일 이름은 「파일 보기 · 내려받기」", () => {
  expect(fileLabel({ name: "안내.pdf", type: "pdf" } as never)).toBe("파일 보기");
  expect(fileLabel({ name: "표.xlsx", type: "file" } as never)).toBe("파일 내려받기");
});
