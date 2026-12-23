import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { baseUrl, bucketOf, patchDocument, readTarget } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { signIn, trackRequests, waitForQuiet, watch } from "./helpers.ts";

// 고객이 「진행해 주실 절차」의 파일 받는 단계에 파일을 올리고, 같은 프로젝트의 사람과 관리자가 내려받는다.
// 씨앗(모퉁이빵집)의 절차에 파일 받는 단계 둘을 붙여 둔다: 끝난 「가게 사진」(shop-photos), 남은 「스토어 계정」(store-docs).

const target = readTarget();
const OWNER = { Authorization: "Bearer owner" };
const STORAGE_O = `${baseUrl(target.storage!)}/v0/b/${bucketOf(target)}/o`;

const GUIDE = [
  { title: "가게 사진", done: true, upload: "shop-photos", body: "가게 앞모습과 빵 사진을 보내 주십시오." },
  { title: "스토어 계정", upload: "store-docs", body: "사업자등록증을 아래에 올려 주십시오.", list: { title: "신청에 필요한 것", items: ["사업자등록증"] } },
  { title: "가게 태블릿", body: "5주차에 주문 확인 화면을 함께 켜 봅니다." },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
  await clearUploads();
  await patchDocument(target, `boardProjects/${PROJECT_A1}`, { guide: GUIDE, uploadKeys: ["shop-photos", "store-docs"] });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

const step = (page: Page, title: string) => page.locator("#guide > ol > li").filter({ has: page.locator("h4", { hasText: title }) });
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');

/** 앞 시험이 올린 파일을 지운다(씨앗은 그림 폴더만 다시 채운다). */
async function clearUploads() {
  for (const f of await uploadedFiles()) await fetch(`${STORAGE_O}/${encodeURIComponent(f.name)}`, { method: "DELETE", headers: OWNER });
}

async function uploadedFiles(): Promise<{ name: string; contentType: string; contentDisposition: string }[]> {
  const res = await fetch(`${STORAGE_O}?prefix=${encodeURIComponent(`boardProjects/${PROJECT_A1}/uploads/`)}`, { headers: OWNER });
  const names = (((await res.json()) as { items?: { name: string }[] }).items ?? []).map((i) => i.name);
  return Promise.all(names.map(async (n) => (await (await fetch(`${STORAGE_O}/${encodeURIComponent(n)}`, { headers: OWNER })).json()) as never));
}

test("고객이 파일을 올리면 목록에 뜨고, 같은 프로젝트의 다른 고객이 내려받는다(화면 안에서 열지 않는다)", async ({ page, browser }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const docs = step(page, "스토어 계정");
  await expect(docs.getByRole("button", { name: "파일 올리기" })).toBeVisible();
  await expect(docs.locator(".uph")).toContainText("50MB");
  await expect(docs.locator(".upl .files")).toHaveCount(0);

  // 두 개를 고른다: 받을 수 없는 형식 하나는 올리지 않고 알린다.
  await docs.locator('input[type="file"]').setInputFiles([
    { name: "사업자등록증.svg", mimeType: "image/svg+xml", buffer: svg },
    { name: "설치파일.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
  ]);
  await expect(docs.locator(".upe")).toHaveText("설치파일.exe 파일은 받을 수 없는 형식입니다. pdf, xlsx, xls, csv, docx, hwp, png, jpg, svg, ai, eps, zip 파일로 올려 주세요.");
  await expect(docs.locator(".ups")).toHaveText("올렸습니다. 보내 주셔서 감사합니다.");
  await expect(docs.locator(".upl h5")).toHaveText("보내 주신 파일 1개");
  await expect(docs.locator(".upl .files .fn")).toHaveText(/^사업자등록증\.svg/);
  await expect(docs.locator(".upl .files .fw")).toHaveText(/^한도현 · \d+월 \d+일$/);
  await expect(docs.getByRole("button", { name: "파일 더 올리기" })).toBeVisible();

  // 저장소에는 내려받기 전용으로 놓였다.
  const files = await uploadedFiles();
  expect(files).toHaveLength(1);
  expect(files[0].name).toMatch(new RegExp(`^boardProjects/${PROJECT_A1}/uploads/store-docs/\\d{13}-\\.svg$`));
  expect(files[0].contentType).toBe("application/octet-stream");
  expect(files[0].contentDisposition).toMatch(/^attachment; /);
  await net.settle();
  expect(net.errors).toEqual([]);

  // 같은 프로젝트의 다른 고객: 목록이 보이고 내려받으면 같은 내용이 저장된다.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await signIn(p2, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  const docs2 = step(p2, "스토어 계정");
  await expect(docs2.locator(".upl .files .fn")).toHaveText(/^사업자등록증\.svg/);
  const pages = other.pages().length;
  const [download] = await Promise.all([p2.waitForEvent("download"), docs2.getByRole("button", { name: "사업자등록증.svg 내려받기" }).click()]);
  expect(download.suggestedFilename()).toBe("사업자등록증.svg");
  expect(readFileSync((await download.path())!).equals(svg)).toBe(true);
  // 새 탭이 열리지 않았고 화면은 그대로다(svg 를 화면 안에서 열지 않는다).
  expect(other.pages().length).toBe(pages);
  await expect(p2).toHaveURL(new RegExp(`/p/${PROJECT_A1}$`));
  await other.close();
});

test("50MB 가 넘는 파일은 보내지 않고 알린다. 올리다 끊기면 다시 해 달라고 알린다", async ({ page }, info) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const docs = step(page, "스토어 계정");
  const input = docs.locator('input[type="file"]');
  // 50MB 를 넘는 내용은 버퍼로 넘길 수 없어 파일로 만든다(시험 출력 폴더, 시험이 끝나면 지워진다).
  const big = info.outputPath("사진 모음.zip");
  writeFileSync(big, Buffer.alloc(50 * 1024 * 1024 + 1));
  await input.setInputFiles(big);
  await expect(docs.locator(".upe")).toHaveText("사진 모음.zip 파일은 50MB 가 넘어 올릴 수 없습니다. 나누거나 줄여서 올려 주세요.");
  await expect(docs.locator(".ups")).toBeHidden();
  expect(await uploadedFiles()).toEqual([]);

  // 저장소가 올리기를 거절한다(다시 시도하지 않는 응답).
  await page.route(/\/v0\/b\/[^/]+\/o\?name=/, (route) => route.fulfill({ status: 403, contentType: "application/json", body: '{"error":{"code":403,"message":"denied"}}' }));
  await input.setInputFiles({ name: "견적서.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(docs.locator(".upe")).toHaveText("견적서.pdf 파일을 올리지 못했습니다. 잠시 뒤에 다시 해 주세요.", { timeout: 20_000 });
  await expect(docs.getByRole("button", { name: "파일 올리기" })).toBeEnabled();
  await expect(docs.locator(".upl .files")).toHaveCount(0);
});

test("올리는 동안에는 몇 % 인지 보이고 버튼이 잠긴다", async ({ page }) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const docs = step(page, "스토어 계정");
  // 올리기 요청을 잠깐 붙잡아 「올리는 중」을 본다.
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/v0\/b\/[^/]+\/o\?name=/, async (route) => {
    await held;
    await route.continue();
  });
  await docs.locator('input[type="file"]').setInputFiles({ name: "로고.ai", mimeType: "application/postscript", buffer: Buffer.from("%!PS-Adobe") });
  await expect(docs.locator(".ups")).toHaveText(/^로고\.ai 올리는 중입니다 \d+%$/);
  await expect(docs.getByRole("button", { name: "올리는 중입니다" })).toBeDisabled();
  release();
  await expect(docs.locator(".ups")).toHaveText("올렸습니다. 보내 주셔서 감사합니다.");
});

test("끝난 단계에는 올리기 버튼 없이 목록만, 관리자 미리보기에는 목록 · 내려받기와 누를 수 없는 올리기 버튼", async ({ page }) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  await step(page, "스토어 계정").locator('input[type="file"]').setInputFiles({ name: "통장 사본.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71]) });
  await expect(step(page, "스토어 계정").locator(".upl .files li")).toHaveCount(1);
  // 끝난 단계는 「끝난 단계 1개 보기」를 눌러야 보인다. 올린 것이 없으면 그 단계에는 아무것도 붙지 않는다.
  await page.locator("#guide > .asked").click();
  await expect(step(page, "가게 사진").locator(".upl")).toHaveCount(0);

  const admin = await page.context().browser()!.newContext();
  const ap = await admin.newPage();
  await signIn(ap, ADMIN, `/p/${PROJECT_A1}`);
  const docs = step(ap, "스토어 계정");
  await expect(docs.locator(".upl .files .fn")).toHaveText(/^통장 사본\.png/);
  await expect(docs.getByRole("button", { name: "통장 사본.png 내려받기" })).toBeVisible();
  // 고객이 올리는 자리는 같은 곳에 보이지만 누를 수 없다(파일 고르기 칸도 없다).
  await expect(docs.locator(".subp")).toHaveText("고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.");
  await expect(docs.getByRole("button", { name: "파일 더 올리기" })).toBeDisabled();
  await expect(ap.locator('#guide input[type="file"]')).toHaveCount(0);
  const [download] = await Promise.all([ap.waitForEvent("download"), docs.getByRole("button", { name: "통장 사본.png 내려받기" }).click()]);
  expect(download.suggestedFilename()).toBe("통장 사본.png");
  await admin.close();
});
