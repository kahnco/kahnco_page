// 옮긴 보고판의 동작 확인(에뮬레이터 + yarn dev:cto). 그림이 저장소에서 뜨는지 · 허락 안 된 계정 · 저장.
//   node cto-board/e2e/check.ts <출력 폴더>
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "/tmp";
const browser = await chromium.launch({ channel: "chrome" });
const signIn = (email: string) => (window as unknown as { __ctoEmuSignIn: (x: string) => Promise<unknown> }).__ctoEmuSignIn(email);
const result: Record<string, unknown> = {};

// 1) 허락 안 된 계정: 「볼 수 없는 계정입니다」, 판 자료 요청이 없어야 한다
{
  const ctx = await browser.newContext({ viewport: { width: 900, height: 600 } });
  const p = await ctx.newPage();
  const asked: string[] = [];
  p.on("request", (r) => { if (/cto_(items|entries|answers|meta)|\/o\/cto%2F/.test(decodeURIComponent(r.url()) + r.postData())) asked.push(r.url()); });
  await p.goto("http://127.0.0.1:5951/");
  await p.waitForSelector("#gate-in:not([hidden])");
  result.gateBeforeLogin = await p.textContent("#gate-msg");
  await p.waitForFunction(() => "__ctoEmuSignIn" in window);
  await p.evaluate(signIn, "someone@else.example");
  await p.waitForFunction(() => document.getElementById("gate-msg")?.textContent === "볼 수 없는 계정입니다.");
  await p.waitForTimeout(1500);
  result.deniedMsg = await p.textContent("#gate-msg");
  result.deniedBoardHidden = await p.evaluate(() => (document.querySelector(".board") as HTMLElement).hidden);
  result.deniedDataRequests = asked.length;
  await p.screenshot({ path: resolve(out, "denied.png") });
  await ctx.close();
}
// 2) 허락 계정: 밤지기 대표 그림이 저장소 주소로 뜬다 · 답 저장
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto("http://127.0.0.1:5951/");
  await p.waitForFunction(() => "__ctoEmuSignIn" in window);
  await p.evaluate(signIn, "reader@cto.example");
  await p.waitForSelector("#plist .pitem");
  // 프로젝트를 차례로 눌러, 저장소에서 받은 그림이 실제로 그려지는 곳과 고를 선택지가 있는 곳을 찾는다
  const ids = await p.$$eval("#plist .pitem", (bs) => bs.map((b) => b.id));
  let shot = false;
  result.imagesLoaded = 0;
  result.gone = 0;
  for (const id of ids) {
    await p.click("#" + id);
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => {
      const ok = [...document.querySelectorAll("#view img")].filter((i) => (i as HTMLImageElement).naturalWidth > 0) as HTMLImageElement[];
      return { ok: ok.length, host: ok[0] ? new URL(ok[0].src).host : "", gone: document.querySelectorAll("#view .gone").length, goneText: [...document.querySelectorAll("#view .gone")].map((g) => g.textContent) };
    });
    (result.imagesLoaded as number) += r.ok; (result.gone as number) += r.gone; result.goneList = [...((result.goneList as string[]) ?? []), ...r.goneText];
    if (r.ok && !shot) { shot = true; result.firstImageHost = r.host; result.firstImageProject = id; await p.screenshot({ path: resolve(out, "loaded.png") }); }
    await p.evaluate(() => document.querySelectorAll("details.row").forEach((d) => { if (d.querySelector(".opts")) (d as HTMLDetailsElement).open = true; }));
    const opt = p.locator(".opts input[type=radio]:not(:checked)").first();
    if (!result.saveMsg && (await opt.count())) {
      await opt.check();
      // 원본 그대로: 이미 답한 질문을 고치면 다음에 다시 그릴 때 저장 막대가 나온다. 같은 프로젝트를 다시 눌러 다시 그린다.
      if (!(await p.isVisible("#save"))) await p.click("#" + id);
      await p.click("#save");
      await p.waitForFunction(() => /저장했습니다|저장하지 못했습니다/.test(document.getElementById("msg")?.textContent ?? ""), null, { timeout: 15000 });
      result.saveMsg = await p.textContent("#msg");
      result.saveProject = id;
    }
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
