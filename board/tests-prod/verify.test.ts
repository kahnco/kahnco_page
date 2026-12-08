import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { baseUrl } from "../scripts/emulator.ts";
import type { ProdConnection } from "../scripts/prod/connect.ts";
import { emulatorEndpoints, PREFIX, runVerify, summaryTable, sweep, type VerifyResult } from "../scripts/prod/verify.ts";
import { seed } from "../scripts/seed.ts";
import { BUCKET, emu, open, wholeSnapshot } from "./helpers.ts";

// 배포 확인 스크립트를 에뮬레이터에 대고 처음부터 끝까지 돌린다: 표 전체가 통과하는지, 만든 것을 전부 지우는지,
// 규칙을 일부러 풀면 그것을 잡아내는지.

let conn: ProdConnection;
const API_KEY = "demo-api-key-for-verify";
const options = () => ({ endpoints: emulatorEndpoints(process.env), apiKey: API_KEY, bucket: BUCKET });
const failed = (r: VerifyResult) => r.rows.filter((row) => row.ok === false).map((row) => `${row.who} · ${row.what} → ${row.got}`);

/** 에뮬레이터의 Firestore 규칙을 바꿔 끼운다. */
async function loadFirestoreRules(content: string): Promise<void> {
  const res = await fetch(`${baseUrl(emu.firestore)}/emulator/v1/projects/${emu.projectId}:securityRules`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content }] } }),
  });
  if (!res.ok) throw new Error(`규칙을 바꿔 끼우지 못했습니다: ${res.status} ${await res.text()}`);
}
const REAL_RULES = readFileSync(resolve(import.meta.dirname, "../firestore.rules"), "utf8");

beforeAll(async () => {
  await seed();
  conn = open();
});
afterAll(async () => {
  await loadFirestoreRules(REAL_RULES);
  await conn.close();
});

describe("배포 확인 — 에뮬레이터에서 처음부터 끝까지", () => {
  let result: VerifyResult;
  let before: unknown;

  it("표 전체가 통과하고, 실패가 없다", async () => {
    before = await wholeSnapshot(conn);
    result = await runVerify(conn, options());
    expect(failed(result)).toEqual([]);
    expect(result.failed).toBe(0);
    expect(result.rows.filter((r) => r.ok === true)).toHaveLength(109);
    expect(result.rows.filter((r) => r.ok === null)).toHaveLength(5);
  });

  it("끝나면 만든 것이 하나도 남지 않는다: 문서 · 파일 · 계정이 돌리기 전과 글자 하나 다르지 않다", async () => {
    expect(result.leftovers).toBe(0);
    const after = await wholeSnapshot(conn);
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toContain(PREFIX);
  });

  it("서로의 것이 보이지 않는지를 양쪽에서 물었다: 프로젝트 · 항목 · 답 · 그림 정보 · 그림 파일 · 사람", () => {
    for (const who of ["고객 A", "고객 B"]) {
      for (const what of ["남의 프로젝트 문서", "남의 항목 하나", "남의 항목 목록", "남의 답 하나", "남의 답 목록", "남의 그림 정보", "남의 그림 파일", "남의 사람 문서"]) {
        const row = result.rows.find((r) => r.who === who && r.what === what);
        expect(row, `${who} · ${what}`).toMatchObject({ expect: "403", got: "403", ok: true });
      }
      expect(result.rows.find((r) => r.who === who && r.what.startsWith("자기 그림 파일"))).toMatchObject({ expect: "200", ok: true });
      for (const what of ["프로젝트 목록 통째로", "고객사 목록", "사람 목록", "관리자 명단 목록", "저장소 폴더 목록", "자기 폴더에 파일 올리기", "자기 그림 파일 지우기", "남의 프로젝트에 답 만들기"]) {
        expect(result.rows.find((r) => r.who === who && r.what === what), `${who} · ${what}`).toMatchObject({ expect: "403", ok: true });
      }
      for (const what of ["조건이 하나뿐인 목록 질의(이메일만)", "남의 고객사를 적은 목록 질의", "여러 프로젝트의 항목을 한 번에(컬렉션 그룹)", "여러 프로젝트의 답을 한 번에(컬렉션 그룹)"]) {
        expect(result.rows.find((r) => r.who === who && r.what === what), `${who} · ${what}`).toMatchObject({ got: "거절", ok: true });
      }
    }
  });

  it("로그인 없이는 그림도 문서도 403 이다", () => {
    const anon = result.rows.filter((r) => r.who === "로그인 없이");
    expect(anon).toHaveLength(7);
    for (const row of anon) expect(row, row.what).toMatchObject({ expect: "403", got: "403", ok: true });
  });

  it("Storage 규칙의 두 갈래(멤버 · 관리자)와 접근 끊기, CORS 를 물었다", () => {
    const find = (who: string, what: string) => result.rows.find((r) => r.who === who && r.what.startsWith(what));
    expect(find("확인용 관리자", "고객 A 의 그림 파일")).toMatchObject({ expect: "200", ok: true });
    expect(find("고객 A (꺼 둔 뒤)", "자기 그림 파일")).toMatchObject({ got: "403", ok: true });
    expect(find("확인용 관리자 (명단에서 뺀 뒤)", "고객 A 의 그림 파일")).toMatchObject({ got: "403", ok: true });
    expect(result.rows.filter((r) => r.who === "CORS")).toHaveLength(4);
    for (const origin of ["https://board.kahnco.me", "https://kahnco-board.web.app"]) {
      expect(result.rows.filter((r) => r.who === "CORS" && r.what.startsWith(origin)).every((r) => r.ok === true), origin).toBe(true);
    }
  });

  it("지우기를 물었다: 고객은 못 지우고, 관리자도 답은 못 지우며, 프로젝트를 지우면 그 고객이 글 · 기록 · 그림 파일을 바로 잃고, 정리 스크립트가 실제로 지운다", () => {
    const find = (who: string, what: string) => result.rows.find((r) => r.who === who && r.what.startsWith(what));
    for (const what of ["자기 프로젝트 지우기", "자기 사람 문서 지우기", "자기 고객사 지우기"]) {
      expect(find("고객 B", what), what).toMatchObject({ expect: "403", got: "403", ok: true });
    }
    expect(find("확인용 관리자", "살아 있는 프로젝트의 답 지우기")).toMatchObject({ expect: "403", got: "403", ok: true });
    expect(find("확인용 관리자", "프로젝트 문서를 통째로 지우기")).toMatchObject({ expect: "403", got: "403", ok: true });
    expect(find("확인용 관리자", "고객 B 의 프로젝트 지우기(지움 표시)")).toMatchObject({ expect: "200", got: "200", ok: true });
    for (const what of ["자기 프로젝트 문서", "자기 항목 목록", "자기 답 목록", "자기 그림 파일"]) {
      expect(find("고객 B (프로젝트를 지운 뒤)", what), what).toMatchObject({ expect: "403", got: "403", ok: true });
    }
    expect(find("고객 B (프로젝트를 지운 뒤)", "내 프로젝트 목록 질의")).toMatchObject({ expect: "[]", got: "[]", ok: true });
    for (const what of ["지운 프로젝트의 그림 파일", "지운 프로젝트에 다시 배정", "지운 프로젝트의 답 지우기"]) {
      expect(find("확인용 관리자 (프로젝트를 지운 뒤)", what), what).toMatchObject({ expect: "403", got: "403", ok: true });
    }
    expect(find("확인용 관리자", "고객 B 의 사람 지우기")).toMatchObject({ got: "200", ok: true });
    expect(find("고객 B (사람을 지운 뒤)", "자기 사람 문서")).toMatchObject({ got: "404", ok: true });
    expect(find("고객 B (사람을 지운 뒤)", "내 프로젝트 목록 질의")).toMatchObject({ got: "거절", ok: true });
    expect(find("확인용 관리자", "비어 있는 고객사 지우기")).toMatchObject({ got: "200", ok: true });
    expect(find("정리 스크립트", "지운 프로젝트의 문서 · 파일을 실제로 지움")).toMatchObject({ got: "1개 지움 · 0개 남음", ok: true });
    // 한쪽을 지워도 다른 쪽은 그대로 본다.
    expect(result.rows.filter((r) => r.who === "고객 A (고객 B 의 것을 지운 뒤)")).toHaveLength(2);
    expect(result.rows.filter((r) => r.who === "고객 A (고객 B 의 것을 지운 뒤)").every((r) => r.ok === true && r.expect === "200")).toBe(true);
  });

  it("내려받기 주소와 로그인 설정은 알리기만 한다(통과 · 실패로 치지 않는다)", () => {
    const notes = result.rows.filter((r) => r.ok === null);
    expect(notes.map((r) => r.what)).toEqual(
      expect.arrayContaining([
        "멤버가 클라이언트 SDK 의 getDownloadURL 로 내려받기 주소를 만들 수 있는가",
        "틀린 비밀번호와 없는 이메일의 로그인 응답이 같은가(이메일 열거 방지)",
        "6자 비밀번호로 가입이 되는가(비밀번호 정책 10자)",
      ]),
    );
    for (const n of notes) expect(n.who).toBe("알림");
  });

  it("표에는 프로젝트 이름과 합계가 있고, 비밀번호 · 로그인 표 · 웹 API 키 · 내려받기 주소가 없다", () => {
    const text = summaryTable(conn.target, result).join("\n");
    expect(text).toContain(`현황판 배포 확인 — 프로젝트 ${emu.projectId}`);
    expect(text).toMatch(/통과 \d+ · 실패 0 · 알림 \d+ · 지운 뒤 남은 확인용 자료 0개/);
    expect(text).not.toContain(API_KEY);
    expect(text).not.toMatch(/token=|eyJ[A-Za-z0-9_-]{10,}|aA1!/);
  });
});

describe("배포 확인 — 지난번에 남은 것과 풀린 규칙", () => {
  it("지난번에 멈춰 남은 확인용 자료가 있어도 먼저 지우고 돈다", async () => {
    await conn.db.doc(`boardClients/${PREFIX}client-a`).set({ name: "남은 것", active: true });
    await conn.db.doc(`boardProjects/${PREFIX}project-a/items/left`).set({ kind: "done" });
    await conn.auth.createUser({ uid: `${PREFIX}user-a`, email: `${PREFIX}a@zz-verify.example.com`, password: "left-over-password" });
    await conn.bucket().file(`boardProjects/${PREFIX}project-b/media/left.png`).save(Buffer.from("x"), { resumable: false });
    const result = await runVerify(conn, options());
    expect(failed(result)).toEqual([]);
    expect(result.leftovers).toBe(0);
    expect(await sweep(conn)).toBe(0);
  });

  it("일부러 풀어 보기: Firestore 규칙을 「로그인만 하면 읽기」로 바꾸면 실패를 잡아내고, 그래도 만든 것은 전부 지운다", async () => {
    await loadFirestoreRules(`rules_version = '2';
service cloud.firestore { match /databases/{database}/documents { match /{document=**} { allow read: if request.auth != null; } } }`);
    try {
      const before = await wholeSnapshot(conn);
      const result = await runVerify(conn, options());
      const names = failed(result);
      expect(result.failed).toBeGreaterThanOrEqual(20);
      for (const what of ["고객 A · 남의 프로젝트 문서 → 200", "고객 B · 남의 답 목록 → 200", "고객 A · 고객사 목록 → 200", "고객 B · 프로젝트 목록 통째로 → 200", "고객 A · 여러 프로젝트의 답을 한 번에(컬렉션 그룹) → 통과"]) {
        expect(names.some((n) => n.startsWith(what)), what).toBe(true);
      }
      // 로그인 없이는 여전히 막혀 있고(풀지 않은 것), 그것은 통과로 남는다.
      expect(result.rows.filter((r) => r.who === "로그인 없이" && r.what.endsWith("프로젝트 문서")).every((r) => r.ok === true)).toBe(true);
      expect(result.leftovers).toBe(0);
      expect(await wholeSnapshot(conn)).toEqual(before);
      expect(summaryTable(conn.target, result).join("\n")).toContain("실패가 있습니다");
    } finally {
      await loadFirestoreRules(REAL_RULES);
    }
  });

  it("일부러 풀어 보기: 관리자가 답과 프로젝트 문서를 지울 수 있게 바꾸면 지우기 줄이 실패로 잡히고, 그래도 만든 것은 전부 지운다", async () => {
    const loose = REAL_RULES.replace(
      "        allow update, delete: if false;\n      }\n\n      // 열람 기록.",
      "        allow update: if false;\n        allow delete: if isAdmin();\n      }\n\n      // 열람 기록.",
    ).replace("      allow delete: if false;\n\n      match /items/{itemId} {", "      allow delete: if isAdmin();\n\n      match /items/{itemId} {");
    expect(loose).not.toBe(REAL_RULES);
    expect(loose.match(/allow delete: if isAdmin\(\);/g)).toHaveLength(4);
    await loadFirestoreRules(loose);
    try {
      const before = await wholeSnapshot(conn);
      const result = await runVerify(conn, options());
      const names = failed(result);
      for (const what of ["확인용 관리자 · 살아 있는 프로젝트의 답 지우기(관리자도 못 함) → 200", "확인용 관리자 · 프로젝트 문서를 통째로 지우기(화면 쪽에서는 못 함) → 200"]) {
        expect(names.some((n) => n.startsWith(what)), `${what}\n${names.join("\n")}`).toBe(true);
      }
      expect(result.leftovers).toBe(0);
      expect(await wholeSnapshot(conn)).toEqual(before);
    } finally {
      await loadFirestoreRules(REAL_RULES);
    }
  });

  it("규칙을 되돌리면 다시 전부 통과한다", async () => {
    const result = await runVerify(conn, options());
    expect(failed(result)).toEqual([]);
    expect(result.leftovers).toBe(0);
  });
});
