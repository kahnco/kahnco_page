import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { deleteDocument, listDocuments, patchDocument, readTarget } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { emulatorStore, publishBoard, readProjectDir } from "../scripts/publish.ts";
import { seed } from "../scripts/seed.ts";
import { signIn, trackRequests, unfoldBoard, waitForQuiet } from "./helpers.ts";
import { takeShot } from "./shot-helpers.ts";

// 질문 선택지의 그림(12-24 「돋보기 써도 보일까 말까」): 선택지 아래에 크게 늘어놓고, 누르면 크게 보기에서 좌우로 넘긴다.
// 씨앗(모퉁이빵집)의 「받으러 오는 시간」 질문에서 「30분 간격」에 그림 세 장을 붙여 둔다.
//
// 아치케어 판 복사본으로 그림을 남기려면(평소에는 건너뛴다):
//   BOARD_GALLERY_BOARD_DIR=/어딘가/archcare/board BOARD_GALLERY_SHOTS_DIR=/어딘가 \
//     node board/scripts/emulators.ts exec auth,firestore,storage "playwright test --config board/playwright.config.ts board/e2e/option-gallery.spec.ts -g 캡처"

const target = readTarget();
const SLOT_OPTIONS = [
  {
    label: "30분 간격",
    desc: "손님이 고르기 쉽고, 한 시간대에 주문이 몰리는 것을 나눌 수 있습니다.",
    recommended: true,
    mediaIds: ["m-opt-30min", "m-login", "m-orders"],
  },
  { label: "1시간 간격", desc: "칸이 적어 화면이 단순합니다.", recommended: false, mediaId: "m-opt-1hour" },
];

test.describe("선택지 그림", () => {
  test.beforeEach(async ({ context }) => {
    trackRequests(context);
    await seed();
    await patchDocument(target, `boardProjects/${PROJECT_A1}/items/ask-slot`, { options: SLOT_OPTIONS });
  });
  test.afterEach(async ({ context }) => {
    await waitForQuiet(context, 5_000);
  });
  test.afterAll(async () => {
    await seed();
  });

  const question = (page: Page) => page.locator('[data-item="ask-slot"]');
  const option = (page: Page, label: string) => question(page).locator(`.optw[data-option="${label}"]`);

  async function open(page: Page, who: { email: string; password: string }) {
    await signIn(page, who, `/p/${PROJECT_A1}`);
    await unfoldBoard(page);
    await question(page).locator(".opts").scrollIntoViewIfNeeded();
  }

  /** 그림 줄의 그림들이 모두 받아졌는지, 각 그림의 폭. */
  async function picWidths(page: Page, label: string) {
    const row = option(page, label).locator(".opg-s");
    await row.scrollIntoViewIfNeeded();
    for (const pic of await row.locator(".pic").all()) {
      await pic.scrollIntoViewIfNeeded();
      await expect(pic.locator('.scr[data-state="ready"] img')).toBeVisible();
    }
    return row.locator(".pic").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  }

  test("넓은 화면: 설명과 그림 세 장이 크게(약 220px) 보이고, 그림을 눌러 크게 보고 넘겨도 선택은 그대로다", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, PEOPLE.seojin);
    const q = question(page);

    // 그림이 있는 선택지: 줄 아래에 설명과 그림 줄. 라디오는 설명을 읽어 준다.
    const a = option(page, "30분 간격");
    await expect(a.locator(".opd")).toHaveText(SLOT_OPTIONS[0].desc);
    await expect(a.locator(".opd")).toBeVisible();
    await expect(q.getByRole("radio", { name: /30분 간격/ })).toHaveAccessibleDescription(SLOT_OPTIONS[0].desc);
    await expect(a.locator("figcaption")).toHaveText(["30분 간격", "간편 로그인", "주문 내역"]);
    await expect(a.getByRole("list", { name: "30분 간격 화면 3장" })).toBeVisible();
    for (const w of await picWidths(page, "30분 간격")) expect(w).toBeGreaterThanOrEqual(215);
    // 예전 판처럼 그림 한 장(mediaId)만 적힌 선택지도 같은 모양으로 크게 보인다.
    await expect(option(page, "1시간 간격").locator(".pic")).toHaveCount(1);
    // 그림이 없는 선택지(다른 의견)는 지금 모양 그대로.
    await expect(q.locator(".opts > label.opt")).toHaveText(["다른 의견"]);
    await expect(q.locator(".op")).toHaveCount(0);

    // 그림을 누르면 크게 보기. 선택은 바뀌지 않는다.
    await a.getByRole("button", { name: "30분 간격 · 간편 로그인 화면 크게 보기" }).click();
    const dialog = page.getByRole("dialog", { name: "화면 크게 보기" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".lb-n")).toHaveText("30분 간격 · 간편 로그인2 / 3");
    await expect(dialog.locator('.scr[data-state="ready"] img')).toBeVisible();
    const big = (await dialog.locator(".pic").boundingBox())!;
    expect(big.width).toBeGreaterThan(300);
    // 키보드 → 와 단추로 넘기고, 끝에서 넘기면 처음으로. 창 안의 그림을 눌러 초점이 빠져도 키로 넘긴다(창은 닫히지 않는다).
    await dialog.locator(".pic").click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.locator(".lb-n")).toHaveText("30분 간격 · 주문 내역3 / 3");
    await dialog.getByRole("button", { name: "다음 화면" }).click();
    await expect(dialog.locator(".lb-n")).toHaveText("30분 간격 · 30분 간격1 / 3");
    await page.keyboard.press("ArrowLeft");
    await expect(dialog.locator(".lb-n")).toHaveText("30분 간격 · 주문 내역3 / 3");
    await dialog.getByRole("button", { name: "이전 화면" }).click();
    await expect(dialog.locator(".lb-n")).toHaveText("30분 간격 · 간편 로그인2 / 3");
    await expect(dialog.locator('.scr[data-state="ready"] img')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // 닫으면 눌렀던 그림으로 초점이 돌아온다.
    await expect(a.getByRole("button", { name: "30분 간격 · 간편 로그인 화면 크게 보기" })).toBeFocused();
    for (const r of await q.getByRole("radio").all()) await expect(r).not.toBeChecked();
    await expect(q.getByRole("textbox")).toHaveCount(0);

    // 고른 뒤 다른 선택지의 그림을 눌러도 고른 것은 그대로다.
    await q.getByRole("radio", { name: /30분 간격/ }).check();
    await expect(a).toHaveClass(/\bon\b/);
    await option(page, "1시간 간격").getByRole("button", { name: /1시간 간격 · 1시간 간격 화면 크게 보기/ }).click();
    // 한 장뿐이면 넘기는 단추가 없다.
    await expect(dialog.getByRole("button", { name: "다음 화면" })).toHaveCount(0);
    await expect(dialog.locator(".lb-n")).toHaveText("1시간 간격 · 1시간 간격");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await expect(q.getByRole("radio", { name: /30분 간격/ })).toBeChecked();
    await expect(q.getByRole("radio", { name: /1시간 간격/ })).not.toBeChecked();

    // 보내기는 그대로.
    await q.getByRole("button", { name: "보내기" }).click();
    await expect(q.locator(".sent-b")).toHaveText("30분 간격");
  });

  test("좁은 화면(400px): 그림이 약 160px 폭 이상으로 보이고, 줄을 옆으로 밀어 다음 그림을 본다. 손가락으로 밀어 넘긴다", async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 860 });
    await open(page, PEOPLE.dohyun);
    for (const w of await picWidths(page, "30분 간격")) expect(w).toBeGreaterThanOrEqual(155);
    // 페이지는 옆으로 밀리지 않는다(그림 줄만 민다).
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
    const row = option(page, "30분 간격").locator(".opg-s");
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

    await option(page, "30분 간격").getByRole("button", { name: "30분 간격 · 30분 간격 화면 크게 보기" }).click();
    const dialog = page.getByRole("dialog", { name: "화면 크게 보기" });
    await expect(dialog.locator(".lb-c")).toHaveText("1 / 3");
    // 손가락으로 왼쪽으로 밀면 다음 그림.
    await dialog.evaluate((el) => {
      const touch = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch(300)], changedTouches: [touch(300)] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [touch(120)] }));
    });
    await expect(dialog.locator(".lb-c")).toHaveText("2 / 3");
    const big = (await dialog.locator(".pic").boundingBox())!;
    expect(big.width).toBeGreaterThan(250);
    await page.keyboard.press("Escape");
    for (const r of await question(page).getByRole("radio").all()) await expect(r).not.toBeChecked();
  });

  test("관리자 화면(답은 못 보냄)에서도 그림 줄이 보이고 크게 볼 수 있다", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, ADMIN);
    const a = option(page, "30분 간격");
    await expect(page.locator('[data-item="ask-slot"] .ro-note')).toHaveText("관리자는 답을 보낼 수 없습니다");
    await expect(a.locator(".opd")).toBeVisible();
    for (const w of await picWidths(page, "30분 간격")) expect(w).toBeGreaterThanOrEqual(215);
    await a.getByRole("button", { name: "30분 간격 · 주문 내역 화면 크게 보기" }).click();
    await expect(page.getByRole("dialog").locator(".lb-c")).toHaveText("3 / 3");
  });
});

const boardDir = process.env.BOARD_GALLERY_BOARD_DIR;
const shotsDir = process.env.BOARD_GALLERY_SHOTS_DIR;

test.describe("선택지 그림 캡처", () => {
  test.skip(!boardDir || !shotsDir, "BOARD_GALLERY_BOARD_DIR · BOARD_GALLERY_SHOTS_DIR 가 없으면 그림을 남기지 않는다");
  test.beforeAll(async () => {
    if (!boardDir) return;
    await seed();
    // 씨앗의 답은 지운다(답이 달린 질문은 판에서 지울 수 없다). 아치케어 판에는 아직 답이 없다.
    const answers = `boardProjects/${PROJECT_A1}/answers`;
    for (const d of await listDocuments(target, answers)) await deleteDocument(target, `${answers}/${d.id}`);
    // 판 파일 그대로, 프로젝트 번호만 씨앗의 것으로 바꿔 에뮬레이터에 올린다(복사본).
    const { board, files } = readProjectDir(boardDir);
    await publishBoard(emulatorStore(target), { ...board, projectId: PROJECT_A1 }, files);
  });
  test.afterAll(async () => {
    if (boardDir) await seed();
  });

  test("선택지 그림 캡처", async ({ browser }) => {
    test.setTimeout(240_000);
    mkdirSync(shotsDir!, { recursive: true });
    for (const [who, name] of [
      [PEOPLE.seojin, "customer"],
      [ADMIN, "admin"],
    ] as const) {
      for (const width of [1280, 400]) {
        const ctx = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 860 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
        const page = await ctx.newPage();
        await signIn(page, who, `/p/${PROJECT_A1}`);
        await unfoldBoard(page);
        const q = page.locator('[data-item="ask-design-pick"]');
        await expect(q.locator(".optw")).toHaveCount(3);
        // 그림을 다 받은 뒤에 찍는다.
        for (const pic of await q.locator(".pic").all()) {
          await pic.scrollIntoViewIfNeeded();
          await expect(pic.locator('.scr[data-state="ready"] img')).toBeVisible();
        }
        // 받느라 옆으로 민 그림 줄을 처음 자리로 돌린다(사람이 처음 보는 모습).
        await q.locator(".opg-s").evaluateAll((rows) => rows.forEach((r) => r.scrollTo({ left: 0, behavior: "instant" })));
        await q.evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 8, behavior: "instant" }));
        await takeShot(page, shotsDir!, `${name}-${width}.png`);
        await takeShot(page, shotsDir!, `${name}-${width}-full.png`, true);
        if (name === "customer") {
          await q.locator('.optw[data-option="B 리포트 · 대시보드형"] .pic').nth(1).click();
          const dialog = page.getByRole("dialog");
          await expect(dialog.locator('.scr[data-state="ready"] img')).toBeVisible();
          await takeShot(page, shotsDir!, `${name}-${width}-zoom.png`);
          await page.keyboard.press("ArrowRight");
          await expect(dialog.locator(".lb-c")).toHaveText("3 / 5");
          await expect(dialog.locator('.scr[data-state="ready"] img')).toBeVisible();
          await takeShot(page, shotsDir!, `${name}-${width}-zoom-next.png`);
          await page.keyboard.press("Escape");
        }
        await ctx.close();
      }
    }
  });
});
