import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkBundle, forbiddenMarkers, SMOKE_MARK } from "./check-bundle.ts";
import { SMOKE_ENV } from "./csp-smoke.ts";
import { emulatorArgs, nodeOptionsWithPreload, PRELOAD } from "./emulators.ts";
import { ALLOWED_PROJECTS } from "./prod/guard.ts";
import { BOARD_ORIGINS } from "./prod/verify.ts";
import { globToRegExp, headersFor, hostingConfig } from "./serve-dist.ts";

const root = resolve(import.meta.dirname, "../..");
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const REAL = ALLOWED_PROJECTS[0];

describe("배포 설정: 사이트 배포와 현황판 배포가 서로 닿지 않는다", () => {
  const rootConfig = json("firebase.json");
  const rootRc = json(".firebaserc");
  const boardConfig = json("board/firebase.json");
  const boardRc = json("board/.firebaserc");

  it("루트 firebase.json 에는 규칙이 없다. 루트에서 firebase deploy 를 쳐도 현황판 규칙은 올라가지 않는다", () => {
    expect(Object.keys(rootConfig)).toEqual(["hosting"]);
    for (const key of ["firestore", "storage", "functions", "database"]) expect(rootConfig[key], key).toBeUndefined();
  });

  it("루트의 호스팅 대상은 사이트(main)와 블로그(blog)뿐이고, 현황판 사이트를 가리키는 것이 없다", () => {
    expect(rootConfig.hosting.map((h: { target: string }) => h.target)).toEqual(["main", "blog"]);
    expect(JSON.stringify(rootConfig)).not.toContain("kahnco-board");
    expect(Object.keys(rootRc.targets[REAL].hosting)).toEqual(["main", "blog"]);
    expect(JSON.stringify(rootRc)).not.toContain("kahnco-board");
  });

  it("현황판 설정의 호스팅 대상은 board 하나뿐이고, 그 대상은 현황판 사이트(kahnco-board) 하나에만 이어져 있다", () => {
    expect(boardConfig.hosting).toHaveLength(1);
    expect(boardConfig.hosting[0].target).toBe("board");
    expect(boardConfig.hosting[0].site).toBeUndefined();
    expect(boardConfig.hosting[0].public).toBe("dist");
    expect(boardRc.targets).toEqual({ [REAL]: { hosting: { board: ["kahnco-board"] } } });
    // 사이트 · 블로그의 호스팅 사이트 이름이 현황판 설정 어디에도 없다.
    for (const site of Object.values(rootRc.targets[REAL].hosting).flat()) expect(JSON.stringify(boardRc)).not.toContain(`"${site}"]`);
  });

  it("board/.firebaserc 에는 기본 프로젝트가 없다. --project 를 적지 않으면 어느 프로젝트에도 닿지 않는다", () => {
    expect(boardRc.projects).toBeUndefined();
    expect(Object.keys(boardRc)).toEqual(["targets"]);
  });

  it("규칙 파일은 현황판 설정에만 있고, 올리기 직전에 묶음 확인이 돈다", () => {
    expect(boardConfig.firestore).toEqual({ rules: "firestore.rules" });
    expect(boardConfig.storage).toEqual({ rules: "storage.rules" });
    expect(boardConfig.hosting[0].predeploy).toEqual(['node "$PROJECT_DIR/scripts/check-bundle.ts" --deploy']);
  });

  it("점으로 시작하는 파일은 올리지 않고, 모든 주소가 index.html 로 간다", () => {
    expect(boardConfig.hosting[0].ignore).toEqual(["firebase.json", "**/.*", "**/node_modules/**"]);
    expect(boardConfig.hosting[0].cleanUrls).toBe(true);
    expect(boardConfig.hosting[0].rewrites).toEqual([{ source: "**", destination: "/index.html" }]);
  });
});

describe("응답 머리", () => {
  const config = hostingConfig();
  const page = headersFor(config, "/p/abc");
  const csp = page["Content-Security-Policy"];
  const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `))?.split(" ").slice(1) ?? [];

  it("모든 주소에 검색 제외 · CSP · 틀 금지 · 종류 추측 금지 · 보낸 곳 숨김이 붙는다", () => {
    expect(page["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(page["X-Frame-Options"]).toBe("DENY");
    expect(page["X-Content-Type-Options"]).toBe("nosniff");
    expect(page["Referrer-Policy"]).toBe("no-referrer");
    expect(page["Cache-Control"]).toBe("no-cache");
    expect(headersFor(config, "/")).toEqual(page);
  });

  it("CSP: 스크립트는 자기 것만, 연결은 Firebase 네 곳만, 그림 · 영상은 이 탭 안의 주소(blob:), 틀에 넣을 수 없음", () => {
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("connect-src")).toEqual([
      "'self'",
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
      "https://firestore.googleapis.com",
      "https://firebasestorage.googleapis.com",
    ]);
    expect(directive("img-src")).toEqual(["'self'", "blob:"]);
    expect(directive("media-src")).toEqual(["blob:"]);
    expect(directive("frame-ancestors")).toEqual(["'none'"]);
    expect(directive("object-src")).toEqual(["'none'"]);
    expect(directive("base-uri")).toEqual(["'self'"]);
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*|http:/);
  });

  it("이름에 해시가 든 묶음 파일만 오래 붙들고, 나머지는 매번 확인한다", () => {
    expect(headersFor(config, "/assets/index-abc.js")["Cache-Control"]).toBe("public, max-age=31536000, immutable");
    expect(headersFor(config, "/assets/index-abc.js")["X-Content-Type-Options"]).toBe("nosniff");
    expect(headersFor(config, "/favicon-32.png")["Cache-Control"]).toBe("no-cache");
  });

  it("주소 무늬: ** 는 빗금을 넘고, * 는 넘지 않는다", () => {
    expect(globToRegExp("**").test("/a/b/c")).toBe(true);
    expect(globToRegExp("/assets/**").test("/assets/a/b.js")).toBe(true);
    expect(globToRegExp("/assets/**").test("/x/assets/b.js")).toBe(false);
    expect(globToRegExp("/*.png").test("/a.png")).toBe(true);
    expect(globToRegExp("/*.png").test("/a/b.png")).toBe(false);
  });
});

describe("묶음 확인", () => {
  const dir = (js: string) => {
    const d = mkdtempSync(join(tmpdir(), "board-bundle-"));
    mkdirSync(join(d, "assets"));
    writeFileSync(join(d, "index.html"), '<div id="root"></div>');
    writeFileSync(join(d, "assets", "index-x.js"), js);
    return d;
  };

  it("깨끗한 묶음은 통과한다", () => {
    expect(checkBundle(dir(`initializeApp({projectId:"${REAL}"})`))).toEqual([]);
    expect(checkBundle(dir(`initializeApp({projectId:"${REAL}"})`), { deploy: true })).toEqual([]);
  });

  it.each(forbiddenMarkers())("「%s」가 들어 있으면 멈춘다", (marker) => {
    const problems = checkBundle(dir(`x="${marker}"`));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(marker);
  });

  it("에뮬레이터 포트 · 지어낸 이메일의 도메인 · 관리자 권한 코드가 목록에 들어 있다", () => {
    const markers = forbiddenMarkers();
    for (const m of ["127.0.0.1", ":9942", ":8941", ":9941", "demo-kahnco-board", "motungi.example.com", "studio.example", "firebase-admin", "connectAuthEmulator"]) {
      expect(markers, m).toContain(m);
    }
  });

  it("올리기 직전(--deploy): 시험용 설정값이나 다른 프로젝트의 설정으로 빌드한 묶음은 멈춘다", () => {
    expect(checkBundle(dir(`initializeApp({projectId:"${SMOKE_ENV.VITE_BOARD_FIREBASE_PROJECT_ID}"})`))).toEqual([]);
    const smoke = checkBundle(dir(`initializeApp({projectId:"${SMOKE_ENV.VITE_BOARD_FIREBASE_PROJECT_ID}"})`), { deploy: true });
    expect(smoke.join("\n")).toContain(SMOKE_MARK);
    expect(checkBundle(dir('initializeApp({projectId:"another-project"})'), { deploy: true }).join("\n")).toContain("실제 프로젝트");
  });

  it("빌드하지 않았으면 멈춘다", () => {
    expect(checkBundle(join(tmpdir(), "board-bundle-none"))[0]).toContain("먼저 yarn build:board");
    expect(checkBundle(mkdtempSync(join(tmpdir(), "board-bundle-")))[0]).toContain("index.html 이 없습니다");
  });
});

describe("저장소의 CORS 설정 파일(고객 현황판 · CTO 보고판이 한 저장소를 쓰므로 정본은 cto-board/storage.cors.json 하나)", () => {
  const rules: { origin: string[]; method: string[]; responseHeader: string[] }[] = json("cto-board/storage.cors.json");
  const CTO_ORIGINS = ["https://cto.kahnco.me", "https://kahnco-cto.web.app"];
  const rulesFor = (origin: string) => rules.filter((r) => r.origin.includes(origin));

  it("옛 사본(board/storage.cors.json)이 없다 — 어느 한쪽만 적용하는 실수가 구조로 막힌다", () => {
    expect(existsSync(resolve(root, "board/storage.cors.json"))).toBe(false);
  });

  it("네 출처가 모두 있다", () => {
    const all = rules.flatMap((r) => r.origin).sort();
    expect(all).toEqual([...BOARD_ORIGINS, ...CTO_ORIGINS].sort());
  });

  it("현황판 출처만 파일 올리기(POST · PUT)와 이어 올리기 머리를 받고, CTO 출처는 받기(GET · HEAD)만", () => {
    expect(BOARD_ORIGINS).toEqual(["https://board.kahnco.me", "https://kahnco-board.web.app"]);
    for (const o of BOARD_ORIGINS) {
      const methods = rulesFor(o).flatMap((r) => r.method);
      expect(methods.sort(), o).toEqual(["GET", "HEAD", "POST", "PUT"]);
      expect(rulesFor(o).flatMap((r) => r.responseHeader), o).toContain("X-Goog-Upload-Protocol");
    }
    for (const o of CTO_ORIGINS) expect(rulesFor(o).flatMap((r) => r.method).sort(), o).toEqual(["GET", "HEAD"]);
  });
});

describe("에뮬레이터 띄우기", () => {
  it("설정 파일과 demo- 프로젝트 이름을 고정한다", () => {
    const args = emulatorArgs("exec", "auth,firestore,storage", "vitest run");
    expect(args.slice(0, 1)).toEqual(["emulators:exec"]);
    expect(args[args.indexOf("--project") + 1]).toBe("demo-kahnco-board");
    expect(args[args.indexOf("--config") + 1]).toBe(resolve(root, "board/firebase.json"));
    expect(args[args.length - 1]).toBe("vitest run");
    expect(emulatorArgs("start", "auth")).not.toContain(undefined);
  });

  it("모양이 틀린 명령은 멈춘다", () => {
    expect(() => emulatorArgs("deploy", "hosting")).toThrow(/쓰는 법/);
    expect(() => emulatorArgs("exec", "auth")).toThrow(/쓰는 법/);
    expect(() => emulatorArgs("start", "auth --project x")).toThrow(/쓰는 법/);
    expect(() => emulatorArgs("start", "auth", "echo")).toThrow(/쓰는 법/);
  });

  it("끼움 코드를 NODE_OPTIONS 에 싣는다. 원래 값은 그대로 두고, 경로는 따옴표로 싼다", () => {
    expect(nodeOptionsWithPreload(undefined)).toBe(`--require ${JSON.stringify(PRELOAD)}`);
    expect(nodeOptionsWithPreload("--max-old-space-size=4096", "/a b/x.cjs")).toBe('--max-old-space-size=4096 --require "/a b/x.cjs"');
  });
});

describe("Storage 규칙 실행기의 출력을 줄 단위로 나누기", () => {
  const { splitLines, isRulesRuntime } = createRequire(import.meta.url)("./storage-rules-lines.cjs") as {
    splitLines: <T extends EventEmitter>(stream: T) => T;
    isRulesRuntime: (args: unknown) => boolean;
  };
  const listen = () => {
    const stream = splitLines(new EventEmitter());
    const got: string[] = [];
    stream.on("data", (buf: Buffer) => got.push(buf.toString("utf8")));
    return { stream, got };
  };

  it("답 두 개가 한 덩이로 붙어 와도 하나씩 넘긴다(에뮬레이터가 멈추던 경우)", () => {
    const { stream, got } = listen();
    stream.emit("data", Buffer.from('{"result":{"permit":true},"id":92,"status":"ok"}\n{"action":"fetch_firestore_document","server_request_id":93}\n'));
    expect(got).toEqual(['{"result":{"permit":true},"id":92,"status":"ok"}', '{"action":"fetch_firestore_document","server_request_id":93}']);
    for (const line of got) expect(() => JSON.parse(line)).not.toThrow();
  });

  it("한 줄이 두 덩이로 잘려 와도 이어 붙여 한 번에 넘긴다. 한글이 덩이 사이에서 잘려도 깨지지 않는다", () => {
    const { stream, got } = listen();
    const line = Buffer.from('{"id":1,"message":"한글"}\n');
    stream.emit("data", line.subarray(0, 20));
    expect(got).toEqual([]);
    stream.emit("data", line.subarray(20));
    expect(got).toEqual(['{"id":1,"message":"한글"}']);
  });

  it("한 줄씩 오면 그대로다. 빈 줄은 넘기지 않고, 다른 이벤트는 건드리지 않는다", () => {
    const { stream, got } = listen();
    let closed = 0;
    stream.on("close", () => (closed += 1));
    stream.emit("data", Buffer.from('{"id":1}\n'));
    stream.emit("data", Buffer.from("\n"));
    stream.emit("data", Buffer.from('{"id":2}\n'));
    stream.emit("close");
    expect(got).toEqual(['{"id":1}', '{"id":2}']);
    expect(closed).toBe(1);
  });

  it("규칙 실행기 프로세스만 고른다", () => {
    expect(isRulesRuntime(["-jar", "/x/.cache/firebase/emulators/cloud-storage-rules-runtime-v1.1.3.jar", "serve"])).toBe(true);
    expect(isRulesRuntime(["-jar", "/x/cloud-firestore-emulator-v1.19.8.jar"])).toBe(false);
    expect(isRulesRuntime(undefined)).toBe(false);
  });
});
