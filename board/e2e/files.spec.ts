import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { baseUrl, bucketOf, deleteFile, listDocuments, readTarget, stringOf } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { PDF, PDF_NAME, publishWithFiles, ZIP, ZIP_NAME } from "./attach.ts";
import { expectNoSideScroll, readStatus, signIn, tokenFor, trackRequests, unfoldBoard, waitForQuiet, watch } from "./helpers.ts";

// 「칸코테크 작업 현황」의 줄을 누르면 펼쳐지는 상세 글과 첨부(미리보기 · 내려받기).
// PDF 미리보기는 브라우저의 PDF 보기가 있어야 한다. 가벼운 머리 없는 브라우저에는 없어서 온전한 것을 쓴다(창은 뜨지 않는다).
test.use({ channel: "chromium" });

const target = readTarget();
const A1 = `boardProjects/${PROJECT_A1}`;

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
  await publishWithFiles();
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

async function openBoard(page: Page, who: { email: string; password: string }) {
  await signIn(page, who, `/p/${PROJECT_A1}`);
  await unfoldBoard(page);
}
const line = (page: Page, title: string) => page.locator("#progress").getByRole("button", { name: title });
const mediaEvents = async () => (await listDocuments(target, `${A1}/events`)).filter((d) => stringOf(d.fields.type) === "media").length;

test("줄을 누르면 그 자리에서 상세 글과 첨부가 펼쳐지고, 다시 누르면 접힌다. 아무것도 없는 줄은 눌러지지 않는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);

  const design = line(page, "화면 설계를 확정했습니다");
  await expect(design).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".dt")).toHaveCount(0);
  await design.focus();
  await page.keyboard.press("Enter");
  await expect(design).toHaveAttribute("aria-expanded", "true");
  const detail = page.locator(".dt");
  await expect(detail.locator(".tx p")).toHaveText("계약서와 화면 설계를 확정했습니다.\n바뀐 곳은 두 군데입니다.");
  await expect(detail.locator(".tx li")).toHaveText(["결제는 두 번에 나눕니다", "납품일은 그대로입니다"]);
  // PDF 는 미리보기와 내려받기, 그 밖의 파일은 내려받기만.
  const files = detail.locator(".files > li");
  await expect(files).toHaveCount(2);
  await expect(files.nth(0).locator(".fn")).toHaveText(`${PDF_NAME}1KB`);
  await expect(files.nth(0).getByRole("button")).toHaveText(["미리보기", "내려받기"]);
  await expect(files.nth(1).locator(".fn")).toHaveText(`${ZIP_NAME}3KB`);
  await expect(files.nth(1).getByRole("button")).toHaveText(["내려받기"]);

  // 「다음」 줄(남은 일의 첫째)도 펼쳐진다.
  await line(page, "결제 붙이기").click();
  await expect(page.locator(".nx .dt")).toHaveText("카드와 간편결제를 붙입니다.");

  // 상세도 첨부도 없는 줄은 버튼이 아니고 화살표도 없다.
  const plain = page.locator(".rows .ln", { hasText: "주문 알림" });
  expect(await plain.evaluate((el) => [el.tagName, getComputedStyle(el, "::after").content])).toEqual(["DIV", "none"]);

  await design.click();
  await expect(page.locator(".rows .dt")).toHaveCount(0);

  // 누르기 전에는 첨부를 받지 않는다. 펼친 것만으로는 기록도 남지 않는다.
  await net.settle();
  expect(net.requests.filter((r) => /f-contract|f-source/.test(r))).toEqual([]);
  expect(await mediaEvents()).toBe(0);
  expect(net.errors).toEqual([]);
});

test("화면 그림 · 영상이 달린 줄: 펼치면 작은 그림이 보이고 누르면 크게, 영상은 그 자리에서 재생된다", async ({ page }) => {
  await openBoard(page, PEOPLE.seojin);
  await line(page, "장바구니 수량 버튼을 키웠습니다").click();
  const detail = page.locator(".dt");
  await expect(detail.locator("img")).toHaveCount(2);
  await detail.getByRole("button", { name: /크게 보기/ }).first().click();
  await expect(page.getByRole("dialog").locator("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await line(page, "장바구니 수량 버튼을 키웠습니다").click();

  await line(page, "받으러 올 시간 고르기").click();
  await detail.getByRole("button", { name: /짧은 영상 재생/ }).click();
  await expect.poll(() => detail.locator("video").evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
});

test("PDF 는 새 탭에서 미리 보고, 파일은 정한 이름으로 내려받는다. 토큰 없는 주소만 쓰고, 고객이 받으면 열람 기록(media)이 남는다", async ({ page, context }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  await line(page, "화면 설계를 확정했습니다").click();

  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: `${PDF_NAME} 미리보기` }).click()]);
  await tab.waitForURL(/^blob:/);
  expect(await tab.evaluate(() => document.contentType)).toBe("application/pdf");
  await tab.close();
  await expect.poll(mediaEvents).toBe(1);

  for (const [name, bytes] of [[PDF_NAME, PDF], [ZIP_NAME, ZIP]] as const) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${name} 내려받기` }).click()]);
    expect(download.suggestedFilename()).toBe(name);
    expect(readFileSync(await download.path()).equals(bytes)).toBe(true);
  }
  await expect.poll(mediaEvents).toBe(3);

  await net.settle();
  const got = net.requests.filter((r) => /f-contract|f-source/.test(r));
  expect(got).toHaveLength(2); // 미리 본 PDF 는 다시 받지 않는다
  expect(net.requests.join("\n")).not.toMatch(/token=/);
  expect(net.errors).toEqual([]);
});

test("관리자의 「고객 화면 보기」에서도 내려받을 수 있고, 열람 기록은 남지 않는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, ADMIN);
  await line(page, "화면 설계를 확정했습니다").click();
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${ZIP_NAME} 내려받기` }).click()]);
  await net.settle();
  expect(await mediaEvents()).toBe(0);
});

test("다른 고객사는 첨부 파일도 첨부 정보도 403. 로그인하지 않아도 403", async () => {
  const fileStatus = async (name: string, token?: string) =>
    (
      await fetch(`${baseUrl(target.storage!)}/v0/b/${bucketOf(target)}/o/${encodeURIComponent(`${A1}/media/${name}`)}?alt=media`, {
        headers: token ? { Authorization: `Firebase ${token}` } : {},
      })
    ).status;
  const mine = await tokenFor(PEOPLE.seojin.email, PEOPLE.seojin.password);
  const other = await tokenFor(PEOPLE.maru.email, PEOPLE.maru.password);
  for (const name of ["f-contract.pdf", "f-source.zip"]) {
    expect(await fileStatus(name, mine), name).toBe(200);
    expect(await fileStatus(name, other), name).toBe(403);
    expect(await fileStatus(name), name).toBe(403);
  }
  expect(await readStatus(mine, `${A1}/media/f-contract`)).toBe(200);
  expect(await readStatus(other, `${A1}/media/f-contract`)).toBe(403);
});

test("받지 못한 첨부는 그 줄에서 알리고, 열었던 빈 탭은 닫는다. 기록은 남지 않는다", async ({ page, context }) => {
  await deleteFile(target, `${A1}/media/f-contract.pdf`);
  await openBoard(page, PEOPLE.seojin);
  await line(page, "화면 설계를 확정했습니다").click();
  const row = page.locator(".files > li").first();
  await row.getByRole("button", { name: /미리보기/ }).click();
  await expect(row.getByRole("status")).toHaveText("불러오지 못했습니다. 잠시 뒤에 다시 해 주세요.");
  await expect.poll(() => context.pages().length).toBe(1);
  expect(await mediaEvents()).toBe(0);
});

test("펼친 채로 320 · 400 · 1280 폭과 다크 모드에서 가로로 넘치지 않는다", async ({ page }) => {
  await openBoard(page, PEOPLE.seojin);
  await line(page, "화면 설계를 확정했습니다").click();
  await line(page, "결제 붙이기").click();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expectNoSideScroll(page);
      const card = (await page.locator("#progress").boundingBox())!;
      for (const d of await page.locator(".dt, .files > li").all()) {
        const box = (await d.boundingBox())!;
        expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(card.x + card.width);
      }
    }
  }
});
