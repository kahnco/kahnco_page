import { describe, expect, it } from "vitest";
import { ago, doneOf, filePath, headline, isAsk, isLook, joinNote, leftOf, lineOf, projectName, projectsOf, toAnswer, toEntry, toItem } from "./items.ts";
import { laterOf } from "./board/seen.ts";

const item = (d: Record<string, unknown>, id = "a") => toItem(id, d);
const options = [{ key: "A", label: "가" }];

describe("filePath", () => {
  it("올릴 때 쓴 자리(cto/…)와 그 아래 자리를 같은 파일로 본다", () => {
    for (const p of ["dg1/a.png", "cto/dg1/a.png", "/cto/dg1/a.png", "./dg1/a.png", " dg1/a.png "]) expect(filePath(p)).toBe("dg1/a.png");
  });
  it("한글 · 빈칸이 든 이름도 된다", () => expect(filePath("cto/kc/흐름도 1.png")).toBe("kc/흐름도 1.png"));
  it("밖으로 나가는 자리 · 다른 주소는 거절한다", () => {
    for (const p of ["../x.png", "a/../../x.png", "http://x/a.png", "javascript:alert(1)", "gs://b/a.png", "a//b.png", "", null, {}]) expect(filePath(p), String(p)).toBeNull();
  });
});

describe("toItem", () => {
  it("빠진 칸이 있어도 깨지지 않는다", () => {
    const x = item({});
    expect(x).toMatchObject({ name: "a", options: [], media: [], explain: [], ts: 0 });
    expect(projectName(x.project)).toBe("공통");
  });
  it("그림은 글자로 적든 {src, label} 로 적든 읽고, 영상이 앞에 온다", () => {
    expect(item({ images: ["cto/a.png", { src: "b.png", label: "나" }, 3, "../c.png"], videos: [{ src: "v.mp4", loop: true }] }).media.map((m) => [m.kind, m.path, m.label]))
      .toEqual([["video", "v.mp4", ""], ["image", "a.png", ""], ["image", "b.png", "나"], ["image", "3", ""]]);
  });
  it("선택지의 그림, 해 볼 파일, 볼 것을 올린 시각을 읽는다. 쓸 수 없는 자리는 버린다", () => {
    const x = item({ lookAt: "2026-12-27T12:35+09:00", file: { name: "시험판.zip", how: "풀어서 엽니다", url: "cto/a/b.zip" }, options: [{ key: "A", image: "cto/a.png" }, { key: "B", image: { src: "b.png" } }, { key: "C", image: "../c.png" }] });
    expect(x.lookAt).toBe(Date.parse("2026-12-27T03:35:00Z"));
    expect(x.file).toEqual({ name: "시험판.zip", how: "풀어서 엽니다", url: "a/b.zip" });
    expect(x.options.map((o) => o.image)).toEqual(["a.png", "b.png", undefined]);
    expect(item({ file: { name: "가.zip" } }).file).toEqual({ name: "가.zip", how: "", url: undefined });
    expect(item({ file: { how: "이름이 없다" } }).file).toBeUndefined();
    expect(item({ lookAt: "모름" }).lookAt).toBe(0);
  });
});

const T = (d: string) => Date.parse(d);
const NOW = T("2026-12-27T00:00:00Z");
const answer = toAnswer({ choice: "A", note: "", savedAt: "x", seenByCto: false });

describe("고를 것 · 볼 것", () => {
  it("답이 없는 질문만 고를 것이다", () => {
    expect(isAsk(item({ status: "waiting", options }))).toBe(true);
    expect(isAsk(item({ status: "waiting" }))).toBe(true);
    expect(isAsk(item({ status: "ask" }))).toBe(true);
    expect(isAsk(item({ status: "doing", options }))).toBe(true);
    expect(isAsk(item({ status: "doing" }))).toBe(false);
    expect(isAsk(item({ status: "done", options }))).toBe(false);
  });
  it("고르거나 글만 적어 보내도 답이다. 빈 답은 답이 아니다", () => {
    const q = item({ status: "waiting", options });
    expect(isAsk(q, answer)).toBe(false);
    expect(isAsk(q, { ...answer, choice: "", note: "글" })).toBe(false);
    expect(isAsk(q, { ...answer, choice: "" })).toBe(true);
  });
  it("볼 것은 올린 시각이 본 시각보다 뒤인 것. 올린 시각이 없으면 볼 것이 아니다", () => {
    const x = item({ status: "doing", lookAt: "2026-12-26T00:00:00Z", ts: "2026-12-26T00:00:00Z" });
    expect(isLook(x)).toBe(true);
    expect(isLook(x, undefined, x.lookAt - 1)).toBe(true);
    expect(isLook(x, undefined, x.lookAt)).toBe(false);
    expect(isLook(item({ status: "doing", ts: "2026-12-26T00:00:00Z", videos: ["a.mp4"] }))).toBe(false);
    expect(isLook(item({ status: "done", lookAt: "2026-12-26T00:00:00Z" }))).toBe(true);
    expect(isLook(item({ status: "waiting", options, lookAt: "2026-12-26T00:00:00Z" }))).toBe(false); // 고를 것이다
  });
  it("고를 것은 rank 순서, 볼 것은 최근 순서", () => {
    const all = [item({ status: "ask", rank: 2 }, "q2"), item({ lookAt: "2026-12-01" }, "l1"), item({ status: "ask", rank: 1 }, "q1"), item({ lookAt: "2026-12-02" }, "l2"), item({ lookAt: "2026-12-03" }, "l3")];
    const { asks, looks } = leftOf(all, {}, { l3: NOW });
    expect([asks.map((x) => x.id), looks.map((x) => x.id)]).toEqual([["q1", "q2"], ["l2", "l1"]]);
  });
  it("맨 위 한 줄", () => {
    expect([headline(1, 2, false), headline(0, 2, true), headline(3, 0, false), headline(0, 0, false), headline(0, 0, true)])
      .toEqual(["고를 것 1, 볼 것 2", "볼 것 2", "고를 것 3", "지금은 안 보셔도 됩니다", "다 보셨습니다"]);
  });
  it("본 시각은 자료와 이 기기 가운데 늦은 쪽", () => expect(laterOf({ a: 1, b: 5 }, { a: 3, b: 2, c: 1 })).toEqual({ a: 3, b: 5, c: 1 }));
});

describe("projectName", () => {
  it("아는 이름은 우리말로, 모르는 이름은 그대로", () => {
    expect(["newgame", "kahnco", "dugout", "덕아웃", "", "새 기획", "constructor"].map(projectName)).toEqual(["작전판", "칸코테크", "덕아웃", "덕아웃", "공통", "새 기획", "constructor"]);
  });
});

describe("projectsOf", () => {
  const items = [
    item({ project: "dugout", status: "doing", line: "옛 줄", ts: "2026-12-20T00:00:00Z" }, "1"), item({ project: "dugout", status: "doing", line: "새 줄", ts: "2026-12-26T12:00:00Z" }, "2"),
    item({ project: "firewood", status: "doing", short: "이름만", ts: "2026-12-22T00:00:00Z" }, "3"), item({ project: "peerclub", status: "doing", line: "멈춤", ts: "2026-12-19T00:00:00Z" }, "4"),
    item({ project: "lightson", status: "done", ts: "2026-12-26T00:00:00Z" }, "5"), item({ project: "kahnco", status: "waiting", options, ts: "2026-12-26T00:00:00Z" }, "6"),
  ];
  const rows = (running: string[]) => { const { active, resting } = projectsOf(items, {}, running, NOW); return [active.map((p) => [p.name, p.now, ago(p.last, NOW)]), resting.map((p) => p.name)]; };
  it("프로젝트마다 가장 최근 한 줄. 7일 넘게 멈춘 것은 쉬는 것. 끝난 일만 있거나 고를 것만 있으면 나오지 않는다", () => {
    expect(rows([])).toEqual([[["덕아웃", "새 줄", ""], ["밤지기", "이름만", "5일 전"]], ["피어클럽"]]);
  });
  it("지금 도는 일이 있으면 그 말이 먼저다. 모르는 줄은 공통에 그대로", () => {
    expect(rows(["덕아웃 담당: 녹음 중", "peerclub: 알림", "점등 퍼즐 스무 개", "그냥 하는 일", "메모: 콜론이 든 글"])[0])
      .toEqual(expect.arrayContaining([["덕아웃", "녹음 중", ""], ["피어클럽", "알림", ""], ["점등", "퍼즐 스무 개", ""], ["공통", "그냥 하는 일, 메모: 콜론이 든 글", ""]]));
    expect(rows(["peerclub: 알림"])[1]).toEqual([]);
  });
  it("끝낸 일도 움직인 것으로 친다", () => {
    const more = [...items, item({ project: "peerclub", status: "done", doneAt: "2026-12-25T00:00:00Z" }, "7")];
    expect(projectsOf(more, {}, [], NOW).resting).toEqual([]);
  });
});

describe("끝난 일 · 글", () => {
  it("끝난 항목과 옛 보고가 최근 순서로 섞인다", () => {
    const done = doneOf([item({ status: "done", doneAt: "2026-12-01", project: "newgame" }, "a"), item({ status: "doing" }, "b")], [toEntry("e", { ts: "2026-12-02", projects: ["크몽", "kmong"] })]);
    expect(done.map((d) => [d.key, d.groups])).toEqual([["entry/e", ["kmong"]], ["a", ["newgame"]]]);
  });
  it("앞 글을 덮지 않고 줄을 바꿔 잇는다", () => expect([joinNote("", "나"), joinNote("가", ""), joinNote("가", "나")]).toEqual(["나", "가", "가\n나"]));
  it("바로 보이는 한 줄은 이름을 되풀이하지 않는다", () => {
    expect(lineOf(item({ short: "가", title: "긴 제목", line: "줄" }))).toBe("줄");
    expect(lineOf(item({ short: "가", title: "긴 제목" }))).toBe("긴 제목");
    expect(lineOf(item({ title: "가", line: "가" }))).toBe("");
  });
});
