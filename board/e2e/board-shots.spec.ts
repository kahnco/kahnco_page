import { existsSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "./test.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { signIn, slideReel, unfoldBoard } from "./helpers.ts";
import { makeSheet, takeShot } from "./shot-helpers.ts";

// 돌아가는 현황판을 그림으로 남긴다. 평소 시험에서는 건너뛴다.
//   BOARD_CONTENT_SHOTS_DIR=/어딘가 yarn test:board:e2e -g "현황판 그림"
// 시안과 나란히 놓은 그림까지 만들려면 시안 파일의 위치도 준다.
//   BOARD_MOCK_FILE=/어딘가/progress-e.html
const dir = process.env.BOARD_CONTENT_SHOTS_DIR;
const mock = process.env.BOARD_MOCK_FILE;

test.skip(!dir, "BOARD_CONTENT_SHOTS_DIR 가 없으면 그림을 남기지 않는다");

test.beforeAll(async () => {
  if (dir) await seed();
});
test.afterAll(async () => {
  if (dir) await seed();
});

/** 화면 아래까지 천천히 내려갔다 올라온다(보일 때 받는 그림을 전부 받게). */
async function visitAll(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      scrollTo(0, y);
      await new Promise((ok) => setTimeout(ok, 150));
    }
  });
  // 끝난 일 아래의 지난 화면까지 다 받은 뒤에 맨 위로 돌아간다.
  await expect(page.locator('.past .scr[data-state="ready"]')).toHaveCount(3);
  await slideReel(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForLoadState("networkidle");
}

async function open(page: Page, who: { email: string; password: string }) {
  await signIn(page, who, `/p/${PROJECT_A1}`);
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await expect(page.locator(".reel img").first()).toBeVisible();
}

test("현황판 그림", async ({ page, browser }) => {
  test.setTimeout(180_000);
  mkdirSync(dir!, { recursive: true });
  const shot = (p: Page, name: string, full = false) => takeShot(p, dir!, name, full);
  // 화면의 한 곳을 맨 위로 올려 찍는다.
  const shotAt = async (p: Page, selector: string, name: string) => {
    await p.locator(selector).evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: "instant" }));
    await shot(p, name);
  };

  // 휴대폰 폭
  await open(page, PEOPLE.seojin);
  await shot(page, "board-390.png");
  await visitAll(page);
  await shot(page, "board-390-full.png", true);

  await page.getByRole("button", { name: "장바구니 수량 버튼 고친 뒤 화면 크게 보기" }).click();
  await expect(page.getByRole("dialog").locator("img")).toBeVisible();
  await shot(page, "board-enlarge-390.png");
  await page.keyboard.press("Escape");

  await shotAt(page, "#ask", "board-question-390.png");

  const q = page.locator('[data-item="ask-slot"]');
  await q.getByRole("radio", { name: /30분 간격/ }).check();
  await q.getByRole("textbox").fill("주말에는 1시간 간격");
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.locator(".sent")).toBeVisible();
  await expect(page.locator('[data-item="ask-soldout"] .optw img')).toHaveCount(2);
  await shotAt(page, "#ask", "board-sent-390.png");
  await shotAt(page, "#when", "board-records-390.png");

  // 관리자의 「고객 화면 보기」 — 질문 칸
  const adminCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const ap = await adminCtx.newPage();
  await open(ap, ADMIN);
  await ap.locator("#ask").scrollIntoViewIfNeeded();
  await expect(ap.locator("#ask .optw img").first()).toBeVisible();
  await shotAt(ap, "#ask", "board-admin-view-390.png");
  await adminCtx.close();

  // 넓은 화면(답하기 전의 모습으로 되돌려 찍는다)
  await seed();
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const wp = await wide.newPage();
  await open(wp, PEOPLE.dohyun);
  await slideReel(wp);
  await expect(wp.locator(".reel img")).toHaveCount(6);
  await shot(wp, "board-1280.png");
  await visitAll(wp);
  await shot(wp, "board-1280-full.png", true);
  await wide.close();

  // 휴대폰 폭의 첫 화면을 답하기 전의 모습으로 다시(시안과 견줄 것)
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const fp = await fresh.newPage();
  await open(fp, PEOPLE.dohyun);
  await shot(fp, "board-390.png");
  await fresh.close();

  // 시안(왼쪽)과 돌아가는 화면(오른쪽)의 첫 화면
  if (mock && existsSync(mock)) {
    for (const [w, h] of [
      [390, 844],
      [1280, 800],
    ]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: "ko-KR" });
      const mp = await ctx.newPage();
      await mp.goto(`${pathToFileURL(mock).href}?embed=1`);
      await shot(mp, `mock-${w}.png`);
      await ctx.close();
      await makeSheet(
        browser,
        dir!,
        `mock-vs-app-${w}.png`,
        [
          ["시안 (progress-e.html)", `mock-${w}.png`],
          ["돌아가는 화면", `board-${w}.png`],
        ],
        w,
        h,
      );
    }
  }
});
