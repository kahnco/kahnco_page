// 원본 보고판과 옮긴 보고판을 같은 자료로 띄워 나란히 찍는다(맥 크롬). 에뮬레이터 + yarn dev:cto 가 떠 있어야 한다.
//   node cto-board/e2e/screens.ts <plan.json> <출력 폴더>
// 원본: board-export-1222/index.html 을 가짜 주소(http://orig.test)에 올리고, window.claude.use("db") 자리에
//       data.json 을 돌려주는 가짜 저장소를 넣는다. 그림 · 영상은 plan.json 이 찾은 로컬 파일을 준다(못 찾은 것은 404).
// 새것: http://127.0.0.1:5951 에 에뮬레이터 전용 문(__ctoEmuSignIn)으로 지어낸 허락 계정으로 들어간다.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { chromium, type Page } from "@playwright/test";

const [planPath, outDir] = process.argv.slice(2);
if (!planPath || !outDir) throw new Error("쓰는 법: node cto-board/e2e/screens.ts <plan.json> <출력 폴더>");
const exportDir = resolve(homedir(), "IdeaProjects/cto/board-export-1222");
const data = JSON.parse(readFileSync(resolve(exportDir, "data.json"), "utf8"));
const plan = JSON.parse(readFileSync(planPath, "utf8"));
const local = new Map<string, string>(plan.found.map((x: { path: string; local: string }) => [x.path, x.local]));
const status = JSON.parse(process.env.CTO_STATUS ?? "null");
const READER = process.env.CTO_READER ?? "reader@cto.example";

const fakeDb = `(() => {
  const D = ${JSON.stringify({ items: data.items, entries: data.entries, answers: data.answers })};
  const META = ${JSON.stringify(status)};
  const snap = (o) => ({ docs: Object.entries(o).map(([id, v]) => ({ id, data: () => v })) });
  const db = {
    collection: (n) => ({ onSnapshot: (next) => setTimeout(() => next(snap(D[n] || {})), 0) }),
    doc: (p) => ({ onSnapshot: (next) => setTimeout(() => next({ exists: !!META, data: () => META }), 0), set: async () => {} }),
  };
  window.claude = { use: async () => db };
})();`;

const types: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", html: "text/html; charset=utf-8" };

async function settle(page: Page) {
  await page.waitForSelector("#plist .pitem", { timeout: 30000 });
  await page.waitForTimeout(2500);
  // 화면에 보이는 그림만, 길어야 10초 기다린다(아래쪽 lazy 그림은 끝내 안 받을 수 있다).
  await page.evaluate(async () => {
    const vis = [...document.images].filter((i) => i.getAttribute("src") && i.getBoundingClientRect().top < innerHeight);
    const all = Promise.all(vis.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    await Promise.race([all, new Promise((r) => setTimeout(r, 10000))]);
  });
  await page.waitForTimeout(500);
}

const browser = await chromium.launch({ channel: "chrome" });
const shots: Record<string, Buffer> = {};
for (const [name, vp] of [["wide", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
  // 원본
  const ctxA = await browser.newContext({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
  await ctxA.addInitScript(fakeDb);
  await ctxA.route("http://orig.test/**", async (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    if (p === "" || p === "index.html") return route.fulfill({ body: readFileSync(resolve(exportDir, "index.html")), contentType: "text/html; charset=utf-8" });
    const f = local.get(p);
    if (!f) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(f), contentType: types[p.split(".").pop()!.toLowerCase()] ?? "application/octet-stream" });
  });
  const a = await ctxA.newPage();
  await a.goto("http://orig.test/");
  console.log(name, "orig"); await settle(a);
  shots[`${name}-orig`] = await a.screenshot();
  await ctxA.close();
  // 새것
  const ctxB = await browser.newContext({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
  const b = await ctxB.newPage();
  await b.goto("http://127.0.0.1:5951/");
  await b.waitForFunction(() => "__ctoEmuSignIn" in window);
  await b.evaluate((e) => (window as unknown as { __ctoEmuSignIn: (x: string) => Promise<unknown> }).__ctoEmuSignIn(e), READER);
  console.log(name, "new"); await settle(b);
  shots[`${name}-new`] = await b.screenshot();
  await ctxB.close();
}
// 나란히 붙이기
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
for (const name of ["wide", "phone"]) {
  const img = (k: string) => `data:image/png;base64,${shots[k].toString("base64")}`;
  const w = name === "wide" ? 1440 : 390;
  await page.setViewportSize({ width: w * 2 + 60, height: 900 });
  await page.setContent(`<body style="margin:0;background:#888;font:16px sans-serif;display:flex;gap:20px;padding:20px">
    <figure style="margin:0;width:${w}px"><figcaption style="color:#fff;padding-bottom:6px">원본(claude.ai 아티팩트, 같은 자료)</figcaption><img style="width:${w}px;display:block" src="${img(name + "-orig")}"></figure>
    <figure style="margin:0;width:${w}px"><figcaption style="color:#fff;padding-bottom:6px">새 cto-board(에뮬레이터)</figcaption><img style="width:${w}px;display:block" src="${img(name + "-new")}"></figure></body>`);
  await page.waitForTimeout(300);
  writeFileSync(resolve(outDir, `side-by-side-${name}.png`), await page.screenshot({ fullPage: true }));
}
await browser.close();
console.log("ok");
