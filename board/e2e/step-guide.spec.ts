import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { deleteDocument, listDocuments, patchDocument, readTarget, stringOf } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, expectNoSideScroll, paneOf, rowOf, signIn, trackRequests, waitForQuiet, watch } from "./helpers.ts";
import { takeShot } from "./shot-helpers.ts";

// 화면 캡처로 따라 하는 안내(tasks[].link.steps). 그림은 예시 판(모퉁이빵집)의 지어낸 그림 자리 넷이다.
// BOARD_SHOTS_DIR 을 주면 그 폴더에 그림을 남긴다: yarn test:board:e2e step-guide

const target = readTarget();
const A1 = `boardProjects/${PROJECT_A1}`;
const PATH = `/p/${PROJECT_A1}`;
const SITE = "https://example.com/duns";
const dir = process.env.BOARD_SHOTS_DIR;
const GUIDE = [
  {
    title: "번호 절차",
    body: "국제 기업 번호입니다.",
    submit: [
      { kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" },
      { kind: "done", key: "duns-done", label: "신청했습니다" },
    ],
  },
];
const STEPS = [
  { text: "가게 이름을 적고 「찾기」를 누릅니다.", media: "m-guide-1" },
  { text: "가게 주소와 전화번호를 영문으로 적습니다.", media: "m-guide-2" },
  { text: "신청하는 분의 이름과 메일을 적습니다.", media: "m-guide-3" },
  { text: "메일 주소를 확인하고 「보내기」를 누릅니다.", media: "m-guide-4" },
];
const taskWith = (steps?: typeof STEPS) => [
  { title: "D-U-N-S 번호", due: "되도록 빨리", parts: ["duns"], link: { label: "번호가 없어요", url: SITE, done: "duns-done", ...(steps ? { steps } : {}) } },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await context.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "바깥" }));
  await seed();
  for (const d of await listDocuments(target, `${A1}/submissions`)) await deleteDocument(target, `${A1}/submissions/${d.id}`);
  await patchDocument(target, A1, { guide: GUIDE, tasks: taskWith(STEPS), submitKeys: ["duns", "duns-done"] });
});
test.afterEach(async ({ context }) => waitForQuiet(context, 5_000));
test.afterAll(async () => {
  await seed();
});

const start = async (page: Page, who: { email: string; password: string } = PEOPLE.dohyun) => {
  await signIn(page, who, PATH);
  await boardReady(page);
};
const sheet = (page: Page) => page.getByRole("dialog", { name: "번호가 없어요" });
const viewer = (page: Page) => page.getByRole("dialog", { name: "화면 크게 보기" });
const openGuide = async (page: Page) => {
  await paneOf(page).getByRole("button", { name: "번호가 없어요" }).click();
  await expect(sheet(page)).toBeVisible();
};
const picReady = (page: Page) => expect(sheet(page).locator('.scr[data-state="ready"] img')).toBeVisible();
const next = (page: Page) => sheet(page).getByRole("button", { name: "다음" });
const site = (page: Page) => sheet(page).getByRole("link", { name: "신청하러 가기" });

test("한 단계씩 넘기고, 어디서나 신청 사이트로 가고, 마지막에 「신청했습니다」를 알린다", async ({ page, context }) => {
  const net = watch(page);
  await start(page);
  await openGuide(page);
  expect(context.pages()).toHaveLength(1);
  for (const [i, s] of STEPS.entries()) {
    await picReady(page);
    await expect(sheet(page).locator(".cap-t [aria-live]")).toHaveText(`4단계 가운데 ${i + 1}단계. ${s.text}`);
    await expect(sheet(page).locator(".bar .on")).toHaveCount(i + 1);
    await expect(site(page)).toHaveCount(1);
    await expect(sheet(page).locator(".go")).toHaveCount(1);
    await expect(sheet(page).getByRole("button", { name: "이전" })).toHaveCount(i > 0 ? 1 : 0);
    await expect(sheet(page).getByRole("button", { name: "신청했습니다" })).toHaveCount(i === 3 ? 1 : 0);
    if (i < 3) await next(page).click();
  }
  const [out] = await Promise.all([context.waitForEvent("page"), site(page).click()]);
  await expect(out).toHaveURL(SITE);
  await out.close();
  // 닫았다가 다시 열면 보던 단계. 닫은 자리에는 지금처럼 「신청했습니다」가 조용히 나와 있다.
  await sheet(page).getByRole("button", { name: "닫기" }).click();
  await expect(paneOf(page).getByRole("button", { name: "신청했습니다" })).toBeVisible();
  await openGuide(page);
  await sheet(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(rowOf(page, "D-U-N-S 번호")).toContainText("기다리는 중");
  await expect(paneOf(page).locator(".note")).toHaveText("D-U-N-S 번호 잘 받았습니다.");
  await expect(paneOf(page).locator(".note")).toBeFocused();
  expect((await listDocuments(target, `${A1}/submissions`)).map((d) => stringOf(d.fields.stepKey))).toEqual(["duns-done"]);
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("키보드만으로: 단추가 바뀌어도 초점이 창 안에 남고, 크게 보기를 Esc 로 닫으면 안내로 돌아온다", async ({ page }) => {
  await start(page);
  await paneOf(page).getByRole("button", { name: "번호가 없어요" }).focus();
  await page.keyboard.press("Enter");
  await next(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expect(site(page)).toBeFocused();
  await sheet(page).getByRole("button", { name: "이전" }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expect(next(page)).toBeFocused();
  await picReady(page);
  const pic = sheet(page).getByRole("button", { name: "1단계 화면 크게 보기" });
  await pic.focus();
  await page.keyboard.press("Enter");
  await expect(viewer(page)).toBeVisible();
  await expect(viewer(page).locator(".big-n")).toHaveText(STEPS[0].text);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toBeHidden();
  await expect(sheet(page)).toBeVisible();
  await expect(pic).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(paneOf(page).getByRole("button", { name: "번호가 없어요" })).toBeFocused();
});

for (const [name, width, height] of [
  ["pc", 1440, 900],
  ["phone-390", 390, 844],
  ["phone-320", 320, 568],
] as const) {
  test(`${name}: 단추가 단계마다 제자리이고 창 안에 다 들어온다. 크게 보면 캡처의 글자가 읽히는 크기다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    const shot = async (n: string) => {
      if (!dir) return;
      mkdirSync(dir, { recursive: true });
      await takeShot(page, dir, `${name}-${n}.png`);
    };
    // 첫 화면에서 누를 수 있는 것의 수는 바로 나가는 링크일 때와 같다.
    const count = () => page.locator("a:visible, button:visible, input:visible, textarea:visible").count();
    const now = await count();
    await patchDocument(target, A1, { tasks: taskWith() });
    await page.reload();
    await expect(paneOf(page).getByRole("link", { name: "번호가 없어요" })).toHaveAttribute("href", SITE);
    expect(now).toBe(await count());
    await patchDocument(target, A1, { tasks: taskWith(STEPS) });
    await page.reload();
    await shot("0-첫화면");

    await openGuide(page);
    const [h, x] = [await sheet(page).locator("h2").boundingBox(), await sheet(page).getByRole("button", { name: "닫기" }).boundingBox()];
    const cap = await sheet(page).locator(".cap").boundingBox();
    expect(h).not.toBeNull();
    expect(cap!.y).toBeGreaterThanOrEqual(x!.y + x!.height - 8);
    const tops: number[] = [];
    for (let i = 0; i < 4; i++) {
      await picReady(page);
      tops.push(Math.round((await sheet(page).locator(".cap-a .go").boundingBox())!.y));
      await expectNoSideScroll(page);
      const box = await sheet(page).evaluate((el) => ({ over: el.scrollHeight - el.clientHeight, side: el.scrollWidth - el.clientWidth }));
      expect(box).toEqual({ over: 0, side: 0 });
      if (i !== 2) await shot(["1-첫단계", "2-중간", "", "3-마지막"][i]);
      if (i === 1) {
        // 글자가 있는 곳을 누르면 그곳이 가운데 온다.
        const pic = sheet(page).getByRole("button", { name: "2단계 화면 크게 보기" });
        const at = (await pic.boundingBox())!;
        await pic.click({ position: { x: at.width * 0.42, y: at.height * 0.4 } });
        const img = viewer(page).locator(".scr[data-state=ready] img");
        await expect(img).toBeVisible();
        // 1440px 로 찍은 화면의 16px 글자가 11px 넘게 보인다.
        expect((16 * (await img.boundingBox())!.width) / 1440).toBeGreaterThan(11);
        if (width < 800) {
          const pan = await viewer(page).locator(".pan").evaluate((el) => (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth);
          expect(Math.abs(pan - 0.42)).toBeLessThan(0.02);
        }
        const seen = await viewer(page).evaluate((el) => ({ over: el.scrollHeight - el.clientHeight, side: el.scrollWidth - el.clientWidth }));
        expect(seen).toEqual({ over: 0, side: 0 });
        await shot("4-크게보기");
        await viewer(page).getByRole("button", { name: "닫기" }).click();
      }
      if (i < 3) await next(page).click();
    }
    expect(new Set(tops).size).toBe(1);
    if (dir) {
      await page.emulateMedia({ colorScheme: "dark" });
      await shot("5-어두운화면");
    }
  });
}

test("관리자 미리보기: 안내는 볼 수 있고 「신청했습니다」는 누를 수 없다. 그림이 없는 단계는 글만 보인다", async ({ page }) => {
  await patchDocument(target, A1, { tasks: taskWith([STEPS[0], { text: "그림이 없는 단계입니다.", media: "gone" }]) });
  await start(page, ADMIN);
  await openGuide(page);
  await picReady(page);
  await next(page).click();
  await expect(sheet(page)).toContainText("그림이 없는 단계입니다.");
  await expect(sheet(page).locator(".pic")).toHaveCount(0);
  await expect(sheet(page).getByRole("button", { name: "신청했습니다" })).toBeDisabled();
});
