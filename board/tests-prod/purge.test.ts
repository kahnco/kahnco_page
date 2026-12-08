import { FieldValue } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { baseUrl, getDocumentFields, patchDocument } from "../scripts/emulator.ts";
import { ADMIN, CLIENT_A, PEOPLE, PROJECT_A1, PROJECT_A2, PROJECT_B1 } from "../scripts/fixtures.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { audit, findDeleted, purgeLines, runPurge } from "../scripts/prod/purge.ts";
import { publishDirProd } from "../scripts/prod/publish.ts";
import { publishDir, PublishProblems } from "../scripts/publish.ts";
import { EXAMPLE_DIR, seed } from "../scripts/seed.ts";
import { emu, open, projectSnapshot, wholeSnapshot } from "./helpers.ts";

// 정리 스크립트(board:prod:purge)를 에뮬레이터에 대고 돌린다.
// 지움 표시는 관리 화면과 같은 길(관리자의 로그인 표 + 규칙)로 붙이고, 정리는 Admin SDK 로 한다.

let conn: ProdConnection;
const DOCS = `${baseUrl(emu.firestore)}/v1/projects/${emu.projectId}/databases/(default)/documents`;
const A1 = `boardProjects/${PROJECT_A1}`;

async function tokenOf(who: { email: string; password: string }): Promise<string> {
  const res = await fetch(`${baseUrl(emu.auth)}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: who.email, password: who.password, returnSecureToken: true }),
  });
  return ((await res.json()) as { idToken: string }).idToken;
}

/** 관리 화면의 「프로젝트 지우기」가 보내는 쓰기(명단 비우기 + deletedAt 서버 시각)를 그 로그인 표로 보낸다. 응답 상태. */
async function markDeleted(token: string, projectId: string): Promise<number> {
  const res = await fetch(`${DOCS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `projects/${emu.projectId}/databases/(default)/documents/boardProjects/${projectId}`, fields: { memberEmails: { arrayValue: {} } } },
          updateMask: { fieldPaths: ["memberEmails"] },
          updateTransforms: [{ fieldPath: "deletedAt", setToServerValue: "REQUEST_TIME" }],
          currentDocument: { exists: true },
        },
      ],
    }),
  });
  return res.status;
}

/** 통째 그림에서 그 프로젝트의 것만 뺀다. */
function without(snapshot: Awaited<ReturnType<typeof wholeSnapshot>>, projectId: string) {
  return {
    ...snapshot,
    projects: snapshot.projects.filter((p) => p.id !== projectId),
    subs: Object.fromEntries(Object.entries(snapshot.subs).filter(([k]) => !k.startsWith(`${projectId}/`))),
    files: snapshot.files.filter((f) => !f.name.startsWith(`boardProjects/${projectId}/`)),
  };
}

beforeAll(async () => {
  await seed();
  conn = open();
});
afterAll(async () => {
  await conn.close();
});

describe("지운 프로젝트 정리 — 실제용 스크립트", () => {
  let before: Awaited<ReturnType<typeof wholeSnapshot>>;

  it("지움 표시가 없으면 찾는 것도 지우는 것도 없다", async () => {
    before = await wholeSnapshot(conn);
    expect(await findDeleted(conn)).toEqual([]);
    const result = await runPurge(conn);
    expect(result).toEqual({ candidates: [], purged: [], leftovers: 0 });
    expect(await wholeSnapshot(conn)).toEqual(before);
    expect(purgeLines(conn.target, result, [], false).join("\n")).toContain("정리할 것이 없습니다");
  });

  it("살아 있는 프로젝트는 번호를 적어 줘도 지우지 않는다", async () => {
    const result = await runPurge(conn, { only: [PROJECT_A1, "pjDoesNotExist000001"] });
    expect(result.purged).toEqual([]);
    expect(result.candidates.map((c) => [c.id, c.skip])).toEqual([
      ["pjDoesNotExist000001", "그런 번호의 프로젝트 문서가 없습니다."],
      [PROJECT_A1, "지움 표시가 없는(살아 있는) 프로젝트입니다. 지우지 않습니다."],
    ]);
    expect(await wholeSnapshot(conn)).toEqual(before);
  });

  it("고객은 지움 표시를 붙일 수 없고, 관리자가 붙이면(규칙을 거쳐) 스크립트가 그 프로젝트를 찾는다", async () => {
    expect(await markDeleted(await tokenOf(PEOPLE.seojin), PROJECT_A1)).toBe(403);
    expect(await findDeleted(conn)).toEqual([]);
    expect(await markDeleted(await tokenOf(ADMIN), PROJECT_A1)).toBe(200);
    const found = await findDeleted(conn);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ id: PROJECT_A1, title: "모퉁이빵집 예약 주문 앱", clientId: CLIENT_A, files: 14, skip: undefined });
    expect(found[0].docs).toMatchObject({ items: 17, media: 13, answers: 3 });
    expect(found[0].deletedAt).toMatch(/^20\d\d-\d\d-\d\dT/);
  });

  it("지운 프로젝트에는 판을 올리지 않는다(에뮬레이터용 · 실제용 둘 다)", async () => {
    const marked = await projectSnapshot(PROJECT_A1);
    await expect(publishDirProd(conn, EXAMPLE_DIR)).rejects.toBeInstanceOf(PublishProblems);
    await expect(publishDir(emu, EXAMPLE_DIR)).rejects.toBeInstanceOf(PublishProblems);
    expect(await projectSnapshot(PROJECT_A1)).toEqual(marked);
  });

  it("--dry-run 은 무엇을 지울지만 알려 주고 아무것도 지우지 않는다", async () => {
    const marked = await wholeSnapshot(conn);
    const result = await runPurge(conn, { dryRun: true });
    expect(result.purged).toEqual([]);
    expect(await wholeSnapshot(conn)).toEqual(marked);
    const text = purgeLines(conn.target, result, [], true).join("\n");
    expect(text).toContain("(읽기만 했습니다)");
    expect(text).toMatch(new RegExp(`지울 것\\s+${PROJECT_A1} 「모퉁이빵집 예약 주문 앱」`));
    expect(text).toContain("answers 3 · items 17 · media 13");
    expect(text).toContain("파일 14개");
    expect(text).toContain("지울 프로젝트 1개 · 건너뛸 것 0개");
  });

  it("지움 표시는 있는데 명단이 남아 있으면(손으로 고친 흔적) 건너뛴다", async () => {
    await patchDocument(emu, `boardProjects/${PROJECT_A2}`, { deletedAt: new Date("2026-12-08T00:00:00Z") });
    const result = await runPurge(conn, { only: [PROJECT_A2] });
    expect(result.purged).toEqual([]);
    expect(result.candidates[0].skip).toMatch(/명단에 \d+명이 남아 있습니다/);
    expect(await getDocumentFields(emu, `boardProjects/${PROJECT_A2}`)).not.toBeNull();
    // 표시를 떼어 되돌려 둔다(정리 전이라면 이렇게 되살린다).
    await conn.db.doc(`boardProjects/${PROJECT_A2}`).update({ deletedAt: FieldValue.delete() });
    expect(await projectSnapshot(PROJECT_A2)).toEqual({
      project: before.projects.find((p) => p.id === PROJECT_A2)?.fields,
      items: before.subs[`${PROJECT_A2}/items`],
      media: before.subs[`${PROJECT_A2}/media`],
      answers: before.subs[`${PROJECT_A2}/answers`],
      events: before.subs[`${PROJECT_A2}/events`],
      files: before.files.filter((f) => f.name.startsWith(`boardProjects/${PROJECT_A2}/media/`)),
    });
  });

  it("정리하면 그 프로젝트의 문서 · 항목 · 그림 정보 · 답 · 열람 기록 · 파일이 전부 사라지고, 다른 것은 글자 하나 다르지 않다", async () => {
    await conn.db.doc(`${A1}/events/seen-1`).set({ type: "view", byUid: PEOPLE.seojin.uid, at: new Date("2026-11-21T01:00:00Z") });
    const result = await runPurge(conn);
    expect(result.purged).toEqual([PROJECT_A1]);
    expect(result.leftovers).toBe(0);
    expect(await projectSnapshot(PROJECT_A1)).toEqual({ project: null, items: [], media: [], answers: [], events: [], files: [] });
    expect(await wholeSnapshot(conn)).toEqual(without(before, PROJECT_A1));
    // 다른 프로젝트의 문서와 파일은 그대로다.
    expect((await projectSnapshot(PROJECT_B1)).files.length).toBeGreaterThan(0);
    const text = purgeLines(conn.target, result, [], false).join("\n");
    expect(text).toMatch(new RegExp(`지움\\s+${PROJECT_A1}`));
    expect(text).toContain("지운 프로젝트 1개 · 건너뛴 것 0개 · 지운 뒤 남은 문서 · 파일 0개");
  });

  it("한 번 더 돌려도 지울 것이 없다", async () => {
    const result = await runPurge(conn);
    expect(result).toEqual({ candidates: [], purged: [], leftovers: 0 });
    expect(await wholeSnapshot(conn)).toEqual(without(before, PROJECT_A1));
  });
});

describe("어긋난 것 점검 — 읽기만 한다", () => {
  it("씨앗 자료에는 어긋난 것이 없다", async () => {
    expect(await audit(conn)).toEqual([]);
  });

  it("사람 문서가 없는 이메일 · 다른 고객사의 이메일이 명단에 남은 프로젝트, 고객사 문서가 없는 사람 · 프로젝트를 알려 준다. 이메일은 가린다", async () => {
    const snapshot = await wholeSnapshot(conn);
    const original = (await conn.db.doc(`boardProjects/${PROJECT_A2}`).get()).get("memberEmails") as string[];
    await conn.db.doc(`boardProjects/${PROJECT_A2}`).update({ memberEmails: [...original, "gone.person@motungi.example.com", PEOPLE.maru.email] });
    await conn.db.doc("boardPeople/lost@nowhere.example.com").set({ email: "lost@nowhere.example.com", name: "길잃은", clientId: "client-removed", active: true });
    await conn.db.doc("boardProjects/pjOrphanProject00004").set({ clientId: "client-removed", title: "주인 없는 프로젝트", memberEmails: [] });
    const lines = await audit(conn);
    expect(lines).toEqual(
      expect.arrayContaining([
        `프로젝트 ${PROJECT_A2}: 명단의 g******@motungi.example.com 는 사람 문서가 없습니다(볼 수 없는 상태). 같은 이메일을 다시 등록하면 이 배정이 되살아납니다.`,
        `프로젝트 ${PROJECT_A2}: 명단의 m***@neuru.example.com 는 다른 고객사의 사람입니다(규칙이 막아 볼 수 없는 상태).`,
        "사람 l***@nowhere.example.com: 고객사 문서(client-removed)가 없습니다.",
        "프로젝트 pjOrphanProject00004: 고객사 문서(client-removed)가 없습니다. 관리 화면의 목록에 나오지 않습니다.",
      ]),
    );
    expect(lines).toHaveLength(4);
    expect(lines.join("\n")).not.toContain("gone.person");
    expect(lines.join("\n")).not.toContain(PEOPLE.maru.email);
    // 지움 표시가 붙은 프로젝트의 명단은 보지 않는다. 고치지도 않았다.
    await conn.db.doc("boardProjects/pjOrphanProject00004").update({ deletedAt: new Date() });
    expect(await audit(conn)).toHaveLength(3);
    const text = purgeLines(conn.target, { candidates: [], purged: [], leftovers: 0 }, lines, true).join("\n");
    expect(text).toContain("어긋난 것 점검: 4건 (알리기만 합니다. 고치지 않았습니다)");

    // 되돌려 둔다.
    await conn.db.doc(`boardProjects/${PROJECT_A2}`).update({ memberEmails: original });
    await conn.db.doc("boardPeople/lost@nowhere.example.com").delete();
    await conn.db.doc("boardProjects/pjOrphanProject00004").delete();
    expect(await wholeSnapshot(conn)).toEqual(snapshot);
  });
});
