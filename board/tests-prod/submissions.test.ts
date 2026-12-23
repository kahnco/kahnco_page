import { Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { uploadFilePath } from "../model.ts";
import { PROJECT_A1, PROJECT_B1 } from "../scripts/fixtures.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { listSubmissions, main, submissionLines } from "../scripts/prod/submissions.ts";
import { seed } from "../scripts/seed.ts";
import { open } from "./helpers.ts";

// 고객이 보낸 것 한 번에 보기(board:prod:submissions)를 에뮬레이터에 대고 돌린다.
// 파일 하나 · 글 하나 · 다 했습니다 하나를 고객 화면과 같은 모양으로 넣어 두고, 시각순으로 한 목록에 나오는지 본다.

let conn: ProdConnection;
const T1 = Date.parse("2026-12-20T01:00:00Z");
const T2 = Date.parse("2026-12-22T01:00:00Z");
const T3 = Date.parse("2026-12-24T01:00:00Z");
const by = { byUid: "uid-x", byEmail: "seojin@motungi.example.com", byName: "김서진" };

beforeAll(async () => {
  await seed();
  conn = open();
  const file = `${T2}-logo.png`;
  await conn.bucket().file(uploadFilePath(PROJECT_A1, "logo", file)).save(Buffer.from("png"), { contentType: "application/octet-stream" });
  await conn.db.collection(`boardProjects/${PROJECT_A1}/uploads`).add({ stepKey: "logo", file, name: "로고.png", size: 3, ...by, at: Timestamp.fromMillis(T2) });
  const subs = conn.db.collection(`boardProjects/${PROJECT_A1}/submissions`);
  await subs.add({ stepKey: "duns", kind: "text", value: "123456789", note: "", ...by, at: Timestamp.fromMillis(T1) });
  await subs.add({ stepKey: "duns-done", kind: "done", value: "", note: "신청 끝", ...by, at: Timestamp.fromMillis(T3) });
  await conn.db.collection(`boardProjects/${PROJECT_B1}/submissions`).add({ stepKey: "mail", kind: "text", value: "dev@neuru.example.com", note: "", ...by, at: Timestamp.fromMillis(T3) });
});
afterAll(async () => {
  await conn.bucket().deleteFiles({ prefix: `boardProjects/${PROJECT_A1}/uploads/` });
  for (const pid of [PROJECT_A1, PROJECT_B1]) {
    for (const c of ["uploads", "submissions"]) for (const d of (await conn.db.collection(`boardProjects/${pid}/${c}`).get()).docs) await d.ref.delete();
  }
  await conn.close();
});

describe("board:prod:submissions", () => {
  it("파일 · 글 · 다 했습니다를 프로젝트마다 시각순으로 한 목록에. 보낸 사람 이메일은 가린다", async () => {
    const rows = await listSubmissions(conn);
    expect(rows.map((r) => [r.projectId, r.kind, r.stepKey, r.what])).toEqual([
      [PROJECT_A1, "text", "duns", "123456789"],
      [PROJECT_A1, "file", "logo", "로고.png 1KB"],
      [PROJECT_A1, "done", "duns-done", "신청 끝"],
      [PROJECT_B1, "text", "mail", "dev@neuru.example.com"],
    ]);
    const lines = submissionLines(rows).join("\n");
    expect(lines).toMatch(/\[duns\] 글  123456789  김서진\(s\*{5}@motungi\.example\.com\)/);
    expect(lines).toMatch(/\[duns-done\] 다 했습니다  신청 끝/);
    expect(lines).not.toMatch(/seojin@/);
    expect(lines).toMatch(/모두 4건 · 파일 1 · 글 2 · 다 했습니다 1/);
  });

  it("--since 뒤의 것만 보인다", async () => {
    const rows = await listSubmissions(conn, new Date("2026-12-21T00:00:00Z"));
    expect(rows.map((r) => r.stepKey)).toEqual(["logo", "duns-done", "mail"]);
  });

  it("잠금 장치: --project 없이 · 모르는 옵션 · 틀린 시각 · --out 은 멈춘다", async () => {
    await expect(main([])).rejects.toThrow();
    await expect(main(["--project", "yourthoughts-5138d", "--out", "/tmp/x"])).rejects.toThrow();
    await expect(main(["--project", "yourthoughts-5138d", "--since", "어제"])).rejects.toThrow();
  });
});
