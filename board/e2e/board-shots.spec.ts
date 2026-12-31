import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "./test.ts";
import { deleteDocument, listDocuments, readTarget, setDocument } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { emulatorStore, publishBoard, readProjectDir } from "../scripts/publish.ts";
import { seed } from "../scripts/seed.ts";
import { expectNoSideScroll, signIn, tabOf, waitForQuiet, watch } from "./helpers.ts";
import { takeShot } from "./shot-helpers.ts";

// 진짜 판 파일의 복사본을 에뮬레이터에 올려, 고객 계정으로 모든 줄을 끝까지 보내 보며 그림을 남긴다. 평소에는 건너뛴다.
//   BOARD_SHOTS_BOARD_DIR=/어딘가/board BOARD_SHOTS_DIR=/어딘가 yarn test:board:e2e board-shots
// 판 파일의 projectId 만 씨앗의 것으로 바꾼다(운영에는 닿지 않는다). 줄 이름은 아치케어 판의 것이다.
const boardDir = process.env.BOARD_SHOTS_BOARD_DIR;
const dir = process.env.BOARD_SHOTS_DIR;
const target = readTarget();
const PATH = `/p/${PROJECT_A1}`;
const PC = { width: 1440, height: 900 };
const PHONE = { width: 400, height: 860 };

test.skip(!boardDir || !dir, "BOARD_SHOTS_BOARD_DIR · BOARD_SHOTS_DIR 가 없으면 그림을 남기지 않는다");

test.beforeAll(async () => {
  if (!boardDir) return;
  await seed();
  // 씨앗의 답은 지운다(답이 달린 질문은 판에서 지울 수 없다).
  const answers = `boardProjects/${PROJECT_A1}/answers`;
  for (const d of await listDocuments(target, answers)) await deleteDocument(target, `${answers}/${d.id}`);
  const { board, files } = readProjectDir(boardDir);
  await publishBoard(emulatorStore(target), { ...board, projectId: PROJECT_A1 }, files);
  // 이미 받은 답 셋(운영과 같은 모습). 묶음에 없는 질문이라 목록에 나오지 않고 끝난 일에 보여야 한다.
  for (const [itemId, choice] of [
    ["ask-membership", "아직 모르겠음"],
    ["ask-growth-data", "있음"],
    ["ask-print", "A4 프린터"],
  ]) {
    await setDocument(target, `${answers}/old-${itemId}`, { itemId, choice, memo: "", byUid: PEOPLE.seojin.uid, byEmail: PEOPLE.seojin.email, byName: PEOPLE.seojin.name, at: new Date("2026-12-21T14:00:00+09:00") });
  }
});
test.afterAll(async () => {
  if (boardDir) await seed();
});

async function open(browser: Browser, who: { email: string; password: string }, viewport = PC, colorScheme: "light" | "dark" = "light") {
  const ctx = await browser.newContext({ viewport, colorScheme, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage();
  await signIn(page, who, PATH);
  await expect(page.locator(".row")).toHaveCount(7);
  return page;
}
const row = (page: Page, title: string) => page.locator(".row", { hasText: title });
const pane = (page: Page) => page.locator(".pane:visible");
const picsReady = async (page: Page) => {
  for (const p of await pane(page).locator(".pic").all()) {
    await p.scrollIntoViewIfNeeded();
    await expect(p.locator('.scr[data-state="ready"] img')).toBeVisible();
  }
  await pane(page).locator(".shots").evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
  await page.evaluate(() => scrollTo(0, 0));
};

test("보내기 전: 첫 화면 · 디자인 · 끝난 일 · 어두운 화면 · 관리자", async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(dir!, { recursive: true });
  for (const [name, viewport] of [["pc", PC], ["phone", PHONE]] as const) {
    for (const scheme of ["light", "dark"] as const) {
      const page = await open(browser, PEOPLE.dohyun, viewport, scheme);
      const tag = scheme === "dark" ? `${name}-dark` : name;
      await takeShot(page, dir!, `${tag}.png`);
      const count = await page.evaluate(() => {
        const seen = (el: Element) => (el as HTMLElement).checkVisibility();
        return {
          누르는것: Array.from(document.querySelectorAll("a, button, input, textarea, summary")).filter(seen).map((e) => e.textContent?.trim() || e.getAttribute("aria-label")),
          아이콘: document.querySelectorAll("svg, img").length,
          배지: Array.from(document.querySelectorAll(".today")).filter(seen).length,
          높이: document.documentElement.scrollHeight,
        };
      });
      console.log(tag, count.누르는것.length, JSON.stringify(count));
      await row(page, "앱 디자인 고르기").click();
      await picsReady(page);
      await takeShot(page, dir!, `${tag}-design.png`, true);
      await page.getByRole("button", { name: "끝난 일", exact: true }).click();
      await takeShot(page, dir!, `${tag}-log.png`);
      await page.context().close();
    }
  }
  const admin = await open(browser, ADMIN);
  await takeShot(admin, dir!, "pc-admin.png");
  await expect(pane(admin).getByRole("button", { name: "파일 올리기" })).toBeDisabled();
  await admin.context().close();
});

test("고객이 끝까지 보낸다", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await open(browser, PEOPLE.dohyun);
  const net = watch(page);
  const thanks = (title: string) => expect(pane(page).locator(".note").first()).toHaveText(`${title} 잘 받았습니다.`);
  const file = (name: string) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from("%!PS-Adobe") });

  await pane(page).locator('input[type="file"]').setInputFiles(file("다누앤 로고.ai"));
  await thanks("로고 파일");
  await expect(row(page, "로고 파일")).toHaveClass("row sent");
  await takeShot(page, dir!, "pc-sent.png");

  // 번호가 없는 상태를 조용히 알리고, 나중에 번호를 보낸다.
  const [popup] = await Promise.all([page.waitForEvent("popup"), pane(page).getByRole("link", { name: "번호가 없어요" }).click()]);
  await popup.close();
  await pane(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(row(page, "D-U-N-S 번호")).toContainText("기다리는 중");

  // 디자인: 처음에는 아무것도 고르지 않았다. 의견만으로도 보내고, 다시 열어 고른 안으로 보낸다.
  await expect(pane(page).locator("h2")).toHaveText("앱 디자인 고르기");
  await expect(pane(page).getByRole("checkbox")).not.toBeChecked();
  await expect(pane(page).getByRole("button", { name: "보내기" })).toBeDisabled();
  await pane(page).getByLabel("의견").fill("A안에 B안의 숫자를 섞고 싶습니다");
  await pane(page).getByRole("button", { name: "보내기" }).click();
  await thanks("앱 디자인 고르기");
  await tabOf(page, "보내신 것").click();
  await row(page, "앱 디자인 고르기").click();
  await expect(pane(page).locator(".got")).toContainText("다른 의견");
  await pane(page).getByRole("button", { name: "B안", exact: true }).click();
  await pane(page).getByRole("checkbox", { name: "B안 고르기" }).check();
  await pane(page).getByLabel("의견").fill("글자를 조금 더 크게 부탁드립니다");
  await picsReady(page);
  await takeShot(page, dir!, "pc-design-picked.png", true);
  await pane(page).getByRole("button", { name: "B안으로 정하기" }).click();
  await thanks("앱 디자인 고르기");

  await pane(page).getByRole("radio", { name: /매장에서 받는/ }).check();
  await takeShot(page, dir!, "pc-benefit.png");
  await pane(page).getByRole("button", { name: "보내기" }).click();
  await thanks("연회비 혜택 확인");
  await pane(page).locator('input[type="file"]').setInputFiles([file("백분위표.xlsx"), file("쿠폰 번호.csv")]);
  await thanks("자료 파일");
  await pane(page).getByLabel("회사 메일").fill("app@example.co.kr");
  await pane(page).getByRole("button", { name: "보내기" }).click();
  await thanks("회사 메일 · 결제 카드");

  // 남은 것은 번호. 받은 뒤에야 앱 스토어 계정의 칸이 차례로 나온다.
  await expect(pane(page).locator("h2")).toHaveText("D-U-N-S 번호");
  await expect(row(page, "앱 스토어 계정")).toContainText("D-U-N-S 다음");
  await pane(page).getByLabel("D-U-N-S 번호").fill("123456789");
  await pane(page).getByRole("button", { name: "보내기" }).click();
  await thanks("D-U-N-S 번호");
  await expect(pane(page).locator("h3")).toHaveText(["애플 개발자 계정 신청"]);
  await takeShot(page, dir!, "pc-store.png");
  await pane(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(pane(page).locator("h3")).toHaveText(["애플 개발자 계정 신청", "구글 개발자 계정 신청"]);
  await pane(page).getByRole("button", { name: "신청했습니다" }).nth(1).click();
  await expect(pane(page).locator("h3")).toHaveCount(3);
  await pane(page).getByRole("button", { name: "초대했습니다" }).click();
  await expect(pane(page)).toContainText("지금 보내 주실 것이 없습니다.");
  await takeShot(page, dir!, "pc-all-sent.png");

  // 새로 고쳐도 남아 있고, 끝난 일에 전부 보인다.
  await waitForQuiet(page.context());
  await page.reload();
  await expect(page.locator(".row.sent")).toHaveCount(7);
  await page.getByRole("button", { name: "끝난 일", exact: true }).click();
  const log = page.getByRole("dialog", { name: "끝난 일" });
  for (const text of ["다누앤 로고.ai", "123456789", "B 숫자 비교형", "다른 의견", "app@example.co.kr", "백분위표.xlsx", "계약서 서명", "아직 모르겠음"]) await expect(log).toContainText(text);
  await takeShot(page, dir!, "pc-log-sent.png");
  await net.settle();
  expect(net.errors).toEqual([]);
  await page.context().close();

  const phone = await open(browser, PEOPLE.seojin, PHONE);
  await tabOf(phone, "보내신 것").click();
  await row(phone, "D-U-N-S 번호").click();
  await expect(pane(phone).locator(".got")).toContainText("한도현 님이 보낸 것: 123456789");
  await expectNoSideScroll(phone);
  await takeShot(phone, dir!, "phone-sent.png", true);
  await phone.context().close();
});
