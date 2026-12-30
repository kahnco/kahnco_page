import { describe, expect, it } from "vitest";
import { validateBoardFile, type BoardFile } from "./board-file.ts";
import type { EmulatorTarget } from "./emulator.ts";
import { deleteFile, listDocuments, uploadFile, uploadFileIfChanged } from "./emulator.ts";
import { checkMedia, type CheckedMedia } from "./media-file.ts";
import { solidPng } from "./png.ts";
import {
  assertWritablePath,
  PROJECT_FIELDS,
  submitKeysOf,
  uploadKeysOf,
  publishBoard,
  publishDir,
  PublishProblems,
  readProjectDir,
  summaryLines,
  type PublishStore,
} from "./publish.ts";
import { EXAMPLE_DIR } from "./seed.ts";

const PID = "pjMotungiOrderApp001";
const BASE = `boardProjects/${PID}`;

/** 메모리 안의 가짜 저장소. 문서와 파일을 그대로 들고 있고, 무엇을 불렀는지 적어 둔다. */
function fakeStore() {
  const docs = new Map<string, Record<string, unknown>>();
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const calls: string[] = [];
  const clean = (data: Record<string, unknown>) => JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  const under = (pid: string, sub: string) =>
    [...docs.keys()].filter((k) => k.startsWith(`boardProjects/${pid}/${sub}/`)).map((k) => k.split("/").pop()!);
  const store: PublishStore = {
    async projectTitle(pid) {
      const d = docs.get(`boardProjects/${pid}`);
      return d ? String(d.title) : null;
    },
    async itemIds(pid) {
      return under(pid, "items");
    },
    async mediaDocs(pid) {
      return under(pid, "media").map((id) => {
        const d = docs.get(`boardProjects/${pid}/media/${id}`)!;
        return { id, paths: [d.path, d.poster].filter((p): p is string => typeof p === "string") };
      });
    },
    async answeredItemIds(pid) {
      return [...new Set(under(pid, "answers").map((id) => String(docs.get(`boardProjects/${pid}/answers/${id}`)!.itemId)))];
    },
    async patchProject(pid, data) {
      calls.push(`patch boardProjects/${pid} ${Object.keys(data).sort().join(",")}`);
      const next = { ...docs.get(`boardProjects/${pid}`)! };
      for (const [k, v] of Object.entries(data)) {
        if (v === undefined) delete next[k];
        else next[k] = v instanceof Date ? v.toISOString() : v;
      }
      docs.set(`boardProjects/${pid}`, next);
    },
    async setDoc(path, data) {
      calls.push(`set ${path}`);
      docs.set(path, clean(data));
    },
    async deleteDoc(path) {
      calls.push(`delete ${path}`);
      docs.delete(path);
    },
    async upload(path, bytes, contentType) {
      const had = files.get(path);
      if (had && had.contentType === contentType && Buffer.from(had.bytes).equals(Buffer.from(bytes))) return false;
      calls.push(`upload ${path}`);
      files.set(path, { bytes, contentType });
      return true;
    },
    async deleteFile(path) {
      calls.push(`deleteFile ${path}`);
      files.delete(path);
    },
  };
  /** 지금 들어 있는 것 전부(견주기 좋게 글자로). */
  const snapshot = () =>
    JSON.stringify([
      [...docs.entries()].sort(([a], [b]) => a.localeCompare(b)),
      [...files.entries()].map(([k, v]) => [k, v.contentType, v.bytes.length]).sort(),
    ]);
  return { store, docs, files, calls, snapshot };
}

/** 관리 화면에서 만든 프로젝트 하나 + 고객이 남긴 답 · 열람 기록. */
function seeded() {
  const fake = fakeStore();
  fake.docs.set(BASE, {
    clientId: "client-motungi",
    title: "모퉁이빵집 예약 주문 앱",
    state: "진행 중",
    headline: "프로젝트를 준비하고 있습니다",
    week: 0,
    weeksTotal: 0,
    askOpen: 0,
    memberEmails: ["seojin@motungi.example.com"],
  });
  fake.docs.set(`${BASE}/answers/a1`, { itemId: "ask-a", choice: "가", memo: "", byName: "윤서진" });
  fake.docs.set(`${BASE}/events/e1`, { type: "view", byUid: "uid-seojin" });
  return fake;
}

function boardOf(input: unknown): BoardFile {
  const r = validateBoardFile(input);
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.board;
}

const png = (shade: number) => checkMedia("x.png", solidPng(20, 42, [shade, shade, shade]));
const FILES = new Map<string, CheckedMedia>([
  ["a.png", png(10)],
  ["b.png", png(20)],
  ["clip.webm", { kind: "video", contentType: "video/webm", bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2]), stripped: 0 }],
]);

const first = () =>
  boardOf({
    projectId: PID,
    headline: "지금은 예약 화면을 만들고 있습니다",
    week: 2,
    weeksTotal: 6,
    schedule: { nextUpdate: "11월 24일(화)", delivery: "12월 11일(금)" },
    done: [{ id: "done-a", title: "메뉴 화면", when: "11월 10일", media: ["m-a"] }],
    doing: [{ id: "doing-clip", title: "시간 고르기", when: "2주차", media: ["m-clip"] }],
    ask: [
      { id: "ask-a", title: "가 질문", options: [{ label: "가", recommended: true }] },
      { id: "ask-b", title: "나 질문", options: [{ label: "나", media: "m-b" }] },
    ],
    todo: [{ id: "todo-a", title: "결제", when: "4주차" }],
    guide: [{ title: "사진", body: "보내 주십시오.", list: { title: "보내 주실 것", items: ["앞모습"] } }],
    stages: [{ title: "설계", when: "1주차" }, { title: "만들기", now: true }],
    tasks: [{ title: "질문 둘", due: "2026-11-24", parts: ["ask-a", "ask-b"] }],
    tasksNote: "먼저 연락드립니다.",
    media: {
      "m-a": { file: "a.png", caption: "메뉴" },
      "m-b": { file: "b.png" },
      "m-clip": { file: "clip.webm", caption: "시간 고르기", seconds: 12, w: 400, h: 840, poster: "a.png" },
    },
  });

const NOW = new Date("2026-11-20T01:00:00Z");

describe("판 올리기 — 무엇을 쓰는가", () => {
  it("상세 글과 첨부: 항목에 body · fileIds, 첨부 정보에 이름 · 크기. 빼고 다시 올리면 문서와 파일이 사라진다", async () => {
    const fake = seeded();
    const pdf = checkMedia("c.pdf", Buffer.from("%PDF-1.4\n%%EOF"));
    const input = { projectId: PID, headline: "가", week: 0, weeksTotal: 0 };
    const done = { id: "done-c", title: "계약", when: "12월 22일" };
    const board = boardOf({ ...input, done: [{ ...done, body: "글\n- 하나", files: ["f-c"] }], media: { "f-c": { file: "c.pdf", name: "계약서.pdf" } } });
    const { title, plan } = await publishBoard(fake.store, board, new Map([["c.pdf", pdf]]), { now: NOW });
    expect(fake.docs.get(`${BASE}/items/done-c`)).toMatchObject({ body: "글\n- 하나", fileIds: ["f-c"], mediaIds: [] });
    expect(fake.docs.get(`${BASE}/media/f-c`)).toEqual({ path: `${BASE}/media/f-c.pdf`, type: "pdf", caption: "", name: "계약서.pdf", size: 14 });
    expect(fake.files.get(`${BASE}/media/f-c.pdf`)!.contentType).toBe("application/pdf");
    expect(summaryLines(title, plan, true).join("\n")).toContain("첨부 계약서.pdf (1KB)");

    await publishBoard(fake.store, boardOf({ ...input, done: [done] }), new Map(), { now: NOW });
    expect(fake.docs.get(`${BASE}/items/done-c`)).not.toHaveProperty("fileIds");
    expect(fake.docs.has(`${BASE}/media/f-c`)).toBe(false);
    expect(fake.files.size).toBe(0);
  });

  it("질문의 버전(review): 문서에 실리고, 옛 그림의 파일도 남는다. 빼고 다시 올리면 함께 사라진다", async () => {
    const fake = seeded();
    const input = { projectId: PID, headline: "가", week: 0, weeksTotal: 0 };
    const review = { now: "2차", fixes: [{ text: "크게", pics: [1] }], marked: [1], pics: ["m-b"], past: [{ name: "1차", said: [{ from: "현황판", text: "크게\n진하게" }], pics: ["m-a"] }] };
    const board = boardOf({ ...input, ask: [{ id: "ask-a", title: "화면", review }], media: { "m-a": { file: "a.png" }, "m-b": { file: "b.png" } } });
    for (let i = 0; i < 2; i++) await publishBoard(fake.store, board, FILES, { now: NOW });
    expect(fake.docs.get(`${BASE}/items/ask-a`)).toMatchObject({ review });
    expect([...fake.files.keys()].sort()).toEqual([`${BASE}/media/m-a.png`, `${BASE}/media/m-b.png`]);

    await publishBoard(fake.store, boardOf({ ...input, ask: [{ id: "ask-a", title: "화면" }] }), new Map(), { now: NOW });
    expect(fake.docs.get(`${BASE}/items/ask-a`)).not.toHaveProperty("review");
    expect(fake.files.size).toBe(0);
  });

  it("항목 · 그림 정보 · 파일을 쓰고, 프로젝트 문서는 판의 내용만 고친다", async () => {
    const fake = seeded();
    const { title, plan } = await publishBoard(fake.store, first(), FILES, { now: NOW });
    expect(title).toBe("모퉁이빵집 예약 주문 앱");

    expect(fake.docs.get(`${BASE}/items/done-a`)).toMatchObject({ kind: "done", title: "메뉴 화면", order: 1, mediaIds: ["m-a"] });
    expect(fake.docs.get(`${BASE}/items/ask-b`)).toMatchObject({ kind: "ask", order: 4 });
    expect(fake.docs.get(`${BASE}/media/m-a`)).toEqual({ path: `${BASE}/media/m-a.png`, type: "image", w: 20, h: 42, caption: "메뉴" });
    expect(fake.docs.get(`${BASE}/media/m-clip`)).toEqual({
      path: `${BASE}/media/m-clip.webm`,
      type: "video",
      w: 400,
      h: 840,
      caption: "시간 고르기",
      seconds: 12,
      poster: `${BASE}/media/m-clip.poster.png`,
    });
    expect([...fake.files.keys()].sort()).toEqual(
      ["m-a.png", "m-b.png", "m-clip.poster.png", "m-clip.webm"].map((n) => `${BASE}/media/${n}`),
    );
    expect(fake.files.get(`${BASE}/media/m-clip.webm`)!.contentType).toBe("video/webm");

    expect(fake.docs.get(BASE)).toEqual({
      clientId: "client-motungi",
      title: "모퉁이빵집 예약 주문 앱",
      state: "진행 중",
      memberEmails: ["seojin@motungi.example.com"],
      headline: "지금은 예약 화면을 만들고 있습니다",
      week: 2,
      weeksTotal: 6,
      // 질문 둘 가운데 ask-a 에는 이미 답이 있다.
      askOpen: 1,
      updatedAt: NOW.toISOString(),
      nextUpdate: "11월 24일(화)",
      deliveryDue: "12월 11일(금)",
      guide: [{ title: "사진", body: "보내 주십시오.", list: { title: "보내 주실 것", items: ["앞모습"] } }],
      stages: [{ title: "설계", when: "1주차" }, { title: "만들기", now: true }],
      tasks: [{ title: "질문 둘", due: "2026-11-24", parts: ["ask-a", "ask-b"] }],
      tasksNote: "먼저 연락드립니다.",
    });
    expect(plan.summary).toMatchObject({ items: 5, itemsNew: 5, itemsRemoved: 0, media: 3, askOpen: 1, guide: 1, stages: 2, stageNow: "만들기", tasks: ["질문 둘"], oldFaq: false });
  });

  it("파일 칸은 uploadKeys, 글 · 다 했습니다 칸은 submitKeys 로 모은다. 하나도 없으면 지운다(undefined)", async () => {
    const guide = [
      { title: "가", body: "나", submit: [{ kind: "file" as const, key: "brand-files" }, { kind: "text" as const, key: "duns", label: "D-U-N-S" }] },
      { title: "다", body: "라" },
      { title: "마", body: "바", done: true as const, submit: [{ kind: "file" as const, key: "docs" }, { kind: "done" as const, key: "invite" }] },
    ];
    expect(uploadKeysOf(guide)).toEqual(["brand-files", "docs"]);
    expect(submitKeysOf(guide)).toEqual(["duns", "invite"]);
    expect(uploadKeysOf([{ title: "가", body: "나" }])).toBeUndefined();
    expect(submitKeysOf([{ title: "가", body: "나", submit: [{ kind: "file", key: "x" }] }])).toBeUndefined();
    expect(uploadKeysOf(undefined)).toBeUndefined();
    const { plan } = await publishBoard(seeded().store, first(), FILES, { now: NOW });
    expect("uploadKeys" in plan.project && plan.project.uploadKeys).toBeUndefined();
    expect("submitKeys" in plan.project && plan.project.submitKeys).toBeUndefined();
  });

  it("답 · 열람 기록 · 볼 수 있는 사람은 건드리지 않는다: 그쪽으로 가는 쓰기가 하나도 없다", async () => {
    const fake = seeded();
    const before = [fake.docs.get(`${BASE}/answers/a1`), fake.docs.get(`${BASE}/events/e1`)].map((d) => JSON.stringify(d));
    await publishBoard(fake.store, first(), FILES, { now: NOW });
    await publishBoard(fake.store, first(), FILES, { now: NOW });

    expect(fake.calls.filter((c) => /answers|events/.test(c))).toEqual([]);
    expect([fake.docs.get(`${BASE}/answers/a1`), fake.docs.get(`${BASE}/events/e1`)].map((d) => JSON.stringify(d))).toEqual(before);
    const patches = fake.calls.filter((c) => c.startsWith("patch "));
    expect(patches).toEqual([`patch ${BASE} ${[...PROJECT_FIELDS].sort().join(",")}`, `patch ${BASE} ${[...PROJECT_FIELDS].sort().join(",")}`]);
    expect(PROJECT_FIELDS).not.toContain("memberEmails");
    expect(PROJECT_FIELDS).not.toContain("clientId");
    expect(fake.docs.get(BASE)!.memberEmails).toEqual(["seojin@motungi.example.com"]);
    // 프로젝트 문서 자체, 다른 프로젝트, 답 · 기록의 경로로는 쓰지 않는다.
    for (const c of fake.calls.filter((x) => x.startsWith("set ") || x.startsWith("delete "))) {
      expect(c).toMatch(new RegExp(`^(set|delete) ${BASE}/(items|media)/[a-z0-9-]+$`));
    }
  });
});

describe("판 올리기 — 자주 묻는 질문은 공용이다", () => {
  const faq = [{ q: "언제 끝나나요?", a: "6주차입니다." }];

  it.each([
    ["파일에 faq 가 없어도", {}, false],
    ["파일에 faq 가 남아 있어도", { faq }, true],
  ])("%s 올리면 프로젝트 문서의 예전 faq 가 지워진다", async (_, extra, oldFaq) => {
    const fake = seeded();
    fake.docs.set(BASE, { ...fake.docs.get(BASE)!, faq });
    const board = boardOf({ projectId: PID, headline: "가", week: 0, weeksTotal: 0, ask: [{ id: "ask-a", title: "가 질문" }], ...extra });
    const { title, plan } = await publishBoard(fake.store, board, FILES, { now: NOW });
    expect(fake.docs.get(BASE)).not.toHaveProperty("faq");
    expect(plan.summary.oldFaq).toBe(oldFaq);
    expect(summaryLines(title, plan, false).some((l) => l.includes("faq 는 올리지 않습니다"))).toBe(oldFaq);
  });
});

describe("판 올리기 — 여러 번 올려도 같다", () => {
  it("같은 판을 두 번 올리면 문서도 파일도 글자 하나 다르지 않다", async () => {
    const fake = seeded();
    await publishBoard(fake.store, first(), FILES, { now: NOW });
    const once = fake.snapshot();
    const uploadsOnce = fake.calls.filter((c) => c.startsWith("upload ")).length;
    const { plan, uploaded } = await publishBoard(fake.store, first(), FILES, { now: NOW });
    expect(fake.snapshot()).toBe(once);
    // 바뀌지 않은 파일은 다시 올리지 않는다.
    expect(uploadsOnce).toBe(4);
    expect(uploaded).toBe(0);
    expect(fake.calls.filter((c) => c.startsWith("upload "))).toHaveLength(uploadsOnce);
    expect(plan.summary).toMatchObject({ itemsNew: 0, itemsRemoved: 0, mediaRemoved: 0 });
    expect(plan.deleteDocs).toEqual([]);
    expect(plan.deleteFiles).toEqual([]);
  });

  it("이름이 같은 항목은 그 문서를 고치고, 파일에서 빠진 항목 · 그림 · 파일은 지운다", async () => {
    const fake = seeded();
    await publishBoard(fake.store, first(), FILES, { now: NOW });
    const next = boardOf({
      projectId: PID,
      headline: "지금은 결제를 붙이고 있습니다",
      week: 3,
      weeksTotal: 6,
      done: [{ id: "done-a", title: "메뉴 화면을 고쳤습니다", when: "11월 10일", media: ["m-a"] }],
      ask: [
        { id: "ask-a", title: "가 질문", closed: true },
        { id: "ask-b", title: "나 질문" },
      ],
      media: { "m-a": { file: "a.png", caption: "메뉴" } },
    });
    const { plan } = await publishBoard(fake.store, next, FILES, { now: NOW });

    expect(fake.docs.get(`${BASE}/items/done-a`)).toMatchObject({ title: "메뉴 화면을 고쳤습니다" });
    expect(fake.docs.has(`${BASE}/items/todo-a`)).toBe(false);
    expect(fake.docs.has(`${BASE}/items/doing-clip`)).toBe(false);
    expect(fake.docs.has(`${BASE}/media/m-clip`)).toBe(false);
    expect([...fake.files.keys()]).toEqual([`${BASE}/media/m-a.png`]);
    expect(plan.summary).toMatchObject({ items: 3, itemsNew: 0, itemsRemoved: 2, mediaRemoved: 2, askOpen: 1 });
    // 일정을 파일에서 빼면 프로젝트 문서에서도 사라진다(그 칸을 그리지 않는다).
    expect(fake.docs.get(BASE)).not.toHaveProperty("nextUpdate");
    expect(fake.docs.get(BASE)).not.toHaveProperty("deliveryDue");
    // 진행해 주실 절차도 같다.
    expect(fake.docs.get(BASE)).not.toHaveProperty("guide");
    expect(fake.docs.get(BASE)).not.toHaveProperty("stages");
    expect(fake.docs.get(BASE)).not.toHaveProperty("tasks");
    expect(fake.docs.get(BASE)).not.toHaveProperty("tasksNote");
    // 답은 그대로다.
    expect(fake.docs.get(`${BASE}/answers/a1`)).toMatchObject({ itemId: "ask-a", choice: "가" });
  });

  it("그림의 파일 종류가 바뀌어 경로가 달라지면 예전 파일을 지운다", async () => {
    const fake = seeded();
    await publishBoard(fake.store, first(), FILES, { now: NOW });
    const files = new Map(FILES).set("a.webp", { kind: "image", contentType: "image/webp", bytes: new Uint8Array(8), w: 20, h: 42, stripped: 0 });
    const next = boardOf({ projectId: PID, headline: "가", week: 0, weeksTotal: 0, ask: [{ id: "ask-a", title: "가 질문" }], media: { "m-a": { file: "a.webp" } } });
    await publishBoard(fake.store, next, files, { now: NOW });
    expect([...fake.files.keys()]).toEqual([`${BASE}/media/m-a.webp`]);
  });
});

describe("판 올리기 — 올리지 않고 멈추는 경우", () => {
  const untouched = async (work: Promise<unknown>, fake: ReturnType<typeof seeded>, message: RegExp) => {
    const before = fake.snapshot();
    await expect(work).rejects.toThrow(message);
    expect(fake.snapshot()).toBe(before);
    expect(fake.calls).toEqual([]);
  };

  it("프로젝트가 없으면 만들지 않고 멈춘다", async () => {
    const fake = fakeStore();
    await untouched(publishBoard(fake.store, first(), FILES), fake as ReturnType<typeof seeded>, /프로젝트 「pjMotungiOrderApp001」가 없습니다/);
  });

  it("답이 달린 질문을 판에서 지우려 하면 멈추고, closed 로 두라고 알려 준다", async () => {
    const fake = seeded();
    fake.docs.set(`${BASE}/items/ask-a`, { kind: "ask", title: "가 질문" });
    const next = boardOf({ projectId: PID, headline: "가", week: 0, weeksTotal: 0 });
    await untouched(publishBoard(fake.store, next, FILES), fake, /답이 달린 질문은 판에서 지울 수 없습니다.*"closed": true/s);
  });

  it("board.json 이 가리키는 파일이 media 폴더에 없으면 멈춘다", async () => {
    const fake = seeded();
    await untouched(publishBoard(fake.store, first(), new Map([["a.png", png(1)]])), fake, /media 폴더에 「b.png」 파일이 없습니다/);
  });

  it("--dry-run 은 계획만 세우고 아무것도 쓰지 않는다", async () => {
    const fake = seeded();
    const before = fake.snapshot();
    const { title, plan } = await publishBoard(fake.store, first(), FILES, { dryRun: true, now: NOW });
    expect(fake.snapshot()).toBe(before);
    expect(fake.calls).toEqual([]);
    expect(summaryLines(title, plan, true)[0]).toContain("아무것도 쓰지 않았습니다");
  });

  it("쓰는 곳은 그 프로젝트의 items 와 media 뿐이다", () => {
    expect(() => assertWritablePath(PID, `${BASE}/items/done-a`)).not.toThrow();
    expect(() => assertWritablePath(PID, `${BASE}/media/m-a`)).not.toThrow();
    for (const path of [
      `${BASE}/answers/a1`,
      `${BASE}/events/e1`,
      BASE,
      `boardProjects/pjNeuruBookingApp003/items/done-a`,
      `${BASE}/items/done-a/deeper/x`,
      "boardPeople/seojin@motungi.example.com",
      "boardAdmins/admin@studio.example",
    ]) {
      expect(() => assertWritablePath(PID, path), path).toThrow(/거절/);
    }
  });
});

describe("판 올리기 — 프로젝트 폴더 읽기", () => {
  it("예시 폴더는 통과하고, board.json 이 가리키는 파일을 전부 읽는다", () => {
    const { board, files } = readProjectDir(EXAMPLE_DIR);
    expect(board.projectId).toBe(PID);
    expect([...files.keys()].sort()).toEqual([...new Set(board.media.flatMap((m) => (m.poster ? [m.file, m.poster] : [m.file])))].sort());
  });

  it("예시 폴더를 가짜 저장소에 두 번 올려도 같다", async () => {
    const fake = seeded();
    const { board, files } = readProjectDir(EXAMPLE_DIR);
    await publishBoard(fake.store, board, files, { now: NOW });
    const once = fake.snapshot();
    await publishBoard(fake.store, board, files, { now: NOW });
    expect(fake.snapshot()).toBe(once);
  });

  it("board.json 이 없는 폴더는 한국어로 알려 준다", () => {
    expect(() => readProjectDir("/no/such/folder")).toThrow(PublishProblems);
    expect(() => readProjectDir("/no/such/folder")).toThrow(/board\.json 이 없습니다/);
  });
});

describe("판 올리기 — 에뮬레이터가 아니면 보내지 않는다", () => {
  const good: EmulatorTarget = {
    projectId: "demo-kahnco-board",
    auth: { host: "127.0.0.1", port: 9942 },
    firestore: { host: "127.0.0.1", port: 8941 },
    storage: { host: "127.0.0.1", port: 9941 },
  };

  it.each(["yourthoughts-5138d", "kahnco-board", "my-demo-project"])("실제일 수 있는 프로젝트 %s 에는 요청을 보내지 않고 멈춘다", async (projectId) => {
    const real = { ...good, projectId };
    await expect(publishDir(real, EXAMPLE_DIR)).rejects.toThrow(/거절/);
    await expect(uploadFile(real, `${BASE}/media/a.png`, new Uint8Array(1), "image/png")).rejects.toThrow(/거절/);
    await expect(uploadFileIfChanged(real, `${BASE}/media/a.png`, new Uint8Array(1), "image/png")).rejects.toThrow(/거절/);
    await expect(deleteFile(real, `${BASE}/media/a.png`)).rejects.toThrow(/거절/);
    await expect(listDocuments(real, `${BASE}/answers`)).rejects.toThrow(/거절/);
  });

  it("내 컴퓨터가 아닌 저장소 주소 · 기본 포트에는 보내지 않는다", async () => {
    for (const storage of [
      { host: "firebasestorage.googleapis.com", port: 443 },
      { host: "storage.googleapis.com", port: 9941 },
      { host: "127.0.0.1", port: 443 },
    ]) {
      const far = { ...good, storage };
      await expect(publishDir(far, EXAMPLE_DIR)).rejects.toThrow(/거절/);
      await expect(uploadFile(far, `${BASE}/media/a.png`, new Uint8Array(1), "image/png")).rejects.toThrow(/거절/);
    }
  });

  it("저장소 에뮬레이터 주소 환경 변수가 바깥을 가리키거나 실제 서버 자격이 걸려 있으면 거절", async () => {
    const { assertEmulatorTarget } = await import("./emulator.ts");
    expect(() => assertEmulatorTarget(good, { FIREBASE_STORAGE_EMULATOR_HOST: "firebasestorage.googleapis.com" })).toThrow(/거절/);
    expect(() => assertEmulatorTarget(good, { STORAGE_EMULATOR_HOST: "https://storage.googleapis.com" })).toThrow(/거절/);
    expect(() => assertEmulatorTarget(good, { GOOGLE_APPLICATION_CREDENTIALS: "/tmp/key.json" })).toThrow(/거절/);
    expect(() => assertEmulatorTarget(good, { FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9941" })).not.toThrow();
  });

  it("저장소 포트가 설정에 없으면 파일을 올리지 않는다", async () => {
    const { storage: _none, ...noStorage } = good;
    await expect(uploadFile(noStorage, `${BASE}/media/a.png`, new Uint8Array(1), "image/png")).rejects.toThrow(/storage 에뮬레이터 포트가 없습니다/);
  });
});
