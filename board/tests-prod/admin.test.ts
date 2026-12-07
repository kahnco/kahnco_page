import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAdmin } from "../scripts/admin.ts";
import { baseUrl, createAccount, getDocumentFields } from "../scripts/emulator.ts";
import { addProdAdmin, removeProdAdmin } from "../scripts/prod/admin.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { seed } from "../scripts/seed.ts";
import { emu, open } from "./helpers.ts";

// 실제용 관리자 명단 스크립트(Admin SDK)를 에뮬레이터에 대고 돌린다.

let conn: ProdConnection;
const WHO = { uid: "prod-admin-test", email: "new.admin@studio.example", password: "prod-admin-test-pw" };

beforeAll(async () => {
  await seed();
  await createAccount(emu, WHO);
  conn = open();
});
afterAll(async () => {
  await conn.close();
});

async function token(): Promise<string> {
  const res = await fetch(`${baseUrl(emu.auth)}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: WHO.email, password: WHO.password, returnSecureToken: true }),
  });
  return ((await res.json()) as { idToken: string }).idToken;
}
const clients = async () =>
  (await fetch(`${baseUrl(emu.firestore)}/v1/projects/${emu.projectId}/databases/(default)/documents/boardClients`, { headers: { Authorization: `Bearer ${await token()}` } })).status;

describe("관리자 명단 — 실제용 스크립트", () => {
  it("넣으면 이메일(소문자)이 문서 번호인 문서가 생기고, 그 계정은 다음 요청부터 관리자다", async () => {
    expect(await clients()).toBe(403);
    expect(await addProdAdmin(conn, "  New.Admin@Studio.Example ", new Date("2026-12-08T00:00:00Z"))).toBe(true);
    expect(await getDocumentFields(emu, "boardAdmins/new.admin@studio.example")).toEqual({
      email: { stringValue: "new.admin@studio.example" },
      createdAt: { timestampValue: "2026-12-08T00:00:00Z" },
    });
    expect(await clients()).toBe(200);
  });

  it("문서의 모양이 에뮬레이터용 스크립트가 만드는 것과 같다(필드 이름과 값의 종류)", async () => {
    await addAdmin(emu, "via.emulator@studio.example");
    const shape = (fields: Record<string, unknown> | null) => Object.entries(fields ?? {}).map(([k, v]) => `${k}:${Object.keys(v as object)[0]}`).sort();
    expect(shape(await getDocumentFields(emu, "boardAdmins/new.admin@studio.example"))).toEqual(
      shape(await getDocumentFields(emu, "boardAdmins/via.emulator@studio.example")),
    );
  });

  it("이미 있으면 그대로 둔다(넣은 시각을 바꾸지 않는다)", async () => {
    expect(await addProdAdmin(conn, "new.admin@studio.example", new Date("2030-01-01T00:00:00Z"))).toBe(false);
    expect((await getDocumentFields(emu, "boardAdmins/new.admin@studio.example"))!.createdAt).toEqual({ timestampValue: "2026-12-08T00:00:00Z" });
  });

  it("빼면 문서가 사라지고, 같은 계정이 다음 요청부터 관리자가 아니다", async () => {
    await removeProdAdmin(conn, "NEW.ADMIN@studio.example");
    expect(await getDocumentFields(emu, "boardAdmins/new.admin@studio.example")).toBeNull();
    expect(await clients()).toBe(403);
  });

  it("명단에 없는 이메일을 빼려 하면 멈춘다. 오류에는 가린 이메일만 싣는다", async () => {
    const err = await removeProdAdmin(conn, "nobody.here@studio.example").then(
      () => null,
      (e: Error) => e,
    );
    expect(err?.message).toBe("n******@studio.example 는 관리자 명단에 없습니다.");
    expect(err?.message).not.toContain("nobody.here");
  });

  it("이메일 모양이 아니면 아무것도 쓰지 않는다. 받은 글자를 오류에 싣지 않는다", async () => {
    for (const bad of [undefined, "", "not-an-email", "a/b@studio.example", "a b@studio.example"]) {
      const err = await addProdAdmin(conn, bad).then(
        () => null,
        (e: Error) => e,
      );
      expect(err?.message, String(bad)).toBe("이메일 모양이 아닙니다. 이메일 하나를 인자로 적어 주세요.");
    }
    expect(await getDocumentFields(emu, "boardAdmins/not-an-email")).toBeNull();
  });

  it("씨앗의 관리자와 고객 자료는 건드리지 않았다", async () => {
    expect(await getDocumentFields(emu, "boardAdmins/admin@studio.example")).not.toBeNull();
    expect(await getDocumentFields(emu, "boardPeople/seojin@motungi.example.com")).not.toBeNull();
  });
});
