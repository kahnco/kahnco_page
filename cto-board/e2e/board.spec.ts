// 보고판 화면: 순서 · 접힘 · 답 보내기 · 그림. 자료는 sample.ts 의 지어낸 것이다.
import { expect, test, type Page } from "@playwright/test";
import { clearAll, getDocumentFields, setDocument, uploadFile } from "../../board/scripts/emulator.ts";
import { signIn, target } from "./helpers.ts";
import { ITEMS, READER, seedSample } from "./sample.ts";

test.beforeEach(async () => {
  await clearAll(target);
  await seedSample();
});
async function open(page: Page) {
  await page.goto("/");
  await signIn(page, READER);
  await expect(page.locator("#todo")).toBeVisible();
}
const q = (page: Page, id: string) => page.locator(`#todo [data-item="${id}"]`);
const row = (page: Page, name: string) => page.locator(".it", { has: page.getByRole("button", { name }) });
/** 화면에 실제로 그려진 그림 수. */
const drawn = (page: Page, where: string) => page.locator(`${where} .thumb img`).evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);
const sideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("전체가 첫 화면: 모든 프로젝트의 정해 주실 것 → 진행 중 → 끝난 일. 첫 질문만 펼쳐져 있다", async ({ page }) => {
  await open(page);
  await expect(page.locator("#projects button").first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#projects button")).toHaveText([/^전체3$/, /^(덕아웃|공통|밤지기)1$/, /^(덕아웃|공통|밤지기)1$/, /^(덕아웃|공통|밤지기)1$/, /./, /./, /./, /./]);
  await expect(page.locator(".card h2")).toHaveText(["사장님께서 정해 주실 것", "진행 중", "끝난 일"]);
  await expect(page.locator("#todo .cardh .pill")).toHaveText("3개 답 기다림");
  await expect(page.locator("#todo details.q h4")).toHaveText(["첫 판 안내", "답장 메일 문구", "밤 길이"]);
  await expect(page.locator("#todo details.q[open]")).toHaveCount(1);
  await expect(q(page, "dg-first")).toHaveAttribute("open", "");
  // 답한 것은 진행 중에, 최근 것이 위.
  await expect(page.locator("#doing .t")).toHaveText(["고객 현황판 배치", "타격음 교체", "모임 알림", "도끼 그림", "조용한 길 지도"]);
  await expect(row(page, "도끼 그림")).toContainText("고르신 것: 짙은 갈색");
  await expect(row(page, "조용한 길 지도")).toContainText("3일 넘게 그대로");
  await expect(page.locator("body")).not.toContainText("옛 보고판");
});

test("끝난 일은 5개만, 「N개 더 보기」로 나머지. 옛 보고도 함께 있다", async ({ page }) => {
  await open(page);
  await expect(page.locator("#done .it")).toHaveCount(5);
  await page.locator("#done").getByRole("button", { name: "5개 더 보기" }).click();
  await expect(page.locator("#done .it")).toHaveCount(10);
  await row(page, "아침 보고").getByRole("button").click();
  await expect(row(page, "아침 보고")).toContainText("비 오는 밤을 넣었습니다.");
  await page.locator("#done").getByRole("button", { name: "접기" }).click();
  await expect(page.locator("#done .it")).toHaveCount(5);
});

test("프로젝트를 고르면 그 프로젝트 것만. 정해 주실 것이 없으면 한 줄로 접힌다", async ({ page }) => {
  await open(page);
  await page.locator("#projects").getByRole("button", { name: "밤지기" }).click();
  await expect(page.locator("#todo details.q h4")).toHaveText(["밤 길이"]);
  await page.locator("#projects").getByRole("button", { name: "피어클럽" }).click();
  await expect(page.locator("#todo")).toHaveText("지금은 정해 주실 것이 없습니다");
  expect((await page.locator("#todo").boundingBox())!.height).toBeLessThan(90);
  await expect(page.locator("#doing .t")).toHaveText(["모임 알림"]);
});

test("답 보내기: 고르기 전에는 못 보낸다 → 보내면 네 칸 그대로 저장되고 그 자리에 남는다 → 다음 질문이 펼쳐진다", async ({ page }) => {
  await open(page);
  const first = q(page, "dg-first");
  await expect(first.getByRole("button", { name: "보내기" })).toBeDisabled();
  await first.getByRole("radio", { name: /연습 타석을 따로/ }).check();
  await first.getByLabel(/메모/).fill("봄에 다시 봅시다");
  // 보내기 전에 새로 고쳐도 고른 것과 글이 남는다.
  await page.reload();
  await expect(first.getByRole("radio", { name: /연습 타석을 따로/ })).toBeChecked();
  await expect(first.getByLabel(/메모/)).toHaveValue("봄에 다시 봅시다");
  await first.getByRole("button", { name: "보내기" }).click();
  await expect(first.locator(".sent")).toContainText("보냈습니다");
  await expect(first.locator(".sent")).toContainText("연습 타석을 따로");
  await expect(first).toHaveAttribute("open", "");
  await expect(q(page, "kc-mail")).toHaveAttribute("open", "");
  await expect(page.locator("#todo .cardh .pill")).toHaveText("2개 답 기다림");

  const saved = (await getDocumentFields(target, "cto_answers/dg-first")) as Record<string, Record<string, unknown>>;
  expect(Object.keys(saved).sort()).toEqual(["choice", "note", "savedAt", "seenByCto"]);
  expect(saved.choice.stringValue).toBe("B");
  expect(saved.note.stringValue).toBe("봄에 다시 봅시다");
  expect(saved.seenByCto.booleanValue).toBe(false);

  // 다시 열면 진행 중으로 옮겨져 있고, 거기서 다시 고를 수 있다.
  await page.reload();
  await expect(page.locator("#todo details.q h4")).toHaveText(["답장 메일 문구", "밤 길이"]);
  const moved = row(page, "첫 판 안내");
  await expect(moved).toContainText("답 보냄, CTO 확인 전");
  await moved.getByRole("button").click();
  await moved.getByRole("button", { name: "다시 고르기" }).click();
  await moved.getByRole("radio", { name: /그대로 두기/ }).check();
  await moved.getByRole("button", { name: "보내기" }).click();
  await expect(moved.locator(".sent")).toContainText("그대로 두기");
});

test("「다른 의견」은 글을 적어야 보낸다. choice 는 비고 글만 간다", async ({ page }) => {
  await open(page);
  const first = q(page, "dg-first");
  await first.getByRole("radio", { name: "다른 의견" }).check();
  await first.getByRole("button", { name: "보내기" }).click();
  await expect(first.getByRole("alert")).toHaveText("내용을 적어 주세요.");
  await first.getByLabel("직접 적어 주세요").fill("둘 다 해 봅시다");
  await first.getByRole("button", { name: "보내기" }).click();
  await expect(first.locator(".sent")).toContainText("둘 다 해 봅시다");
  const saved = (await getDocumentFields(target, "cto_answers/dg-first")) as Record<string, Record<string, unknown>>;
  expect([saved.choice.stringValue, saved.note.stringValue]).toEqual(["", "둘 다 해 봅시다"]);
});

test("보내지 못하면 알리고, 고른 것은 그대로다", async ({ page }) => {
  await open(page);
  await page.locator('[data-item="fw-night"] summary').click();
  const night = q(page, "fw-night");
  await night.getByRole("radio", { name: "8분" }).check();
  await night.getByLabel(/메모/).evaluate((el) => el.removeAttribute("maxlength"));
  await night.getByLabel(/메모/).fill("가".repeat(4001)); // 규칙은 4000자까지만 받는다
  await night.getByRole("button", { name: "보내기" }).click();
  await expect(night.getByRole("alert")).toContainText("보내지 못했습니다.");
  await expect(night.getByRole("radio", { name: "8분" })).toBeChecked();
  await expect(page.locator("#todo .cardh .pill")).toHaveText("3개 답 기다림");
});

test("그림: 공통 탭의 칸코테크 항목 그림이 뜬다(cto/ 로 적은 것 · 한글 이름 포함). 누르면 크게", async ({ page }) => {
  await open(page);
  await page.locator("#projects").getByRole("button", { name: "공통" }).click();
  await expect.poll(() => drawn(page, "#todo")).toBe(1); // cto/kc-sample/mail.png
  await row(page, "고객 현황판 배치").getByRole("button").click();
  await expect.poll(() => drawn(page, "#doing")).toBe(3);

  await page.locator("#doing .thumb").nth(2).click();
  const box = page.getByRole("dialog", { name: "크게 보기" });
  await expect(box).toContainText("3 / 3");
  await expect.poll(() => box.locator("img").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await box.getByRole("button", { name: "다음" }).click();
  // 세로로 긴 그림도 화면 안에 다 들어온다.
  await expect.poll(() => box.locator("img").evaluate((i) => (i as HTMLImageElement).naturalHeight)).toBeGreaterThan(600);
  const [img, frame] = [(await box.locator("img").boundingBox())!, (await box.locator(".big-body").boundingBox())!];
  expect(img.height).toBeLessThanOrEqual(frame.height + 1);
  await expect(box).toContainText("1 / 3");
  await box.getByRole("button", { name: "원래 크기" }).click();
  await expect(box.locator(".big-body.real")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
});

test("영상은 누르면 크게 나오고, 저장소에 없는 파일은 한 줄로 알린다", async ({ page }) => {
  await open(page);
  await q(page, "dg-first").getByRole("button", { name: /영상 크게 보기/ }).click();
  await expect.poll(() => page.locator("dialog video").evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "닫기" }).click();
  await row(page, "점수판 글자 키움").getByRole("button").click();
  await expect.poll(() => drawn(page, "#done")).toBe(1);
  await page.getByText("저장소에 없는 파일 1개").click();
  await expect(row(page, "점수판 글자 키움")).toContainText("dg-sample/lost.png");
});

test("자료 HTML 은 펼칠 때 받아 그린다: 같은 폴더 그림이 뜨고, 스크립트는 돌지 않고, 스타일은 밖으로 번지지 않는다", async ({ page }) => {
  const html = `<html><head><title>x</title><style>:root{--c:rgb(1,2,3)} h1{color:var(--c)} p{display:none!important}</style><script>window.__ran=1</script></head>
    <body><h1>비교표</h1><img src="after.png" onload="window.__ran=1"><script>window.__ran=1</script></body></html>`;
  await uploadFile(target, "cto/dg-sample/report.html", Buffer.from(html), "text/html; charset=utf-8");
  await setDocument(target, "cto_items/pc-push", { ...ITEMS["pc-push"], embeds: [{ path: "cto/dg-sample/report.html", label: "비교 자료 펼쳐 보기" }, { path: "dg-sample/none.html" }], links: [{ url: "dg-sample/after.png", label: "원본 그림" }] });
  await open(page);
  const push = row(page, "모임 알림");
  await push.getByRole("button").click();
  await push.getByText("비교 자료 보기").click();
  await expect(push.getByRole("heading", { name: "비교표" })).toHaveCSS("color", "rgb(1, 2, 3)");
  await expect.poll(() => push.locator(".embed img").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  await expect(page.locator(".hero .pjn")).toBeVisible(); // p{display:none} 이 번지지 않았다
  await push.locator(".more > summary").nth(1).click();
  await expect(push).toContainText("저장소에 없는 파일입니다 · dg-sample/none.html");
  await expect(push.getByRole("link", { name: "원본 그림" })).toHaveAttribute("href", /cto%2Fdg-sample%2Fafter\.png/);
});

test("긴 본문은 접혀 있고 「전문 보기」로 펼친다", async ({ page }) => {
  await open(page);
  const tail = "어림잡아 사흘입니다.";
  await expect(q(page, "dg-first")).not.toContainText(tail);
  await q(page, "dg-first").getByRole("button", { name: "전문 보기" }).click();
  await expect(q(page, "dg-first")).toContainText(tail);
});

test("펼친 채로도 가로 스크롤이 없다(320 · 400 · 768 · 1280)", async ({ page }) => {
  await setDocument(target, "cto_items/long", { ...ITEMS["pc-push"], short: "", title: "https://example.com/" + "very-long-address-".repeat(12), ts: new Date().toISOString() });
  await open(page);
  await page.locator("#doing .ln").nth(0).click();
  await page.locator("#doing .ln").nth(1).click();
  await expect.poll(() => drawn(page, "#doing")).toBe(3);
  for (const width of [320, 400, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await sideScroll(page), `${width}`).toBeLessThanOrEqual(0);
  }
});

test("캡처", async ({ browser }) => {
  const dir = process.env.CTO_SHOTS_DIR;
  test.skip(!dir, "CTO_SHOTS_DIR 가 없으면 그림을 남기지 않는다");
  for (const [w, h] of [[1280, 900], [400, 844]]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, locale: "ko-KR", timezoneId: "Asia/Seoul" })).newPage();
    await open(page);
    await expect.poll(() => drawn(page, "#todo")).toBe(2);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${dir}/1-first-${w}.png` });
    await page.screenshot({ path: `${dir}/2-full-${w}.png`, fullPage: true });
    await page.locator("#doing .ln").first().click();
    await expect.poll(() => drawn(page, "#doing")).toBe(3);
    await page.locator("#doing").screenshot({ path: `${dir}/3-open-${w}.png` });
    await page.locator("#doing .thumb").first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/4-viewer-${w}.png` });
    await page.keyboard.press("Escape");
    await page.locator("#projects").getByRole("button", { name: "피어클럽" }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${dir}/5-zero-${w}.png` });
    if (w === 1280) {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.locator("#projects").getByRole("button", { name: "전체" }).click();
      await q(page, "dg-first").getByRole("radio", { name: /한 줄 안내/ }).check();
      await expect.poll(() => drawn(page, "#todo")).toBe(2);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${dir}/6-dark-${w}.png`, fullPage: true });
    }
    await page.context().close();
  }
});
