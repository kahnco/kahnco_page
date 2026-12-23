import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { uploadFilePath } from "../model.ts";
import { PROJECT_A1 } from "../scripts/fixtures.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { downloadUploads, listUploads, localPath, main, uploadLines } from "../scripts/prod/uploads.ts";
import { seed } from "../scripts/seed.ts";
import { filesUnder, open } from "./helpers.ts";

// 고객이 올린 파일 보기 · 내려받기(board:prod:uploads)를 에뮬레이터에 대고 돌린다.
// 고객 화면이 남기는 것과 같은 모양(파일 + 정보)을 Admin SDK 로 넣어 두고, 읽기만 하는지 · 빠짐없이 보이는지 본다.

let conn: ProdConnection;
let out: string;
const STEP = "brand-files";
const T1 = Date.parse("2026-12-20T01:00:00Z");
const T2 = Date.parse("2026-12-22T01:00:00Z");

async function put(file: string, name: string, at: number, info: boolean) {
  const path = uploadFilePath(PROJECT_A1, STEP, file);
  await conn.bucket().file(path).save(Buffer.from(`내용 ${name}`), {
    contentType: "application/octet-stream",
    metadata: { contentDisposition: "attachment", metadata: { name, byUid: "uid-x" } },
  });
  if (info) {
    await conn.db.collection(`boardProjects/${PROJECT_A1}/uploads`).add({
      stepKey: STEP,
      file,
      name,
      size: 10,
      byUid: "uid-x",
      byEmail: "seojin@motungi.example.com",
      byName: "김서진",
      at: Timestamp.fromMillis(at),
    });
  }
}

beforeAll(async () => {
  await seed();
  conn = open();
  out = mkdtempSync(join(tmpdir(), "board-uploads-"));
  await put(`${T1}-logo.svg`, "로고.svg", T1, true);
  await put(`${T2}-guide.pdf`, "브랜드 안내/최종.pdf", T2, true);
  // 정보를 남기다 끊긴 파일(저장소에만 있다).
  await put(`${T2 + 1}-.zip`, "사진 모음.zip", T2, false);
});
afterAll(async () => {
  // 다른 시험(정리 스크립트의 파일 수 등)이 같은 에뮬레이터를 쓰므로 만든 것을 지운다.
  await conn.bucket().deleteFiles({ prefix: `boardProjects/${PROJECT_A1}/uploads/` });
  for (const d of (await conn.db.collection(`boardProjects/${PROJECT_A1}/uploads`).get()).docs) await d.ref.delete();
  await conn.close();
  rmSync(out, { recursive: true, force: true });
});

describe("board:prod:uploads", () => {
  it("올라온 파일을 오래된 것부터 빠짐없이 보이고, 정보 없이 파일만 있는 것도 알린다", async () => {
    const rows = await listUploads(conn);
    expect(rows.map((r) => [r.name, r.hasInfo, r.hasFile])).toEqual([
      ["로고.svg", true, true],
      ["브랜드 안내최종.pdf", true, true],
      ["사진 모음.zip", false, true],
    ]);
    const lines = uploadLines(rows).join("\n");
    expect(lines).toMatch(/김서진\(s\*{5}@motungi\.example\.com\)/);
    expect(lines).not.toMatch(/seojin@/);
    expect(lines).toMatch(/정보 없음/);
  });

  it("--since 뒤의 것만 보인다", async () => {
    const rows = await listUploads(conn, new Date("2026-12-21T00:00:00Z"));
    expect(rows.map((r) => r.name).sort()).toEqual(["브랜드 안내최종.pdf", "사진 모음.zip"]);
  });

  it("폴더로 내려받고, 다시 돌리면 있는 파일은 덮어쓰지 않는다. 프로젝트 쪽은 바뀌지 않는다", async () => {
    const before = await filesUnder(`boardProjects/${PROJECT_A1}/uploads/`);
    const rows = await listUploads(conn);
    const first = await downloadUploads(conn, rows, out);
    expect([...first.values()]).toEqual(["받음", "받음", "받음"]);
    expect(readFileSync(localPath(out, rows[0]), "utf8")).toBe("내용 로고.svg");
    expect(localPath(out, rows[0])).toBe(join(out, PROJECT_A1, STEP, `${T1}-로고.svg`));
    writeFileSync(localPath(out, rows[1]), "내가 고친 것");
    const again = await downloadUploads(conn, rows, out);
    expect([...again.values()]).toEqual(["있음", "있음", "있음"]);
    expect(readFileSync(localPath(out, rows[1]), "utf8")).toBe("내가 고친 것");
    expect(await filesUnder(`boardProjects/${PROJECT_A1}/uploads/`)).toEqual(before);
  });

  it("잠금 장치: --project 없이 · 모르는 옵션 · 틀린 시각은 아무것도 묻지 않고 멈춘다", async () => {
    await expect(main([])).rejects.toThrow();
    await expect(main(["--project", "yourthoughts-5138d", "--dryrun"])).rejects.toThrow();
    await expect(main(["--project", "yourthoughts-5138d", "--since", "어제"])).rejects.toThrow();
  });
});
