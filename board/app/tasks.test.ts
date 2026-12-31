import { describe, expect, it } from "vitest";
import type { GuideStep, TaskRow } from "../model";
import type { ItemView } from "./data";
import { buildRows, dueLabel, isReady, nextNews, nextRow, partState, rowState, splitRows, toTasks, type Got } from "./tasks";

const ask = (id: string, more: Partial<ItemView> = {}) =>
  ({ id, kind: "ask", title: `질문 ${id}`, when: "", body: "", mediaIds: [], fileIds: [], options: [], closed: false, ...more }) as unknown as ItemView;
const step = (title: string, more: Partial<GuideStep> = {}): GuideStep => ({ title, body: "설명", ...more });
const items = [ask("ask-a"), ask("ask-b", { short: "비", why: "이유", due: "11월 24일(화)" }), ask("ask-old", { closed: true })];
const guide = [
  step("번호", { submit: [{ kind: "text", key: "duns", label: "번호", format: "duns" }, { kind: "done", key: "duns-done" }] }),
  step("애플", { submit: [{ kind: "done", key: "apple" }] }),
  step("안내만"),
  step("끝난 것", { done: true, submit: [{ kind: "file", key: "logo" }] }),
];
const none: Got = { answers: {}, uploads: {}, submissions: {} };
const sent = (...keys: string[]): Got => ({ ...none, submissions: Object.fromEntries(keys.map((k) => [k, [{}]])) as never });
const tasks: TaskRow[] = [
  { title: "번호", parts: ["duns"], link: { label: "없어요", url: "https://x.y", done: "duns-done" } },
  { title: "계정", parts: ["apple"], after: { part: "duns", label: "번호 다음" }, body: "나중에" },
];
const noOne = new Set<string>();

describe("줄 만들기", () => {
  it("묶은 것은 적힌 차례대로, 묶지 않은 질문은 그 뒤에 남는다. 이미 답한 것과 보낼 칸 없는 단계는 빠진다", () => {
    expect(buildRows(tasks, items, guide, noOne).map((r) => r.title)).toEqual(["번호", "계정", "질문 ask-a", "비"]);
    expect(buildRows(tasks, items, guide, new Set(["ask-a"])).map((r) => r.title)).toEqual(["번호", "계정", "비"]);
  });
  it("묶음이 없는 예전 판: 질문과 남은 절차가 하나씩 한 줄. 답한 질문도 다시 보낼 수 있게 남는다", () => {
    const rows = buildRows([], items, guide, new Set(["ask-a"]));
    expect(rows.map((r) => [r.id, r.title])).toEqual([["ask-a", "질문 ask-a"], ["ask-b", "비"], ["duns", "번호"], ["apple", "애플"], ["step-3", "안내만"]]);
    expect(rows[1]).toMatchObject({ due: "11월 24일(화)", body: "질문 ask-b\n이유" });
  });
  it("판에서 끝낸 것과 없는 것을 가리키는 줄은 놓지 않는다", () => {
    expect(buildRows([{ title: "로고", parts: ["logo"] }, { title: "없음", parts: ["nope"] }, { title: "옛것", parts: ["ask-old"] }], [], guide.slice(2), noOne)).toEqual([]);
  });
  it("문서의 값이 다른 모양이면 버린다", () => {
    for (const v of [undefined, null, "글", {}, [null, { title: "가" }, { title: "가", parts: [] }]]) expect(toTasks(v)).toEqual([]);
    expect(toTasks(tasks)).toEqual(tasks);
    expect(toTasks([{ title: "가", parts: ["a"], link: { label: "나", url: "javascript:alert(1)" } }])).toEqual([{ title: "가", parts: ["a"] }]);
  });
  it("안내(link.steps)는 그대로 읽는다. 하나라도 모양이 다르면 안내만 버리고 링크는 남긴다", () => {
    const link = { label: "없어요", url: "https://x.y" };
    const read = (steps: unknown) => toTasks([{ title: "가", parts: ["a"], link: { ...link, steps } }])[0].link;
    const one = { text: "이름을 적습니다.", media: "m-1" };
    expect(read([one, { ...one, more: 1 }])).toEqual({ ...link, steps: [one, one] });
    for (const v of [undefined, null, "글", [], [one, { text: "그림 없음" }], [one, null], Array(9).fill(one)]) expect(read(v)).toEqual(link);
  });
});

describe("줄의 상태", () => {
  const rows = buildRows(tasks, [], guide, noOne);
  const states = (got: Got) => rows.map((r) => rowState(r, isReady(r, [], guide, got), got));
  it("신청만 알리면 기다리는 중이고 다음 줄은 잠겨 있다. 번호를 받으면 풀린다", () => {
    expect(states(none)).toEqual(["open", "locked"]);
    expect(states(sent("duns-done"))).toEqual(["waiting", "locked"]);
    expect(states(sent("duns"))).toEqual(["sent", "open"]);
    expect(states(sent("duns", "apple"))).toEqual(["sent", "sent"]);
  });
  it("보낼 칸이 없는 단계는 설명, 답이 있는 질문은 보냄", () => {
    expect(partState({ kind: "step", key: "s", step: guide[2] }, none)).toBe("info");
    expect(partState({ kind: "ask", key: "ask-a", ask: items[0] }, { ...none, answers: { "ask-a": {} as never } })).toBe("sent");
  });
  it("앞 단계를 판에서 끝냈으면 막지 않는다", () => {
    expect(isReady({ ...rows[1], after: { part: "logo", label: "" } }, [], guide, none)).toBe(true);
    expect(isReady({ ...rows[1], after: { part: "gone", label: "" } }, [], guide, none)).toBe(true);
  });
  it("나누기: 다 받은 줄만 보내신 것. 기다리는 · 잠긴 · 설명 줄은 남고, 붙잡아 둔 줄은 옮기지 않는다", () => {
    expect(splitRows(["sent", "waiting", "locked", "sent", "info", "open"])).toEqual({ todo: [1, 2, 4, 5], sent: [0, 3] });
    expect(splitRows(["sent", "open", "sent"], 2)).toEqual({ todo: [1, 2], sent: [0] });
    expect(splitRows([])).toEqual({ todo: [], sent: [] });
  });
  it("다음 줄: 보낸 줄 다음부터 한 바퀴, 보낼 것이 없으면 기다리는 줄, 전부 보냈으면 없음", () => {
    expect(nextRow(["open", "sent", "open", "locked"], 1)).toBe(2);
    expect(nextRow(["open", "sent", "sent", "locked"], 2)).toBe(0);
    expect(nextRow(["sent", "waiting", "locked"], 0)).toBe(1);
    expect(nextRow(["sent", "sent"], 1)).toBe(-1);
    expect(nextRow([])).toBe(-1);
  });
});

it("기한: 날짜는 요일을 붙이고 그날부터 눈에 띄게, 글자는 그대로", () => {
  expect(dueLabel("2026-12-24", "2026-12-24")).toEqual({ text: "오늘까지", hot: true });
  expect(dueLabel("2026-12-30", "2026-12-24")).toEqual({ text: "12월 30일(수)까지", hot: false });
  expect(dueLabel("2026-12-23", "2026-12-24")).toEqual({ text: "12월 23일(수)까지", hot: true });
  expect(dueLabel("되도록 빨리", "2026-12-24").text).toBe("되도록 빨리");
  expect(dueLabel("11월 24일(화)", "2026-12-24").text).toBe("11월 24일(화)까지");
  expect(dueLabel(undefined, "2026-12-24").text).toBe("");
});

it("다음 소식: 예전 판의 날짜 뒤 글은 뗀다", () => {
  expect(nextNews("12월 28일(월)")).toBe("다음 소식은 12월 28일(월)에 올려 드립니다.");
  expect(nextNews("12월 28일(월) 화면 목록 · 디자인 시안")).toBe("다음 소식은 12월 28일(월)에 올려 드립니다.");
  expect(nextNews("다음 주")).toBe("다음 소식: 다음 주");
});
