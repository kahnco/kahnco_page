import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { baseUrl, bucketOf, deleteFile, listDocuments, readTarget, stringOf } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { PDF_NAME, publishWithFiles, ZIP, ZIP_NAME } from "./attach.ts";
import { expectNoSideScroll, readStatus, signIn, tokenFor, trackRequests, boardReady, openLog, waitForQuiet, watch } from "./helpers.ts";

// 「끝난 일」 창의 상세 글과 첨부(PDF 는 새 탭에서 보기, 그 밖의 파일은 내려받기).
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

/** 현황판을 열고 「끝난 일」 창을 연다. */
async function openBoard(page: Page, who: { email: string; password: string }) {
  await signIn(page, who, `/p/${PROJECT_A1}`);
  await boardReady(page);
  return openLog(page);
}
const mediaEvents = async () => (await listDocuments(target, `${A1}/events`)).filter((d) => stringOf(d.fields.type) === "media").length;

test("끝난 일의 줄에 상세 글과 첨부 이름이 그대로 보인다. 누르기 전에는 첨부를 받지 않고 기록도 남지 않는다", async ({ page }) => {
  const net = watch(page);
  const log = await openBoard(page, PEOPLE.seojin);
  const line = log.locator(".log > li", { hasText: "화면 설계를 확정했습니다" });
  await expect(line).toContainText("11월 6일");
  await expect(line.locator(".log-b p")).toHaveText(["계약서와 화면 설계를 확정했습니다.", "바뀐 곳은 두 군데입니다."]);
  await expect(line.locator(".log-b li")).toHaveText(["결제는 두 번에 나눕니다", "납품일은 그대로입니다"]);
  await expect(line.getByRole("button")).toHaveText(["화면 보기", "파일 보기", "파일 내려받기"]);
  await net.settle();
  expect(net.requests.filter((r) => /f-contract|f-source/.test(r))).toEqual([]);
  expect(await mediaEvents()).toBe(0);
  expect(net.errors).toEqual([]);
});

test("PDF 는 새 탭에서 미리 보고, 파일은 정한 이름으로 내려받는다. 토큰 없는 주소만 쓰고, 고객이 받으면 열람 기록(media)이 남는다", async ({ page, context }) => {
  const net = watch(page);
  const log = await openBoard(page, PEOPLE.seojin);

  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: `${PDF_NAME} 파일 보기` }).click()]);
  await tab.waitForURL(/^blob:/);
  expect(await tab.evaluate(() => document.contentType)).toBe("application/pdf");
  await tab.close();
  await expect.poll(mediaEvents).toBe(1);

  const [download] = await Promise.all([page.waitForEvent("download"), log.getByRole("button", { name: `${ZIP_NAME} 파일 내려받기` }).click()]);
  expect(download.suggestedFilename()).toBe(ZIP_NAME);
  expect(readFileSync(await download.path()).equals(ZIP)).toBe(true);
  await expect.poll(mediaEvents).toBe(2);

  await net.settle();
  const got = net.requests.filter((r) => /f-contract|f-source/.test(r));
  expect(got).toHaveLength(2);
  expect(net.requests.join("\n")).not.toMatch(/token=/);
  expect(net.errors).toEqual([]);
});

test("관리자의 「고객 화면 보기」에서도 내려받을 수 있고, 열람 기록은 남지 않는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, ADMIN);
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${ZIP_NAME} 파일 내려받기` }).click()]);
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
  const log = await openBoard(page, PEOPLE.seojin);
  await log.getByRole("button", { name: /파일 보기$/ }).click();
  await expect(log.getByRole("alert")).toHaveText("불러오지 못했습니다. 잠시 뒤에 다시 해 주세요.");
  await expect.poll(() => context.pages().length).toBe(1);
  expect(await mediaEvents()).toBe(0);
});

test("끝난 일 창은 320 · 400 · 1280 폭에서 화면을 넘지 않는다", async ({ page }) => {
  const log = await openBoard(page, PEOPLE.seojin);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoSideScroll(page);
    const box = (await log.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }
});
