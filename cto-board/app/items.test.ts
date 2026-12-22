import { describe, expect, it } from "vitest";
import { briefOf, bucketOf, filePath, headOf, isStale, projectName, tabsOf, toAnswer, toEntry, toItem } from "./items.ts";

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
});

describe("bucketOf", () => {
  const a = toAnswer({ choice: "A", note: "", savedAt: "x", seenByCto: false });
  it("답이 없는 질문만 정해 주실 것이다", () => {
    expect(bucketOf(item({ status: "waiting", options }))).toBe("todo");
    expect(bucketOf(item({ status: "waiting" }))).toBe("todo");
    expect(bucketOf(item({ status: "doing", options }))).toBe("todo");
    expect(bucketOf(item({ status: "doing" }))).toBe("doing");
    expect(bucketOf(item({ status: "done", options }))).toBe("done");
  });
  it("고르거나 글만 적어 보내도 답이다. 빈 답은 답이 아니다", () => {
    expect(bucketOf(item({ status: "waiting", options }), a)).toBe("doing");
    expect(bucketOf(item({ status: "waiting", options }), { ...a, choice: "", note: "글" })).toBe("doing");
    expect(bucketOf(item({ status: "waiting", options }), { ...a, choice: "" })).toBe("todo");
  });
});

describe("tabsOf", () => {
  it("전체가 맨 앞, 답 기다림이 있는 것이 그다음. 모르는 프로젝트는 공통에 모인다", () => {
    const items = [
      item({ project: "firewood", status: "doing", ts: "2026-12-22T00:00:00Z" }, "1"), item({ project: "kahnco", status: "waiting", options, ts: "2026-12-01T00:00:00Z" }, "2"),
      item({ project: "새 기획", status: "waiting", options }, "3"), item({ project: "덕아웃", status: "done" }, "4"),
    ];
    const tabs = tabsOf(items, {}, [toEntry("e", { projects: ["peerclub"], ts: "2026-12-10T00:00:00Z" })]);
    expect(tabs.map((t) => [t.name, t.waiting])).toEqual([["전체", 2], ["공통", 2], ["밤지기", 0], ["피어클럽", 0], ["덕아웃", 0]]);
  });
});

describe("글", () => {
  it("짧은 글은 접지 않고, 긴 글은 문장 끝에서 자른다", () => {
    expect(headOf(["짧은 글."])).toBeNull();
    const long = "가나다라마바사아자차 카타파하입니다. ".repeat(30).trim();
    const head = headOf([long])!;
    expect(head).toHaveLength(1);
    expect(head[0].length).toBeLessThanOrEqual(261);
    expect(head[0]).toMatch(/입니다\.$/);
    expect(headOf(["글".repeat(900)])![0]).toBe(`${"글".repeat(260)}…`);
  });
  it("짧은 결과는 제목을 되풀이하지 않는다", () => {
    expect(briefOf(item({ title: "가", line: "가", result: "나" }))).toBe("나");
    expect(briefOf(item({ title: "가", line: "줄", result: "나", status: "done" }))).toBe("나");
  });
  it("답한 질문은 고르신 것을 보인다", () => {
    const a = toAnswer({ choice: "A", note: "" });
    expect(briefOf(item({ line: "줄", options }), a)).toBe("고르신 것: 가");
    expect(briefOf(item({ line: "줄", options }), { ...a, choice: "", note: "글" })).toBe("고르신 것: 글");
  });
  it("사흘 넘게 그대로인 진행 중 일만 표시한다", () => {
    const now = Date.parse("2026-12-22T00:00:00Z"), old = "2026-12-18T00:00:00Z";
    expect(isStale(item({ status: "doing", ts: old }), now)).toBe(true);
    expect(isStale(item({ status: "done", ts: old }), now)).toBe(false);
    expect(isStale(item({ status: "waiting", options, ts: old }), now)).toBe(false);
  });
});
