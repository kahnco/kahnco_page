import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { baseUrl, bucketOf, patchDocument, readTarget } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, openRow, paneOf, rowOf, signIn, trackRequests, waitForQuiet, watch } from "./helpers.ts";

// 고객이 절차의 파일 받는 단계에 파일을 올리고, 같은 프로젝트의 사람과 관리자가 내려받는다.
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

const open = async (page: Page, who: { email: string; password: string } = PEOPLE.dohyun) => {
  await signIn(page, who, `/p/${PROJECT_A1}`);
  await boardReady(page);
  await openRow(page, "스토어 계정");
};
const input = (page: Page) => paneOf(page).locator('input[type="file"]');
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

test("고객이 파일을 올리면 그 줄이 「보내신 것」으로 옮겨 가고, 같은 프로젝트의 다른 고객이 내려받는다(화면 안에서 열지 않는다)", async ({ page, browser }) => {
  const net = watch(page);
  await open(page);
  await expect(paneOf(page)).toContainText("신청에 필요한 것");
  await expect(paneOf(page).getByRole("button", { name: "파일 올리기" })).toBeVisible();
  await expect(paneOf(page).locator(".got")).toHaveCount(0);

  // 두 개를 고른다: 받을 수 없는 형식 하나는 올리지 않고 알린다. 알릴 것이 있으므로 그 줄에 머문다.
  await input(page).setInputFiles([
    { name: "사업자등록증.svg", mimeType: "image/svg+xml", buffer: svg },
    { name: "설치파일.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
  ]);
  await expect(paneOf(page).getByRole("alert")).toHaveText("설치파일.exe 파일은 받을 수 없는 형식입니다. pdf, xlsx, xls, csv, docx, hwp, png, jpg, svg, ai, eps, zip 파일로 올려 주세요.");
  await expect(paneOf(page).locator(".got")).toHaveText(/^\d+월 \d+일 보내신 것: 사업자등록증\.svg$/);
  await expect(paneOf(page).getByRole("button", { name: "파일 더 올리기" })).toBeVisible();
  await expect(rowOf(page, "스토어 계정")).toHaveClass("row");

  // 저장소에는 내려받기 전용으로 놓였다.
  const files = await uploadedFiles();
  expect(files).toHaveLength(1);
  expect(files[0].name).toMatch(new RegExp(`^boardProjects/${PROJECT_A1}/uploads/store-docs/\\d{13}-\\.svg$`));
  expect(files[0].contentType).toBe("application/octet-stream");
  expect(files[0].contentDisposition).toMatch(/^attachment; /);

  // 하나 더 올리면 다음 줄로 넘어간다.
  await input(page).setInputFiles({ name: "로고.ai", mimeType: "application/postscript", buffer: Buffer.from("%!PS-Adobe") });
  await expect(paneOf(page).locator(".note")).toHaveText("스토어 계정 잘 받았습니다.");
  await expect(rowOf(page, "스토어 계정")).toHaveClass("row sent");
  await net.settle();
  expect(net.errors).toEqual([]);

  // 같은 프로젝트의 다른 고객: 목록이 보이고 내려받으면 같은 내용이 저장된다.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await open(p2, PEOPLE.seojin);
  await expect(paneOf(p2).locator(".got")).toHaveText([/한도현 님이 보낸 것: 로고\.ai$/, /사업자등록증\.svg$/]);
  const [download] = await Promise.all([p2.waitForEvent("download"), paneOf(p2).getByRole("button", { name: "사업자등록증.svg" }).click()]);
  expect(download.suggestedFilename()).toBe("사업자등록증.svg");
  expect(readFileSync((await download.path())!).equals(svg)).toBe(true);
  // 새 탭이 열리지 않았고 화면은 그대로다(svg 를 화면 안에서 열지 않는다).
  expect(other.pages()).toHaveLength(1);
  await expect(p2).toHaveURL(new RegExp(`/p/${PROJECT_A1}$`));
  await other.close();
});

test("50MB 가 넘는 파일은 보내지 않고 알린다. 올리다 끊기면 다시 해 달라고 알린다", async ({ page }, info) => {
  await open(page);
  // 50MB 를 넘는 내용은 버퍼로 넘길 수 없어 파일로 만든다(시험 출력 폴더, 시험이 끝나면 지워진다).
  const big = info.outputPath("사진 모음.zip");
  writeFileSync(big, Buffer.alloc(50 * 1024 * 1024 + 1));
  await input(page).setInputFiles(big);
  await expect(paneOf(page).getByRole("alert")).toHaveText("사진 모음.zip 파일은 50MB 가 넘어 올릴 수 없습니다. 나누거나 줄여서 올려 주세요.");
  expect(await uploadedFiles()).toEqual([]);

  // 저장소가 올리기를 거절한다(다시 시도하지 않는 응답).
  await page.route(/\/v0\/b\/[^/]+\/o\?name=/, (route) => route.fulfill({ status: 403, contentType: "application/json", body: '{"error":{"code":403,"message":"denied"}}' }));
  await input(page).setInputFiles({ name: "견적서.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(paneOf(page).getByRole("alert")).toHaveText("견적서.pdf 파일을 올리지 못했습니다. 잠시 뒤에 다시 해 주세요.", { timeout: 20_000 });
  await expect(paneOf(page).getByRole("button", { name: "파일 올리기" })).toBeEnabled();
  await expect(rowOf(page, "스토어 계정")).toHaveClass("row");
});

test("올리는 동안에는 단추에 몇 % 인지 보이고 잠긴다. 다른 줄을 보고 와도 이어진다", async ({ page }) => {
  await open(page);
  // 올리기 요청을 잠깐 붙잡아 「올리는 중」을 본다.
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/v0\/b\/[^/]+\/o\?name=/, async (route) => {
    await held;
    await route.continue();
  });
  await input(page).setInputFiles({ name: "로고.ai", mimeType: "application/postscript", buffer: Buffer.from("%!PS-Adobe") });
  await expect(paneOf(page).getByRole("button", { name: /^올리는 중 \d+%$/ })).toBeDisabled();
  await rowOf(page, "가게 태블릿").click();
  await rowOf(page, "스토어 계정").click();
  await expect(paneOf(page).getByRole("button", { name: /^올리는 중/ })).toBeDisabled();
  release();
  await expect(rowOf(page, "스토어 계정")).toHaveClass("row sent");
});

test("관리자 미리보기: 받은 파일은 내려받고, 올리기 단추는 누를 수 없다", async ({ page, browser }) => {
  await open(page);
  await input(page).setInputFiles({ name: "통장 사본.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71]) });
  await expect(rowOf(page, "스토어 계정")).toHaveClass("row sent");

  const admin = await browser.newContext();
  const ap = await admin.newPage();
  await open(ap, ADMIN);
  await expect(paneOf(ap).getByRole("button", { name: "파일 더 올리기" })).toBeDisabled();
  await expect(input(ap)).toBeDisabled();
  const [download] = await Promise.all([ap.waitForEvent("download"), paneOf(ap).getByRole("button", { name: "통장 사본.png" }).click()]);
  expect(download.suggestedFilename()).toBe("통장 사본.png");
  await admin.close();
});
