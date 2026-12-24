import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { patchDocument, setDocument } from "../scripts/emulator.ts";
import { EXAMPLE_PUBLISHED_AT, PEOPLE, PROJECT_A1, PROJECT_B1 } from "../scripts/fixtures.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { publishDirProd } from "../scripts/prod/publish.ts";
import { publishDir, PublishProblems } from "../scripts/publish.ts";
import { EXAMPLE_DIR, seed } from "../scripts/seed.ts";
import { emu, open, projectSnapshot } from "./helpers.ts";

// 실제용 판 올리기(Admin SDK)가 에뮬레이터용 판 올리기와 같은 문서 · 같은 파일을 남기는지 본다.
// 같은 폴더를 두 길로 올리고, 에뮬레이터에 남은 것을 글자 하나까지 견준다.

let conn: ProdConnection;
const NOW = new Date(EXAMPLE_PUBLISHED_AT);
const A1 = `boardProjects/${PROJECT_A1}`;

/** 씨앗을 넣고, 답 · 열람 기록 · 명단이 있는 상태로 만든다. */
async function fresh(): Promise<void> {
  await seed();
  await setDocument(emu, `${A1}/events/seen-1`, { type: "view", byUid: PEOPLE.seojin.uid, at: new Date("2026-11-21T01:00:00Z") });
}

/** 판의 내용(항목 · 그림 정보 · 파일)만 지우고, 판 올리기가 고치는 프로젝트 필드를 엉뚱한 값으로 바꿔 둔다. */
async function wipeBoard(): Promise<void> {
  for (const sub of ["items", "media"]) {
    const snap = await conn.db.collection(`${A1}/${sub}`).get();
    for (const d of snap.docs) await d.ref.delete();
  }
  await conn.bucket().deleteFiles({ prefix: `${A1}/media/` });
  await patchDocument(emu, A1, { headline: "지워 둔 문장", week: 0, weeksTotal: 0, askOpen: 9, nextUpdate: undefined, deliveryDue: undefined, guide: undefined, stages: undefined, faq: [{ q: "예전 판의 질문", a: "올리면 지워진다" }], updatedAt: new Date(0) });
}

/** 예시 폴더에서 영상 하나(멈춘 그림 포함)와 항목 둘을 뺀 폴더. */
function smallerDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "board-prod-publish-"));
  cpSync(EXAMPLE_DIR, dir, { recursive: true });
  const board = JSON.parse(readFileSync(join(dir, "board.json"), "utf8"));
  board.doing = board.doing.filter((it: { id: string }) => it.id !== "doing-time");
  board.todo = board.todo.filter((it: { id: string }) => it.id !== "todo-store");
  delete board.media["m-time"];
  board.headline = "판을 줄여 다시 올렸습니다";
  writeFileSync(join(dir, "board.json"), JSON.stringify(board));
  return dir;
}

beforeAll(() => {
  conn = open();
});
afterAll(async () => {
  await conn.close();
});

describe("판 올리기 — 실제용(Admin SDK)과 에뮬레이터용이 같은 결과를 남긴다", () => {
  it("같은 폴더를 올리면 프로젝트 문서 · 항목 17개 · 그림 정보 17개 · 파일 18개가 글자 하나 다르지 않다", async () => {
    await fresh();
    await publishDir(emu, EXAMPLE_DIR, { now: NOW });
    const viaEmulator = await projectSnapshot(PROJECT_A1);
    expect(viaEmulator.items).toHaveLength(17);
    expect(viaEmulator.media).toHaveLength(17);
    expect(viaEmulator.files).toHaveLength(18);

    await wipeBoard();
    expect((await projectSnapshot(PROJECT_A1)).items).toHaveLength(0);
    const { plan, uploaded } = await publishDirProd(conn, EXAMPLE_DIR, { now: NOW });
    expect(uploaded).toBe(18);
    expect(plan.summary).toMatchObject({ items: 17, itemsNew: 17, media: 17 });
    expect(await projectSnapshot(PROJECT_A1)).toEqual(viaEmulator);
  });

  it("답 · 열람 기록 · 볼 수 있는 사람 · 고객사 · 이름 · 상태는 건드리지 않는다", async () => {
    await fresh();
    const before = await projectSnapshot(PROJECT_A1);
    expect(before.answers.length).toBeGreaterThan(0);
    expect(before.events).toHaveLength(1);
    await wipeBoard();
    await publishDirProd(conn, EXAMPLE_DIR, { now: new Date("2026-12-08T03:00:00Z") });
    const after = await projectSnapshot(PROJECT_A1);
    expect(after.answers).toEqual(before.answers);
    expect(after.events).toEqual(before.events);
    for (const field of ["memberEmails", "clientId", "title", "state", "deliveredAt"]) {
      expect(after.project![field], field).toEqual(before.project![field]);
    }
    // 고친 것은 판의 내용 9개 필드뿐이다.
    expect(Object.keys(after.project!).sort()).toEqual(Object.keys(before.project!).sort());
    expect(after.project!.updatedAt).toEqual({ timestampValue: "2026-12-08T03:00:00Z" });
  });

  it("두 번 올려도 같다. 바뀌지 않은 파일은 다시 올리지 않는다", async () => {
    await fresh();
    await publishDirProd(conn, EXAMPLE_DIR, { now: NOW });
    const once = await projectSnapshot(PROJECT_A1);
    const again = await publishDirProd(conn, EXAMPLE_DIR, { now: NOW });
    expect(again.uploaded).toBe(0);
    expect(again.plan.summary).toMatchObject({ itemsNew: 0, itemsRemoved: 0, mediaRemoved: 0 });
    expect(await projectSnapshot(PROJECT_A1)).toEqual(once);
  });

  it("--dry-run 은 아무것도 쓰지 않는다", async () => {
    await fresh();
    await wipeBoard();
    const before = await projectSnapshot(PROJECT_A1);
    const { plan, uploaded } = await publishDirProd(conn, EXAMPLE_DIR, { dryRun: true, now: NOW });
    expect(uploaded).toBe(0);
    expect(plan.summary.itemsNew).toBe(17);
    expect(await projectSnapshot(PROJECT_A1)).toEqual(before);
  });

  it("판에서 뺀 항목 · 그림 · 파일을 지우는 것도 두 길이 같다", async () => {
    const dir = smallerDir();
    await fresh();
    await publishDir(emu, dir, { now: NOW });
    const viaEmulator = await projectSnapshot(PROJECT_A1);
    expect(viaEmulator.items).toHaveLength(15);
    expect(viaEmulator.files.map((f) => f.name).filter((n) => n.includes("m-time"))).toEqual([]);

    await fresh();
    const { plan } = await publishDirProd(conn, dir, { now: NOW });
    expect(plan.summary).toMatchObject({ items: 15, itemsRemoved: 2, media: 16, mediaRemoved: 1 });
    expect(plan.deleteFiles.sort()).toEqual([`${A1}/media/m-time.poster.png`, `${A1}/media/m-time.webm`]);
    expect(await projectSnapshot(PROJECT_A1)).toEqual(viaEmulator);
  });

  it("다른 프로젝트는 건드리지 않는다. 없는 프로젝트에는 올리지 않는다(프로젝트를 만들지 않는다)", async () => {
    await fresh();
    const other = await projectSnapshot(PROJECT_B1);
    await publishDirProd(conn, EXAMPLE_DIR, { now: NOW });
    expect(await projectSnapshot(PROJECT_B1)).toEqual(other);

    const dir = smallerDir();
    const board = JSON.parse(readFileSync(join(dir, "board.json"), "utf8"));
    board.projectId = "pjDoesNotExist000001";
    writeFileSync(join(dir, "board.json"), JSON.stringify(board));
    await expect(publishDirProd(conn, dir, { now: NOW })).rejects.toBeInstanceOf(PublishProblems);
    expect((await projectSnapshot("pjDoesNotExist000001")).project).toBeNull();
    expect((await projectSnapshot("pjDoesNotExist000001")).files).toEqual([]);
  });

  it("답이 달린 질문을 판에서 지우려 하면 멈추고 아무것도 쓰지 않는다", async () => {
    await fresh();
    await publishDirProd(conn, EXAMPLE_DIR, { now: NOW });
    const before = await projectSnapshot(PROJECT_A1);
    const dir = smallerDir();
    const board = JSON.parse(readFileSync(join(dir, "board.json"), "utf8"));
    board.ask = board.ask.filter((it: { id: string }) => it.id !== "ask-design");
    writeFileSync(join(dir, "board.json"), JSON.stringify(board));
    await expect(publishDirProd(conn, dir, { now: NOW })).rejects.toThrow(/답이 달린 질문은 판에서 지울 수 없습니다/);
    expect(await projectSnapshot(PROJECT_A1)).toEqual(before);
  });
});
