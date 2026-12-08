import { describe, expect, it } from "vitest";
import { main as adminMain } from "./admin.ts";
import {
  ALLOWED_PROJECTS,
  assertBucket,
  assertProdTarget,
  EMULATOR_ENV,
  emulatorTestTarget,
  maskEmail,
  parseArgs,
  underTestRunner,
  WRITE_FLAG,
} from "./guard.ts";
import { adminStore, main as publishMain } from "./publish.ts";
import { main as purgeMain, purgeLines, type PurgeCandidate } from "./purge.ts";
import { main as verifyMain } from "./verify.ts";
import type { ProdConnection } from "./connect.ts";
import { parseEnvFile, webConfigValue } from "./connect.ts";

const REAL = ALLOWED_PROJECTS[0];
const ok = ["--project", REAL, WRITE_FLAG];

describe("명령 줄 읽기", () => {
  it("--project 값 · --project=값 둘 다 받고, 나머지는 옵션과 인자로 나눈다", () => {
    expect(parseArgs(["a@b.co", "--project", REAL, "--dry-run"]).project).toBe(REAL);
    const args = parseArgs([`--project=${REAL}`, "folder", "--dry-run", "--bucket", "x.appspot.com"], ["--bucket"]);
    expect(args.project).toBe(REAL);
    expect(args.positionals).toEqual(["folder"]);
    expect([...args.flags]).toEqual(["--dry-run"]);
    expect(args.values.get("--bucket")).toBe("x.appspot.com");
  });

  it("--project 뒤에 값이 없으면 멈춘다(다음 옵션을 프로젝트 이름으로 삼지 않는다)", () => {
    expect(() => parseArgs(["--project"])).toThrow(/값이 없습니다/);
    expect(() => parseArgs(["--project", WRITE_FLAG])).toThrow(/값이 없습니다/);
    expect(() => parseArgs(["--project="])).toThrow(/값이 없습니다/);
  });
});

describe("실제 프로젝트 잠금 장치", () => {
  it("--project 와 쓰기 옵션을 직접 적고, 허용 목록의 프로젝트이며, 에뮬레이터 환경 변수가 없을 때만 통과한다", () => {
    expect(assertProdTarget(parseArgs(ok), {}, { writes: true })).toEqual({ kind: "production", projectId: REAL });
  });

  it("--project 를 적지 않으면 멈춘다. 환경 변수의 프로젝트 이름은 쓰지 않는다", () => {
    const env = { GCLOUD_PROJECT: REAL, GOOGLE_CLOUD_PROJECT: REAL, FIREBASE_PROJECT: REAL };
    expect(() => assertProdTarget(parseArgs([WRITE_FLAG]), env, { writes: true })).toThrow(/--project 를 적지 않았습니다/);
  });

  it("demo- 이름은 거절한다", () => {
    expect(() => assertProdTarget(parseArgs(["--project", "demo-kahnco-board", WRITE_FLAG]), {}, { writes: true })).toThrow(/에뮬레이터용 이름/);
  });

  it("허용 목록에 없는 프로젝트는 거절한다(비슷한 이름도)", () => {
    for (const id of ["some-other-project", `${REAL}x`, REAL.toUpperCase(), "yourthoughts"]) {
      expect(() => assertProdTarget(parseArgs(["--project", id, WRITE_FLAG]), {}, { writes: true }), id).toThrow(/허용된 프로젝트가 아닙니다/);
    }
  });

  it.each(EMULATOR_ENV)("에뮬레이터 환경 변수 %s 가 걸려 있으면 거절한다", (name) => {
    expect(() => assertProdTarget(parseArgs(ok), { [name]: "127.0.0.1:8941" }, { writes: true })).toThrow(new RegExp(`${name} 가 걸려 있습니다`));
  });

  it("쓰는 명령은 쓰기 옵션이 없으면 거절한다. 읽기만 하는 명령은 없어도 된다", () => {
    const args = parseArgs(["--project", REAL]);
    expect(() => assertProdTarget(args, {}, { writes: true })).toThrow(new RegExp(WRITE_FLAG));
    expect(assertProdTarget(args, {}, { writes: false }).projectId).toBe(REAL);
  });

  it("모르는 옵션은 거절한다(--dry-run 의 오타가 실제 쓰기가 되지 않게)", () => {
    expect(() => assertProdTarget(parseArgs([...ok, "--dryrun"]), {}, { writes: true, knownFlags: ["--dry-run"] })).toThrow(/모르는 옵션 「--dryrun」/);
    expect(() => assertProdTarget(parseArgs([...ok, "--dry-run"]), {}, { writes: true })).toThrow(/모르는 옵션/);
    expect(assertProdTarget(parseArgs([...ok, "--dry-run"]), {}, { writes: true, knownFlags: ["--dry-run"] }).kind).toBe("production");
  });
});

describe("시험 전용 대상(에뮬레이터)", () => {
  const env = {
    VITEST: "true",
    GCLOUD_PROJECT: "demo-kahnco-board",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8941",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9942",
    FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9941",
  };
  const worker = { __vitest_worker__: {} };

  it("시험 실행기 안이고, demo- 이름이고, 에뮬레이터 주소 셋이 내 컴퓨터일 때만 만들어진다", () => {
    expect(emulatorTestTarget(env, worker)).toEqual({ kind: "emulator-test", projectId: "demo-kahnco-board" });
    expect(underTestRunner()).toBe(true);
  });

  it("시험 실행기 밖에서는 만들 수 없다: 환경 변수만 흉내 내도, 전역 값만 있어도", () => {
    expect(() => emulatorTestTarget(env, {})).toThrow(/시험 실행기/);
    expect(() => emulatorTestTarget({ ...env, VITEST: undefined }, worker)).toThrow(/시험 실행기/);
  });

  it("실제 프로젝트 이름으로는 만들 수 없다", () => {
    expect(() => emulatorTestTarget({ ...env, GCLOUD_PROJECT: REAL }, worker)).toThrow(/demo-/);
    expect(() => emulatorTestTarget({ ...env, GCLOUD_PROJECT: undefined }, worker)).toThrow(/demo-/);
  });

  it.each(["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"])(
    "%s 가 없거나 바깥을 가리키면 만들 수 없다(Admin SDK 가 실제 서버로 가지 않게)",
    (name) => {
      expect(() => emulatorTestTarget({ ...env, [name]: undefined }, worker)).toThrow(new RegExp(name));
      expect(() => emulatorTestTarget({ ...env, [name]: "firestore.googleapis.com:443" }, worker)).toThrow(new RegExp(name));
    },
  );

  it("실제 서버 자격이 걸린 셸에서는 만들 수 없다", () => {
    expect(() => emulatorTestTarget({ ...env, GOOGLE_APPLICATION_CREDENTIALS: "/somewhere/key.json" }, worker)).toThrow(/GOOGLE_APPLICATION_CREDENTIALS/);
  });
});

describe("저장소 이름", () => {
  const target = { kind: "production" as const, projectId: REAL };
  it("그 프로젝트의 기본 저장소 이름 둘만 받는다", () => {
    expect(assertBucket(target, `${REAL}.firebasestorage.app`)).toBe(`${REAL}.firebasestorage.app`);
    expect(assertBucket(target, `${REAL}.appspot.com`)).toBe(`${REAL}.appspot.com`);
  });
  it("없거나 다른 프로젝트의 저장소면 거절한다", () => {
    expect(() => assertBucket(target, undefined)).toThrow(/저장소 이름이 없습니다/);
    expect(() => assertBucket(target, "other-project.appspot.com")).toThrow(/기본 저장소 이름이 아닙니다/);
    expect(() => assertBucket(target, `${REAL}.appspot.com.evil.example`)).toThrow(/기본 저장소 이름이 아닙니다/);
  });
});

describe("이메일 가리기", () => {
  it("@ 앞은 첫 글자만 남긴다", () => {
    expect(maskEmail("seojin@motungi.example.com")).toBe("s*****@motungi.example.com");
    expect(maskEmail("a@b.co")).toBe("a*@b.co");
    expect(maskEmail("very.long.local.part@b.co")).toBe("v******@b.co");
    expect(maskEmail("not-an-email")).toBe("(이메일 모양이 아님)");
  });
});

describe("웹 설정값 읽기", () => {
  it("이름=값 줄을 읽고 따옴표와 주석을 걸러 낸다", () => {
    expect(parseEnvFile('# 주석\nVITE_BOARD_FIREBASE_API_KEY=abc\nVITE_BOARD_FIREBASE_STORAGE_BUCKET="x.appspot.com"\n\n')).toEqual({
      VITE_BOARD_FIREBASE_API_KEY: "abc",
      VITE_BOARD_FIREBASE_STORAGE_BUCKET: "x.appspot.com",
    });
  });
  it("환경 변수가 먼저이고, 파일이 없으면 값이 없다", () => {
    expect(webConfigValue("VITE_BOARD_FIREBASE_API_KEY", { VITE_BOARD_FIREBASE_API_KEY: "from-env" }, "/nonexistent")).toBe("from-env");
    expect(webConfigValue("VITE_BOARD_FIREBASE_API_KEY", {}, "/nonexistent")).toBeUndefined();
  });
});

describe("실제용 명령은 잠금 장치를 통과하기 전에는 아무 데도 붙지 않는다", () => {
  const SECRET = "Private.Person@Example.com";

  it("관리자 명단: --project 없음 · 쓰기 옵션 없음 · 에뮬레이터 환경 · 다른 프로젝트 → 멈춤. 오류에 이메일을 싣지 않는다", async () => {
    const cases: [string[], Record<string, string>, RegExp][] = [
      [["add", SECRET, WRITE_FLAG], {}, /--project 를 적지 않았습니다/],
      [["add", SECRET, "--project", REAL], {}, new RegExp(WRITE_FLAG)],
      [["remove", SECRET, ...ok], { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8941" }, /FIRESTORE_EMULATOR_HOST/],
      [["add", SECRET, "--project", "another-project", WRITE_FLAG], {}, /허용된 프로젝트가 아닙니다/],
      [["add", SECRET, "--project", "demo-kahnco-board", WRITE_FLAG], {}, /에뮬레이터용 이름/],
      [["add", ...ok], {}, /이메일 하나를/],
      [["add", "not-an-email", ...ok], {}, /이메일 모양이 아닙니다/],
      [["promote", SECRET, ...ok], {}, /쓰는 법/],
    ];
    for (const [argv, env, message] of cases) {
      const err = await adminMain(argv, env).then(
        () => null,
        (e: Error) => e,
      );
      expect(err?.message, argv.join(" ")).toMatch(message);
      expect(err?.message.toLowerCase()).not.toContain("private.person");
      expect(err?.message).not.toContain("not-an-email");
    }
  });

  it("판 올리기: --dry-run 도 --project 는 있어야 하고, 올리려면 쓰기 옵션이 있어야 하며, 저장소 이름이 그 프로젝트의 것이어야 한다", async () => {
    const dir = "board/examples/motungi-order-app";
    await expect(publishMain([dir, "--dry-run"], {})).rejects.toThrow(/--project 를 적지 않았습니다/);
    await expect(publishMain([dir, "--project", REAL], {})).rejects.toThrow(new RegExp(WRITE_FLAG));
    await expect(publishMain([dir, "--dryrun", ...ok], {})).rejects.toThrow(/모르는 옵션/);
    await expect(publishMain([dir, ...ok, "--bucket", "other.appspot.com"], {})).rejects.toThrow(/기본 저장소 이름이 아닙니다/);
    await expect(publishMain([...ok, "--bucket", `${REAL}.appspot.com`], {})).rejects.toThrow(/쓰는 법/);
    await expect(publishMain([dir, ...ok], { STORAGE_EMULATOR_HOST: "http://127.0.0.1:9941" })).rejects.toThrow(/STORAGE_EMULATOR_HOST/);
  });

  it("배포 확인: --project 와 쓰기 옵션이 없으면 돌지 않는다", async () => {
    await expect(verifyMain([], {})).rejects.toThrow(/--project 를 적지 않았습니다/);
    await expect(verifyMain(["--project", REAL], {})).rejects.toThrow(new RegExp(WRITE_FLAG));
    await expect(verifyMain(["--project", "demo-kahnco-board", WRITE_FLAG], {})).rejects.toThrow(/에뮬레이터용 이름/);
    await expect(verifyMain(ok, { FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9942" })).rejects.toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);
    await expect(verifyMain([...ok, "--bucket", "other.appspot.com"], {})).rejects.toThrow(/기본 저장소 이름이 아닙니다/);
  });
});

describe("지운 프로젝트 정리(board:prod:purge)도 같은 잠금 장치를 거친다", () => {
  it("--dry-run 도 --project 는 있어야 하고, 지우려면 쓰기 옵션이 있어야 하며, 저장소 이름이 그 프로젝트의 것이어야 한다", async () => {
    await expect(purgeMain(["--dry-run"], {})).rejects.toThrow(/--project 를 적지 않았습니다/);
    await expect(purgeMain(["--project", REAL], {})).rejects.toThrow(new RegExp(WRITE_FLAG));
    await expect(purgeMain(["--dryrun", ...ok], {})).rejects.toThrow(/모르는 옵션/);
    await expect(purgeMain(["--all", ...ok], {})).rejects.toThrow(/모르는 옵션/);
    await expect(purgeMain(["--project", "demo-kahnco-board", WRITE_FLAG], {})).rejects.toThrow(/에뮬레이터용 이름/);
    await expect(purgeMain(["--project", "another-project", "--dry-run"], {})).rejects.toThrow(/허용된 프로젝트가 아닙니다/);
    await expect(purgeMain(ok, { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8941" })).rejects.toThrow(/FIRESTORE_EMULATOR_HOST/);
    await expect(purgeMain([...ok, "--bucket", "other.appspot.com"], {})).rejects.toThrow(/기본 저장소 이름이 아닙니다/);
  });

  it("프로젝트 번호의 모양이 아닌 인자(경로 · 빗금 · 빈칸)는 붙기 전에 멈춘다", async () => {
    for (const bad of ["boardProjects/abc", "../x", "a b", "a/b"]) {
      await expect(purgeMain([bad, ...ok, "--bucket", `${REAL}.appspot.com`], {}), bad).rejects.toThrow(/프로젝트 번호의 모양이 아닙니다/);
    }
  });

  it("결과 줄: 지운 것 · 건너뛴 것 · 남은 것 · 어긋난 것을 한국어로 적는다", () => {
    const target = { kind: "production" as const, projectId: REAL };
    const candidates: PurgeCandidate[] = [
      { id: "pjA", title: "지운 앱", clientId: "c1", deletedAt: "2026-12-08T01:00:00.000Z", docs: { items: 2, answers: 1 }, files: 3 },
      { id: "pjB", title: "산 앱", clientId: "c1", deletedAt: "", docs: {}, files: 0, skip: "지움 표시가 없는(살아 있는) 프로젝트입니다. 지우지 않습니다." },
    ];
    const done = purgeLines(target, { candidates, purged: ["pjA"], leftovers: 0 }, ["프로젝트 pjC: 고객사 문서(c9)가 없습니다."], false);
    expect(done[0]).toBe(`지운 프로젝트 정리 — 프로젝트 ${REAL}`);
    expect(done).toContain("지움     pjA 「지운 앱」 지운 시각 2026-12-08T01:00:00.000Z — 문서: answers 1 · items 2 · 파일 3개");
    expect(done).toContain("건너뜀  pjB — 지움 표시가 없는(살아 있는) 프로젝트입니다. 지우지 않습니다.");
    expect(done).toContain("지운 프로젝트 1개 · 건너뛴 것 1개 · 지운 뒤 남은 문서 · 파일 0개");
    expect(done).toContain("어긋난 것 점검: 1건 (알리기만 합니다. 고치지 않았습니다)");
    const dry = purgeLines(target, { candidates, purged: [], leftovers: 0 }, [], true);
    expect(dry[0]).toContain("(읽기만 했습니다)");
    expect(dry.join("\n")).toContain("지울 것  pjA");
    expect(dry.join("\n")).toContain("지울 프로젝트 1개 · 건너뛸 것 1개");
    expect(dry).toContain("어긋난 것 점검: 없음");
  });
});

describe("파일 올리기(실제용 저장소)", () => {
  it("내려받기 토큰을 붙이지 않는다: 메타데이터는 파일 종류 하나뿐이다. 같은 내용이면 다시 올리지 않는다", async () => {
    const saved: { path: string; options: Record<string, unknown> }[] = [];
    const stored = new Map<string, { md5Hash: string; contentType: string }>();
    const conn = {
      bucket: () => ({
        file: (path: string) => ({
          exists: async () => [stored.has(path)],
          getMetadata: async () => [stored.get(path)],
          save: async (bytes: Buffer, options: Record<string, unknown>) => {
            saved.push({ path, options });
            const { createHash } = await import("node:crypto");
            stored.set(path, { md5Hash: createHash("md5").update(bytes).digest("base64"), contentType: String(options.contentType) });
          },
        }),
      }),
      db: { collection: () => ({}), doc: () => ({}) },
    } as unknown as ProdConnection;
    const store = adminStore(conn);
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await store.upload("boardProjects/p/media/m.png", bytes, "image/png")).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].options).toEqual({ resumable: false, contentType: "image/png", metadata: { contentType: "image/png" } });
    expect(JSON.stringify(saved[0].options)).not.toMatch(/token/i);
    expect(await store.upload("boardProjects/p/media/m.png", bytes, "image/png")).toBe(false);
    expect(await store.upload("boardProjects/p/media/m.png", new Uint8Array([9]), "image/png")).toBe(true);
    expect(saved).toHaveLength(2);
  });
});
