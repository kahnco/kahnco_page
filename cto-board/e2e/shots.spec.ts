// 화면 그림 남기기. 평소에는 건너뛴다. 자료 · 그림은 리포 밖의 폴더에서 읽는다(공개 리포에 판의 그림을 두지 않는다).
//   CTO_SHOTS_DATA=<폴더> CTO_SHOTS_DIR=<폴더> yarn test:cto:e2e
//   <폴더>/data.json = { files: { "<cto/ 아래 자리>": "<파일>" }, states: { "<이름>": { items, running } } }
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { clearAll, setDocument, uploadFile, type Plain } from "../../board/scripts/emulator.ts";
import { signIn, target } from "./helpers.ts";
import { MANY, READER, seedSample, without } from "./sample.ts";

const { CTO_SHOTS_DATA: from, CTO_SHOTS_DIR: dir } = process.env;
type State = { items: typeof MANY; running: Plain };

test("상태마다 PC · 폰 첫 화면", async ({ browser }) => {
  test.skip(!from || !dir, "CTO_SHOTS_DATA · CTO_SHOTS_DIR 가 없으면 그림을 남기지 않는다");
  test.setTimeout(60_000);
  const data = JSON.parse(readFileSync(resolve(from!, "data.json"), "utf8")) as { files: Record<string, string>; states: Record<string, State> };
  for (const [name, state] of Object.entries(data.states)) {
    await clearAll(target);
    await seedSample({ ...without(MANY, (_, d) => d.status !== "done"), ...state.items });
    for (const [to, file] of Object.entries(data.files)) await uploadFile(target, `cto/${to}`, readFileSync(resolve(from!, file)), file.endsWith("mp4") ? "video/mp4" : "image/jpeg");
    await setDocument(target, "cto_meta/status", { lastCheck: new Date().toISOString(), running: state.running });
    for (const [kind, width, height] of [["pc", 1440, 900], ["phone", 400, 860]] as const) {
      const context = await browser.newContext({ viewport: { width, height }, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: process.env.CTO_SHOTS_DARK ? "dark" : "light" });
      const page = await context.newPage(), errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto("/");
      await signIn(page, READER);
      await expect(page.locator("#board h1")).toBeVisible();
      await expect.poll(() => page.locator("img").evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${dir}/${kind}-${name}.png` });
      // CTO_SHOTS_EACH=<폴더>: 목록의 것을 하나씩 열어 그 폴더에 남긴다(눈으로 보는 용도).
      if (process.env.CTO_SHOTS_EACH && name === "many") for (let i = 0; i < Object.keys(state.items).length; i++) {
        const row = page.locator("#list .item").nth(i);
        if (!(await row.count())) break;
        if (await row.isVisible()) await row.click();
        await page.waitForTimeout(500);
        await page.locator("#now").screenshot({ path: `${process.env.CTO_SHOTS_EACH}/${kind}-${i}.png` });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${kind}-${name}`).toBeLessThanOrEqual(0);
      expect(errors, `${kind}-${name}`).toEqual([]);
      await context.close();
    }
  }
});
