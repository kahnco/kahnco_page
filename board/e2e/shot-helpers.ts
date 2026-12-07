import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Browser, Page } from "@playwright/test";

/** 지금 화면을 그림으로 남긴다. fullPage 면 화면 아래로 이어지는 부분까지. */
export async function takeShot(page: Page, dir: string, name: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  // 초점 테두리나 깜박이는 커서가 그림에 남지 않게 한다.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.screenshot({ path: resolve(dir, name), fullPage });
}

/** 찍어 둔 그림 몇 장을 이름표와 함께 나란히 놓는다. */
export async function makeSheet(browser: Browser, dir: string, name: string, cells: [string, string][], w: number, h: number) {
  const ctx = await browser.newContext({
    viewport: { width: cells.length * (w + 20) + 20, height: h + 70 },
    locale: "ko-KR",
  });
  const page = await ctx.newPage();
  await page.setContent(
    `<body style="margin:0;background:#e8e8ed;font:600 14px/1 -apple-system,'Apple SD Gothic Neo',sans-serif;color:#1d1d1f">
     <div style="display:flex;gap:20px;padding:22px 20px 20px">${cells
       .map(
         ([label, file]) =>
           `<figure style="margin:0"><figcaption style="margin-bottom:14px">${label}</figcaption><img width="${w}" height="${h}" style="display:block" src="data:image/png;base64,${readFileSync(resolve(dir, file)).toString("base64")}"></figure>`,
       )
       .join("")}</div></body>`,
  );
  await page.screenshot({ path: resolve(dir, name) });
  await ctx.close();
}
