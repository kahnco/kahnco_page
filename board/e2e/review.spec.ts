import { expect, test } from "./test.ts";
import { deleteDocument, patchDocument, readTarget, setDocument, uploadFile } from "../scripts/emulator.ts";
import { mediaFilePath, OPTION_MEDIA_MAX, type Review } from "../model.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, expectNoSideScroll, openLog, openRow, paneOf, signIn, trackRequests, waitForQuiet } from "./helpers.ts";

// 질문 하나를 버전으로 나눠 보기: 2차(지금) · 1차 기록. 글과 그림은 모두 지어낸 것이다.

const target = readTarget();
const ITEM = `boardProjects/${PROJECT_A1}/items/ask-slot`;
const MARKED = [7, 8, 10, 11, 12];
const ids = (kind: string) => Array.from({ length: OPTION_MEDIA_MAX }, (_, i) => `m-${kind}-${i + 1}`);
const REVIEW: Review = {
  now: "2차",
  fixes: [
    { text: "주문 버튼을 화면 아래에 고정", pics: [7, 8] },
    { text: "다 팔린 빵은 흐리게 보이고 다음 굽는 시각을 함께 적기", pics: [10, 11, 12] },
  ],
  marked: MARKED,
  pics: ids("new"),
  past: [
    {
      name: "1차",
      said: [
        { from: "12월 1일 현황판", text: "1. 주문 버튼이 아래에 늘 보이면 좋겠습니다\n2. 다 팔린 빵은 흐리게 해 주세요" },
        { from: "12월 2일 카카오톡", text: "다음에 언제 굽는지도 함께 보이면 좋을 것 같습니다" },
      ],
      pics: ids("old"),
    },
  ],
};

// 앞 시험이 보낸 답이 남지 않게 시험마다 새로 심는다.
test.beforeEach(async ({ browser, context }) => {
  trackRequests(context);
  await seed();
  const maker = await browser.newPage();
  for (const kind of ["new", "old"]) {
    for (const [i, id] of ids(kind).entries()) {
      const [w, h] = i < 5 ? [210, 297] : i === 6 ? [330, 300] : [354, 200];
      await maker.setViewportSize({ width: w, height: h });
      await maker.setContent(`<body style="margin:0;height:${h}px;display:grid;place-items:center;font:600 28px sans-serif;background:hsl(${kind === "new" ? 210 : 35} 45% ${94 - (i % 5) * 3}%)">화면 ${i + 1}</body>`);
      const path = mediaFilePath(PROJECT_A1, `${id}.png`);
      await uploadFile(target, path, await maker.screenshot(), "image/png");
      await setDocument(target, `boardProjects/${PROJECT_A1}/media/${id}`, { path, type: "image", caption: i === 6 ? "장바구니" : "", w, h });
    }
  }
  await maker.close();
  await patchDocument(target, ITEM, {
    review: { ...REVIEW },
    options: [
      { label: "이대로 확정", desc: "", recommended: false },
      { label: "고칠 곳이 있음", desc: "몇 번째 그림인지와 고칠 내용을 적어 주세요", recommended: false },
    ],
  });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  for (const id of [...ids("new"), ...ids("old")]) await deleteDocument(target, `boardProjects/${PROJECT_A1}/media/${id}`);
  await seed();
});

for (const width of [1280, 390]) {
  test(`폭 ${width}px: 두 버전을 오가도 적던 것이 남고, 번호로 크게 열고, 답을 보낸다`, async ({ page, context }) => {
    const old = new Set<string>();
    page.on("request", (r) => {
      const name = /m-old-\d+/.exec(decodeURIComponent(r.url()))?.[0];
      if (name) old.add(name);
    });
    const shoot = async (name: string) => {
      if (!process.env.PICS_DIR) return;
      for (const p of await pics.all()) {
        await p.scrollIntoViewIfNeeded();
        await expect(p.locator("img")).toBeVisible();
      }
      await page.evaluate(() => {
        document.querySelectorAll("*").forEach((el) => (el.scrollLeft = 0));
        window.scrollTo(0, 0);
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await page.screenshot({ path: `${process.env.PICS_DIR}/${width === 1280 ? "pc" : "phone"}-${name}.png`, fullPage: true });
    };
    await page.setViewportSize({ width, height: 844 });
    await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
    await boardReady(page);
    const pane = paneOf(page);
    const pics = pane.locator(".shots:visible .pic");
    const now = pane.getByRole("button", { name: "2차 (지금)" });
    const before = pane.getByRole("button", { name: "1차 기록" });

    await expect(now).toHaveAttribute("aria-pressed", "true");
    await expect(pane.locator(".vh:visible")).toHaveText(["주신 의견을 이렇게 고쳤습니다", "고친 화면부터 보여 드립니다"]);
    // 질문의 설명(why)은 보이지 않는다.
    await expect(pane.locator(".desc")).toHaveCount(0);
    const order = [...MARKED, ...Array.from({ length: OPTION_MEDIA_MAX }, (_, i) => i + 1).filter((n) => !MARKED.includes(n))];
    await expect(pics.locator(".nb")).toHaveText(order.map(String));
    await expect(pics.locator(".nb.fixed")).toHaveCount(MARKED.length);
    await expectNoSideScroll(page);
    // 번호는 그림의 왼쪽 위 모서리에 붙어 있다(세로로 짧은 그림에서도).
    const [frame, badge] = await Promise.all([pics.nth(1).locator(".scr").boundingBox(), pics.nth(1).locator(".nb").boundingBox()]);
    expect(badge!.y - frame!.y).toBeLessThan(10);
    expect(badge!.y).toBeGreaterThan(frame!.y);
    await shoot("now");

    // 번호마다 따로 열리고, 화면에 놓인 차례대로 넘어간다. 닫으면 눌렀던 번호로 돌아온다. 자판으로.
    const link = pane.getByRole("button", { name: "8장 크게 보기", exact: true });
    await link.focus();
    await page.keyboard.press("Enter");
    const viewer = page.getByRole("dialog", { name: "화면 크게 보기" });
    await expect(viewer.locator(".big-n")).toHaveText("8번");
    await viewer.getByRole("button", { name: "다음" }).click();
    await expect(viewer.locator(".big-n")).toHaveText("10번");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(viewer.locator(".big-n")).toHaveText("7번 장바구니");
    await expect(viewer.locator(".nb")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(link).toBeFocused();
    // 마지막 번호까지 그대로 열리고, 다음은 맨 앞(고친 그림)이다.
    await pane.getByRole("button", { name: `${OPTION_MEDIA_MAX}번 화면 크게 보기`, exact: true }).click();
    await expect(viewer.locator(".big-n")).toHaveText(`${OPTION_MEDIA_MAX}번`);
    await expect(viewer.locator("img")).toBeVisible();
    if (process.env.PICS_DIR) await page.screenshot({ path: `${process.env.PICS_DIR}/${width === 1280 ? "pc" : "phone"}-big.png` });
    await viewer.getByRole("button", { name: "다음" }).click();
    await expect(viewer.locator(".big-n")).toHaveText("7번 장바구니");
    await page.keyboard.press("Escape");
    if (process.env.PICS_DIR) await page.screenshot({ path: `${process.env.PICS_DIR}/${width === 1280 ? "pc" : "phone"}-end.png` });

    // 기록을 보고 와도 고른 것과 적던 글이 남는다. 기록의 그림은 열기 전에는 받지 않는다.
    await pane.getByRole("radio", { name: /고칠 곳이 있음/ }).check();
    await pane.getByRole("textbox", { name: "의견" }).fill("7번 글자를 크게");
    await waitForQuiet(context);
    expect(old.size).toBe(0);
    await before.click();
    await expect(pane.locator(".vh:visible")).toHaveText(["보내 주신 의견", "그때 보신 화면"]);
    await expect(pane.locator(".fb").first().locator("p")).toHaveText(["12월 1일 현황판", ...REVIEW.past[0].said[0].text.split("\n")]);
    await expect(pane.getByRole("radio")).toHaveCount(0);
    await expect(pane.getByRole("textbox")).toHaveCount(0);
    await expect(pics.locator(".nb")).toHaveText(Array.from({ length: OPTION_MEDIA_MAX }, (_, i) => `${i + 1}`));
    await pics.first().scrollIntoViewIfNeeded();
    await expect(pics.first().locator("img")).toBeVisible();
    await waitForQuiet(context);
    expect(old.has(`m-old-${OPTION_MEDIA_MAX}`)).toBe(false);
    await expectNoSideScroll(page);
    await shoot("past");
    await now.click();
    await expect(pane.getByRole("radio", { name: /고칠 곳이 있음/ })).toBeChecked();
    await expect(pane.getByRole("textbox", { name: "의견" })).toHaveValue("7번 글자를 크게");

    // 다른 줄에 다녀오면 「지금」부터.
    const title = await page.locator('.row[aria-expanded="true"] > span').first().innerText();
    await before.click();
    await page.locator('.row[aria-expanded="false"]').first().click();
    await openRow(page, title);
    await expect(now).toHaveAttribute("aria-pressed", "true");

    await pane.getByRole("button", { name: "보내기" }).click();
    await expect(page.locator(".row.sent", { hasText: title })).toHaveCount(1);
    await openRow(page, title);
    await expect(pane.locator(".got")).toContainText("7번 글자를 크게");

    // 질문을 닫아도 받은 답은 「끝난 일」에 남는다.
    await patchDocument(target, ITEM, { closed: true });
    await page.reload();
    await boardReady(page);
    await expect(page.locator(".row", { hasText: title })).toHaveCount(0);
    await expect((await openLog(page)).getByText("7번 글자를 크게").first()).toBeVisible();
    await patchDocument(target, ITEM, { closed: false });
  });
}

test("관리자 미리보기: 두 버전을 보고, 답하는 칸은 눌리지 않는다. 어두운 화면에서도 글자가 읽힌다", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN, `/p/${PROJECT_A1}`);
  await boardReady(page);
  await openRow(page, "받으러 오는 시간");
  const pane = paneOf(page);
  await expect(pane.getByRole("radio").first()).toBeDisabled();
  await expect(pane.getByRole("textbox")).toBeDisabled();
  if (process.env.PICS_DIR) await page.screenshot({ path: `${process.env.PICS_DIR}/tmp-dark-now.png` });
  await pane.getByRole("button", { name: "1차 기록" }).click();
  await expect(pane.locator(".fb")).toHaveCount(2);
  await pane.getByRole("button", { name: "7번 장바구니 화면 크게 보기" }).click();
  await expect(page.locator(".big-n")).toHaveText("7번 장바구니");
  await page.keyboard.press("Escape");
  if (process.env.PICS_DIR) await page.screenshot({ path: `${process.env.PICS_DIR}/tmp-dark-past.png` });
});
