import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { optionMediaIds } from "../model.ts";
import { parseBoardFile, validateBoardFile } from "./board-file.ts";
import { PROJECTS, PROJECT_A1 } from "./fixtures.ts";
import { EXAMPLE_DIR } from "./seed.ts";

const base = () => ({
  projectId: "pjMotungiOrderApp001",
  headline: "지금은 예약 화면을 만들고 있습니다",
  week: 2,
  weeksTotal: 6,
  done: [{ id: "done-a", title: "메뉴 화면", when: "11월 10일", media: ["m-a"] }],
  ask: [
    {
      id: "ask-a",
      title: "어떻게 할까요?",
      options: [
        { label: "가", desc: "설명", recommended: true },
        { label: "나", desc: "설명" },
      ],
    },
  ],
  media: { "m-a": { file: "a.png", caption: "메뉴" }, "m-v": { file: "v.webm", seconds: 12, w: 400, h: 840, poster: "a.png" } },
});

/** 틀린 곳의 문장들. 통과하면 빈 목록. */
function errorsOf(input: unknown): string[] {
  const r = validateBoardFile(input);
  return r.ok ? [] : r.errors;
}

describe("판 파일(board.json) 확인", () => {
  it("바른 파일은 통과하고, 항목의 순서는 끝난 일 → 하는 중 → 확인해 주실 것 → 남은 일로 1부터 매겨진다", () => {
    const r = validateBoardFile({ ...base(), todo: [{ id: "todo-a", title: "결제", when: "4주차" }], doing: [{ id: "doing-a", title: "예약", when: "2주차" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.items.map((it) => [it.id, it.kind, it.order])).toEqual([
      ["done-a", "done", 1],
      ["doing-a", "doing", 2],
      ["ask-a", "ask", 3],
      ["todo-a", "todo", 4],
    ]);
    expect(r.board.items[0].mediaIds).toEqual(["m-a"]);
    expect(r.board.items[2].options).toEqual([
      { label: "가", desc: "설명", recommended: true },
      { label: "나", desc: "설명", recommended: false },
    ]);
    expect(r.board.media.map((m) => [m.id, m.kind])).toEqual([
      ["m-a", "image"],
      ["m-v", "video"],
    ]);
  });

  it("일정은 없어도 되고, 있으면 그대로 실린다", () => {
    const without = validateBoardFile(base());
    expect(without.ok && without.board.nextUpdate).toBeUndefined();
    const withIt = validateBoardFile({ ...base(), schedule: { nextUpdate: "11월 24일(화)", delivery: "12월 11일(금)" } });
    expect(withIt.ok && [withIt.board.nextUpdate, withIt.board.deliveryDue]).toEqual(["11월 24일(화)", "12월 11일(금)"]);
  });

  it("진행해 주실 절차는 없어도 되고, 있으면 적힌 순서 그대로 실린다", () => {
    const without = validateBoardFile({ ...base(), guide: [] });
    expect(without.ok && [without.board.guide, without.board.hasOldFaq]).toEqual([undefined, undefined]);
    const guide = [{ title: "나", body: "둘" }, { title: "가", body: "하나", list: { title: "자료", items: ["로고", "사진"] } }];
    const withIt = validateBoardFile({ ...base(), guide });
    expect(withIt.ok && withIt.board.guide).toEqual(guide);
  });

  it("옛 upload 는 파일 칸 하나로 바뀌어 실린다. 모양이 틀리거나 칸 이름이 두 번 나오면 알려 준다", () => {
    const guide = [{ title: "자료", body: "보내 주세요.", upload: "brand-files" }, { title: "확인", body: "봐 주세요.", done: true, upload: "check-2" }];
    const r = validateBoardFile({ ...base(), guide });
    expect(r.ok && r.board.guide).toEqual([
      { title: "자료", body: "보내 주세요.", submit: [{ kind: "file", key: "brand-files" }] },
      { title: "확인", body: "봐 주세요.", done: true, submit: [{ kind: "file", key: "check-2" }] },
    ]);
    for (const upload of [true, "", "Brand", "brand files", "-x", "a".repeat(41), "../x"]) {
      const bad = validateBoardFile({ ...base(), guide: [{ title: "자료", body: "보내 주세요.", upload }] });
      expect(!bad.ok && bad.errors.join("\n")).toMatch(/guide\[0\]\.upload: 파일을 받는 단계의 이름/);
    }
    const twice = validateBoardFile({ ...base(), guide: [guide[0], { ...guide[1], upload: "brand-files" }] });
    expect(!twice.ok && twice.errors.join("\n")).toMatch(/guide: 제출 칸 이름\(upload · submit\[\]\.key\)이 두 번/);
  });

  it("submit 의 파일 · 글 · 다 했습니다 칸이 그대로 실린다. 틀린 칸은 무엇이 틀렸는지 알려 준다", () => {
    const submit = [
      { kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" },
      { kind: "done", key: "duns-done", label: "신청했습니다", hint: "받은 날짜" },
      { kind: "file", key: "logo", label: "로고 파일" },
      { kind: "done", key: "invite" },
    ];
    const r = validateBoardFile({ ...base(), guide: [{ title: "D-U-N-S", body: "신청해 주세요.", submit }] });
    expect(r.ok && r.board.guide).toEqual([{ title: "D-U-N-S", body: "신청해 주세요.", submit }]);
    const err = (f: unknown) => {
      const bad = validateBoardFile({ ...base(), guide: [{ title: "가", body: "나", submit: [f] }] });
      return !bad.ok && bad.errors.join("\n");
    };
    expect(err({ kind: "photo", key: "a" })).toMatch(/submit\[0\]: .*kind 는 file · text · done/);
    expect(err({ kind: "text", key: "a" })).toMatch(/submit\[0\]\.label: 값이 없습니다/);
    expect(err({ kind: "text", key: "A B", label: "가" })).toMatch(/submit\[0\]\.key: 칸 이름/);
    expect(err({ kind: "text", key: "a", label: "가", format: "phone" })).toMatch(/submit\[0\]\.format: 형식 검사입니다\. duns · email/);
    expect(err({ kind: "text", key: "a", label: "가", example: "4111 1111 1111 1111" })).toMatch(/submit\[0\]\.example: 카드 번호/);
    expect(err({ kind: "done", key: "a", format: "duns" })).toMatch(/submit\[0\]\.format: 알 수 없는 이름/);
    const empty = validateBoardFile({ ...base(), guide: [{ title: "가", body: "나", submit: [] }] });
    expect(!empty.ok && empty.errors.join("\n")).toMatch(/guide\[0\]\.submit: .*1개에서 4개까지/);
    const dup = validateBoardFile({ ...base(), guide: [{ title: "가", body: "나", upload: "x", submit: [{ kind: "done", key: "x" }] }] });
    expect(!dup.ok && dup.errors.join("\n")).toMatch(/두 번/);
  });

  it("단계 줄은 없어도 되고, 있으면 적힌 순서 그대로 실린다. 준비 단계의 done 은 true 일 때만 실린다", () => {
    const without = validateBoardFile({ ...base(), stages: [] });
    expect(without.ok && without.board).not.toHaveProperty("stages");
    const stages = [{ title: "계약", when: "12월" }, { title: "설계", now: true }, { title: "제출" }];
    const guide = [{ title: "가", body: "나", done: true }, { title: "다", body: "라", done: false }];
    const r = validateBoardFile({ ...base(), stages: [{ ...stages[0], now: false }, ...stages.slice(1)], guide });
    expect(r.ok && r.board.stages).toEqual(stages);
    expect(r.ok && r.board.guide).toEqual([guide[0], { title: "다", body: "라" }]);
  });

  it("상세 글과 첨부는 없어도 되고, 있으면 그대로 실린다. 첨부에는 그림 · 영상도 적을 수 있고, 이름은 모은 글자로 적는다", () => {
    const plain = validateBoardFile(base());
    expect(plain.ok && [plain.board.items[0].body, plain.board.items[0].fileIds]).toEqual([undefined, undefined]);
    const r = validateBoardFile({
      ...base(),
      done: [{ id: "done-a", title: "계약", when: "12월 22일", body: "확정했습니다.\n- 하나\n- 둘", files: ["f-a", "f-b", "m-a"] }],
      media: { ...base().media, "f-a": { file: "a.pdf", name: "계약서.pdf".normalize("NFD") }, "f-b": { file: "b.zip" } },
    });
    if (!r.ok) throw new Error(r.errors.join("\n"));
    expect(r.board.items[0]).toMatchObject({ body: "확정했습니다.\n- 하나\n- 둘", fileIds: ["f-a", "f-b", "m-a"], mediaIds: [] });
    expect(r.board.media.filter((m) => m.name !== undefined).map((m) => [m.id, m.kind, m.name])).toEqual([
      ["f-a", "pdf", "계약서.pdf"],
      ["f-b", "file", "b.zip"],
    ]);
  });

  it("예전 faq 가 남아 있으면 싣지 않고 남아 있다는 것만 알린다(모양은 보지 않는다)", () => {
    for (const faq of [[{ q: "가?", a: "나" }], [], "글"]) {
      const r = validateBoardFile({ ...base(), faq });
      expect(r.ok && r.board.hasOldFaq).toBe(true);
      expect(r.ok && r.board).not.toHaveProperty("faq");
    }
  });

  it.each([
    ["guide 가 목록이 아님", { guide: "글" }, /^guide: \[ \] 로 감싼 목록/],
    ["guide 줄이 글자", { guide: ["글"] }, /guide\[0\]: \{ \} 로/],
    ["guide 설명 없음", { guide: [{ title: "가" }] }, /guide\[0\]\.body: 값이 없습니다/],
    ["guide 끝남 표시가 글자", { guide: [{ title: "가", body: "나", done: "끝" }] }, /guide\[0\]\.done: true 또는 false/],
    ["단계 줄이 아홉 칸", { stages: Array.from({ length: 9 }, (_, i) => ({ title: `${i}`, now: i === 0 })) }, /^stages: \[ \] 로 감싼 목록이고 8개까지/],
    ["단계 이름 없음", { stages: [{ when: "12월", now: true }] }, /stages\[0\]\.title: 값이 없습니다/],
    ["지금 단계가 없음", { stages: [{ title: "계약" }] }, /^stages: 지금 단계 하나에만/],
    ["지금 단계가 둘", { stages: [{ title: "가", now: true }, { title: "나", now: true }] }, /^stages: 지금 단계 하나에만/],
    ["guide 모르는 이름", { guide: [{ title: "가", body: "나", when: "1주차" }] }, /guide\[0\]\.when: 알 수 없는 이름/],
    ["guide 작은 목록이 빔", { guide: [{ title: "가", body: "나", list: { title: "다", items: [] } }] }, /guide\[0\]\.list\.items: /],
    ["guide 작은 목록의 빈 줄", { guide: [{ title: "가", body: "나", list: { title: "다", items: ["라", " "] } }] }, /guide\[0\]\.list\.items\.1: 비어/],
  ])("진행해 주실 절차가 틀리면 알려 준다: %s", (_, extra, message) => {
    const errors = errorsOf({ ...base(), ...extra });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(message);
  });

  it("선택지의 그림은 이름 하나 또는 목록(24장까지)이고, 적힌 차례 그대로 mediaIds 로 실린다", () => {
    const pics = { "p-1": { file: "p1.jpg", caption: "홈" }, "p-2": { file: "p2.jpg", caption: "리포트" }, "p-3": { file: "p3.webp" } };
    const r = validateBoardFile({
      ...base(),
      media: { ...base().media, ...pics },
      ask: [{ id: "ask-a", title: "시안", options: [{ label: "A", media: ["p-2", "p-1", "p-3"] }, { label: "B", media: "p-1" }, { label: "C" }] }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.items.find((it) => it.id === "ask-a")?.options).toEqual([
      { label: "A", desc: "", recommended: false, mediaIds: ["p-2", "p-1", "p-3"] },
      { label: "B", desc: "", recommended: false, mediaIds: ["p-1"] },
      { label: "C", desc: "", recommended: false },
    ]);
  });

  it("선택지 하나에 그림 24장이 차례대로 다 실린다", () => {
    const ids = Array.from({ length: 24 }, (_, i) => `p-${i + 1}`);
    const pics = Object.fromEntries(ids.map((id) => [id, { file: `${id}.png` }]));
    const r = validateBoardFile({ ...base(), media: { ...base().media, ...pics }, ask: [{ id: "ask-a", title: "시안", options: [{ label: "A", media: ids }] }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.items.find((it) => it.id === "ask-a")?.options?.[0].mediaIds).toEqual(ids);
  });

  it.each([
    ["빈 목록", [], /1개에서 24개까지/],
    ["25장", Array.from({ length: 25 }, () => "m-a"), /1개에서 24개까지/],
    ["같은 그림이 두 번", ["m-a", "m-a"], /options\[0\]\.media\[1\]: 「m-a」가 두 번 나옵니다/],
    ["없는 그림", ["m-a", "m-none"], /options\[0\]\.media\[1\]: media 목록에 「m-none」가 없습니다/],
    ["영상", ["m-v"], /「m-v」는 영상입니다/],
    ["이름이 아닌 값", [3], /그림의 이름\(media 목록의 이름\)을 적어야/],
  ])("선택지 그림 목록이 틀리면 알려 준다: %s", (_name, media, message) => {
    const errors = errorsOf({ ...base(), ask: [{ id: "ask-a", title: "가", options: [{ label: "1", media }] }] });
    expect(errors.join("\n")).toMatch(message);
  });

  const review = (more: object = {}) => ({
    now: "2차",
    fixes: [{ text: "버튼을 크게", pics: [2] }],
    marked: [2],
    pics: ["m-a", "m-b"],
    past: [{ name: "1차", said: [{ from: "12월 1일 현황판", text: "1. 크게\n2. 진하게" }], pics: ["m-old"] }],
    ...more,
  });
  const withReview = (more: object = {}, option: object = {}) => ({
    ...base(),
    media: { ...base().media, "m-b": { file: "b.png" }, "m-old": { file: "old.png" } },
    ask: [{ id: "ask-a", title: "화면 확인", options: [{ label: "이대로 확정", ...option }], review: review(more) }],
  });

  it("질문의 버전(review)은 적힌 그대로 실린다", () => {
    const r = validateBoardFile(withReview());
    expect(r.ok && r.board.items.find((it) => it.id === "ask-a")?.review).toEqual(review());
  });

  const past = review().past[0];
  it.each([
    ["고친 곳의 번호가 범위 밖", { fixes: [{ text: "가", pics: [1, 3] }] }, /review\.fixes\[0\]\.pics\[1\]: 그림 번호 3 이 pics 에 없습니다\. 1에서 2 사이/],
    ["표시한 번호가 0", { marked: [0] }, /review\.marked\[0\]: 그림 번호 0 이/],
    ["번호가 두 번", { marked: [1, 1] }, /review\.marked\[1\]: 1 이 두 번/],
    ["없는 그림", { pics: ["m-a", "m-none"] }, /review\.pics\[1\]: media 목록에 「m-none」가 없습니다/],
    ["없는 옛 그림", { past: [{ ...past, pics: ["m-none"] }] }, /review\.past\[0\]\.pics\[0\]: media 목록에 「m-none」/],
    ["그림 25장", { pics: Array.from({ length: 25 }, () => "m-a") }, /review\.pics: .*24개까지/],
    ["모르는 칸", { next: "3차" }, /review\.next: 알 수 없는 이름/],
    ["안쪽의 모르는 칸", { past: [{ ...past, when: "가" }] }, /past\[0\]\.when: 알 수 없는 이름/],
    ["고친 곳 21개", { fixes: Array.from({ length: 21 }, () => ({ text: "가", pics: [1] })) }, /review\.fixes: .*20개까지/],
    ["기록 11개", { past: Array.from({ length: 11 }, (_, i) => ({ ...past, name: `옛 ${i}` })) }, /review\.past: .*10개까지/],
    ["이름이 겹침", { past: [{ ...past, name: "2차" }] }, /past\[0\]\.name: 「2차」가 두 번/],
    ["긴 의견", { past: [{ ...past, said: [{ from: "가", text: "가".repeat(2001) }] }] }, /said\[0\]\.text: 너무 깁니다\(2001자\)/],
  ])("review 가 틀리면 어디가 틀렸는지 알려 준다: %s", (_name, more, message) => {
    expect(errorsOf(withReview(more)).join("\n")).toMatch(message);
  });

  it("review 가 있는 질문의 선택지에 그림이 있으면 막는다", () => {
    expect(errorsOf(withReview({}, { media: "m-a" }))).toEqual([expect.stringMatching(/ask\[0\]\.options: review 가 있는 질문/)]);
  });

  it("화면은 선택지의 그림 목록을 읽고, 예전 판의 그림 한 장(mediaId)도 한 장짜리 목록으로 읽는다", () => {
    expect(optionMediaIds({ mediaIds: ["a", "b"] })).toEqual(["a", "b"]);
    expect(optionMediaIds({ mediaId: "a" })).toEqual(["a"]);
    expect(optionMediaIds({})).toEqual([]);
    expect(optionMediaIds({ mediaIds: ["a", 3, "", null, "b"] })).toEqual(["a", "b"]);
    expect(optionMediaIds({ mediaIds: Array.from({ length: 30 }, (_, i) => `m${i}`) })).toHaveLength(24);
  });

  it("JSON 문법이 틀리면 한국어로 알려 준다", () => {
    const r = parseBoardFile('{ "headline": "쉼표가 남음", }');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors[0]).toMatch(/JSON 문법이 틀렸습니다/);
  });

  it.each([
    ["맨 바깥이 목록", [], /맨 바깥은/],
    ["프로젝트 번호 없음", { ...base(), projectId: undefined }, /projectId: 값이 없습니다/],
    ["프로젝트 번호가 20자가 아님", { ...base(), projectId: "short" }, /영문 · 숫자 20자/],
    ["지금 상태 문장이 빔", { ...base(), headline: "  " }, /headline: 비어 있습니다/],
    ["지금 상태 문장이 너무 김", { ...base(), headline: "가".repeat(201) }, /headline: 너무 깁니다\(201자\)/],
    ["주차가 정수가 아님", { ...base(), week: 2.5 }, /week: 0에서 520 사이의 정수/],
    ["주차가 전체보다 큼", { ...base(), week: 7 }, /전체 주 수\(6\)보다 큽니다/],
    ["모르는 이름(오타)", { ...base(), headlin: "오타" }, /headlin: 알 수 없는 이름입니다/],
    ["항목이 목록이 아님", { ...base(), done: {} }, /「끝난 일」는 \[ \] 로 감싼 목록/],
    ["항목 이름에 대문자", { ...base(), done: [{ id: "Done-A", title: "가", when: "나" }] }, /영문 소문자 · 숫자 · 붙임표/],
    ["항목 이름이 두 번", { ...base(), todo: [{ id: "done-a", title: "가", when: "나" }] }, /「done-a」가 두 번 나옵니다/],
    ["항목 글이 없음", { ...base(), done: [{ id: "done-a", when: "나" }] }, /done\[0\]\.title: 값이 없습니다/],
    ["없는 그림을 가리킴", { ...base(), done: [{ id: "done-a", title: "가", when: "나", media: ["m-none"] }] }, /media 목록에 「m-none」가 없습니다/],
    ["고치기 전만 있음", { ...base(), done: [{ id: "done-a", title: "가", when: "나", before: "m-a" }] }, /둘 다 적거나 둘 다 적지 않습니다/],
    ["고치기 전 · 후에 영상", { ...base(), done: [{ id: "done-a", title: "가", when: "나", before: "m-v", after: "m-a" }] }, /「m-v」는 영상입니다/],
    ["추천이 둘", { ...base(), ask: [{ id: "ask-a", title: "가", options: [{ label: "1", recommended: true }, { label: "2", recommended: true }] }] }, /추천은 한 선택지에만/],
    ["선택지 이름이 두 번", { ...base(), ask: [{ id: "ask-a", title: "가", options: [{ label: "1" }, { label: "1" }] }] }, /「1」가 두 번 나옵니다/],
    ["선택지 이름이 답의 한도(200자)를 넘음", { ...base(), ask: [{ id: "ask-a", title: "가", options: [{ label: "가".repeat(201) }] }] }, /label: 너무 깁니다/],
    ["선택지가 7개", { ...base(), ask: [{ id: "ask-a", title: "가", options: Array.from({ length: 7 }, (_, i) => ({ label: `${i}` })) }] }, /6개까지/],
    ["closed 가 글자", { ...base(), ask: [{ id: "ask-a", title: "가", closed: "yes" }] }, /closed: true 또는 false/],
    ["받지 않는 파일 종류", { ...base(), media: { "m-a": { file: "a.svg" } } }, /받지 않는 파일 종류입니다\(a\.svg\)/],
    ["폴더 경로가 든 파일 이름", { ...base(), media: { "m-a": { file: "../secret.png" } } }, /폴더 경로는 쓸 수 없습니다/],
    ["영상에 길이가 없음", { ...base(), media: { "m-a": { file: "a.png" }, "m-v": { file: "v.mp4", w: 1, h: 1 } } }, /m-v\.seconds: 값이 없습니다/],
    ["그림에 길이를 적음", { ...base(), media: { "m-a": { file: "a.png", seconds: 3 } } }, /영상에만 적는 값입니다/],
    ["멈춘 그림이 영상 파일", { ...base(), media: { "m-a": { file: "a.png" }, "m-v": { file: "v.webm", seconds: 1, w: 1, h: 1, poster: "p.webm" } } }, /멈춘 그림은 media 폴더 안의 png · jpg · webp/],
    ["첨부를 화면 그림 자리에 적음", { ...base(), done: [{ id: "done-a", title: "가", when: "나", media: ["f-a"] }], media: { ...base().media, "f-a": { file: "a.pdf" } } }, /「f-a」는 첨부 파일입니다\. 항목의 files 에/],
    ["없는 첨부를 가리킴", { ...base(), done: [{ id: "done-a", title: "가", when: "나", files: ["f-none"] }] }, /files\[0\]: media 목록에 「f-none」가 없습니다/],
    ["같은 첨부가 두 번", { ...base(), done: [{ id: "done-a", title: "가", when: "나", files: ["m-a", "m-a"] }] }, /같은 이름이 두 번/],
    ["첨부가 목록이 아님", { ...base(), done: [{ id: "done-a", title: "가", when: "나", files: "m-a" }] }, /files: \[ \] 로 감싼 이름 목록/],
    ["상세 글이 너무 김", { ...base(), done: [{ id: "done-a", title: "가", when: "나", body: "가".repeat(2001) }] }, /body: 너무 깁니다/],
    ["첨부 이름의 확장자가 다름", { ...base(), media: { ...base().media, "f-a": { file: "a.pdf", name: "계약서.exe" } } }, /파일과 같아야 합니다\(\.pdf\)/],
    ["첨부 이름에 폴더 구분", { ...base(), media: { ...base().media, "f-a": { file: "a.pdf", name: "../계약서.pdf" } } }, /쓸 수 없는 글자/],
    ["첨부 이름에 방향을 뒤집는 글자", { ...base(), media: { ...base().media, "f-a": { file: "a.pdf", name: "계약\u202efdp.pdf" } } }, /쓸 수 없는 글자/],
    ["첨부에 caption", { ...base(), media: { ...base().media, "f-a": { file: "a.pdf", caption: "계약서" } } }, /첨부의 이름은 name 에/],
    ["그림에 name", { ...base(), media: { ...base().media, "m-a": { file: "a.png", name: "a.png" } } }, /caption 에 적습니다/],
  ])("%s → 무엇이 틀렸는지 알려 주고 통과시키지 않는다", (_name, input, message) => {
    const errors = errorsOf(input);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join("\n")).toMatch(message);
  });

  it("틀린 곳이 여럿이면 전부 모아 알려 준다", () => {
    const errors = errorsOf({ ...base(), headline: "", week: -1, done: [{ id: "X", title: "", when: "" }] });
    expect(errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe("예시 폴더", () => {
  const example = parseBoardFile(readFileSync(resolve(EXAMPLE_DIR, "board.json"), "utf8"));

  it("예시 판 파일은 확인을 통과한다", () => {
    expect(example.ok ? [] : example.errors).toEqual([]);
  });

  it("씨앗 자료(fixtures)의 같은 프로젝트와 어긋나지 않는다: 번호 · 문장 · 주차 · 항목의 이름과 글", () => {
    if (!example.ok) throw new Error("예시가 통과하지 못했다");
    const fixture = PROJECTS.find((p) => p.id === PROJECT_A1)!;
    expect(example.board.projectId).toBe(fixture.id);
    expect(example.board.headline).toBe(fixture.headline);
    expect([example.board.week, example.board.weeksTotal]).toEqual([fixture.week, fixture.weeksTotal]);
    const byId = new Map(example.board.items.map((it) => [it.id, it]));
    for (const it of fixture.items) {
      expect(byId.get(it.id)?.title, it.id).toBe(it.title);
      expect(byId.get(it.id)?.kind, it.id).toBe(it.kind);
    }
    // 답을 기다리는 질문 수가 씨앗의 askOpen 과 같다.
    expect(example.board.items.filter((it) => it.kind === "ask" && !it.closed)).toHaveLength(fixture.askOpen);
  });

  it("예시에는 실제 주소가 없다: 이메일 · 웹 주소가 들어 있지 않다", () => {
    const text = readFileSync(resolve(EXAMPLE_DIR, "board.json"), "utf8");
    expect(text).not.toMatch(/@|https?:\/\//);
  });
});

describe("판 파일 — 「보내 주실 것」의 묶음(tasks)", () => {
  const guide = [
    { title: "번호", body: "설명", submit: [{ kind: "text", key: "duns", label: "번호", example: "123456789", format: "duns" }, { kind: "done", key: "duns-done" }] },
    { title: "애플", body: "설명", submit: [{ kind: "done", key: "apple" }] },
  ];
  const withTasks = (tasks: unknown, more = {}) => ({ ...base(), guide, tasks, ...more });
  const good = [
    { title: "번호", due: "2026-12-30", parts: ["duns"], link: { label: "번호가 없어요", url: "https://example.com/a", done: "duns-done" } },
    { title: "질문", due: "되도록 빨리", parts: ["ask-a"] },
    { title: "계정", parts: ["apple"], after: { part: "duns", label: "번호 다음" }, body: "나중에 합니다." },
  ];

  const stepsOf = (steps: unknown) => [{ ...good[0], link: { ...good[0].link, steps } }];

  it("화면 캡처 안내(link.steps)도 적은 그대로 실린다", () => {
    const tasks = stepsOf([{ text: "이름을 적습니다.", media: "m-a" }, { text: "보냅니다.", media: "m-a" }]);
    const r = validateBoardFile(withTasks(tasks));
    expect(r.ok && r.board.tasks).toEqual(tasks);
  });
  it("적은 그대로 실린다. 없어도 된다", () => {
    const r = validateBoardFile(withTasks(good, { tasksNote: "먼저 연락드립니다." }));
    expect(r.ok && [r.board.tasks, r.board.tasksNote]).toEqual([good, "먼저 연락드립니다."]);
    const none = validateBoardFile(base());
    expect(none.ok && none.board.tasks).toBeUndefined();
  });

  it.each([
    ["없는 이름을 가리킴", [{ title: "가", parts: ["nope"] }], /tasks.*nope/],
    ["같은 단계를 두 번(칸 이름이 달라도)", [{ title: "가", parts: ["duns"] }, { title: "나", parts: ["duns-done"] }], /두 번/],
    ["앞 단계가 앞줄에 없음", [good[2], good[0]], /앞줄/],
    ["기다리는 줄에 설명이 없음", [good[0], { ...good[2], body: undefined }], /설명을 적습니다/],
    ["없는 날짜", [{ title: "가", due: "2026-02-30", parts: ["duns"] }], /날짜는/],
    ["https 가 아닌 주소", [{ ...good[0], link: { label: "가", url: "http://a.b" } }], /https/],
    ["링크가 없는 칸을 가리킴", [{ ...good[0], link: { ...good[0].link, done: "apple" } }], /done\) 칸이 없습니다/],
    ["안내가 비었음", stepsOf([]), /steps.*1개에서 8개/],
    ["안내가 아홉 단계", stepsOf(Array(9).fill({ text: "가", media: "m-a" })), /steps.*1개에서 8개/],
    ["안내의 그림이 목록에 없음", stepsOf([{ text: "가", media: "nope" }]), /steps\[0\]\.media.*nope/],
    ["안내의 문장이 없음", stepsOf([{ media: "m-a" }]), /steps\[0\]\.text/],
    ["안내의 문장이 김", stepsOf([{ text: "가".repeat(61), media: "m-a" }]), /60자까지/],
    ["안내에 모르는 이름", stepsOf([{ text: "가", media: "m-a", url: "b" }]), /steps\[0\]\.url/],
    ["빈 묶음", [{ title: "가", parts: [] }], /1개에서/],
  ])("%s → 멈춘다", (_, tasks, message) => expect(errorsOf(withTasks(tasks)).join("\n")).toMatch(message));
});
