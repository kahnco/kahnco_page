import { expect, test } from "./test.ts";
import { patchDocument, readTarget, setDocument, uploadFile } from "../scripts/emulator.ts";
import { mediaFilePath, OPTION_MEDIA_MAX } from "../model.ts";
import { PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, paneOf, signIn, trackRequests, waitForQuiet } from "./helpers.ts";

// 그림이 여러 장인 선택지: 「A 이름」은 「A안」으로 줄여 보이고, 그림을 누르면 크게 보며 앞뒤로 넘긴다.
// 씨앗(모퉁이빵집)의 「받으러 오는 시간」 질문에서 첫 선택지에 그림 세 장을 붙여 둔다.

const target = readTarget();
const OPTIONS = [
  { label: "A 이야기형", desc: "문구로 보여 줍니다.", recommended: false, mediaIds: ["m-opt-30min", "m-login", "m-orders"] },
  // 예전 판처럼 그림 한 장(mediaId)만 적힌 선택지.
  { label: "B 숫자형", desc: "숫자로 보여 줍니다.", recommended: false, mediaId: "m-opt-1hour" },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
  await patchDocument(target, `boardProjects/${PROJECT_A1}/items/ask-slot`, { options: OPTIONS });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

for (const width of [1280, 400]) {
  test(`폭 ${width}px: 그림 세 장을 보고, 크게 보기에서 단추 · 키보드로 넘긴다. 보는 것만으로는 골라지지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
    await boardReady(page);
    const pane = paneOf(page);
    await expect(pane.locator(".abc button")).toHaveText(["A안", "B안"]);
    await expect(pane.locator(".abd")).toHaveText("이야기형. 문구로 보여 줍니다.");
    await expect(pane.locator(".shots .pic")).toHaveCount(3);
    for (const p of await pane.locator(".shots .pic").all()) {
      await p.scrollIntoViewIfNeeded();
      await expect(p.locator("img")).toBeVisible();
      expect((await p.boundingBox())!.width).toBeGreaterThanOrEqual(150);
    }

    await pane.getByRole("button", { name: "A안 간편 로그인 화면 크게 보기" }).click();
    const viewer = page.getByRole("dialog", { name: "화면 크게 보기" });
    const name = viewer.locator(".big-n");
    await expect(name).toHaveText("A안 간편 로그인");
    await expect(viewer.locator("img")).toBeVisible();
    // 창 안의 그림을 눌러 초점이 빠져도 키로 넘긴다(창은 닫히지 않는다). 끝에서 넘기면 처음으로.
    await viewer.locator(".pic").click();
    await page.keyboard.press("ArrowRight");
    await expect(name).toHaveText("A안 주문 내역");
    await viewer.getByRole("button", { name: "다음" }).click();
    await expect(name).toHaveText("A안 30분 간격");
    await page.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("A안 주문 내역");
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

    await pane.getByRole("button", { name: "B안", exact: true }).click();
    await expect(pane.locator(".shots .pic")).toHaveCount(1);
    await expect(pane.getByRole("checkbox", { name: "B안 고르기" })).not.toBeChecked();
    // 한 장뿐이면 넘기는 단추가 없다.
    await pane.getByRole("button", { name: /크게 보기$/ }).click();
    await expect(viewer.getByRole("button")).toHaveText(["닫기"]);
    await page.keyboard.press("Escape");
    await pane.getByRole("checkbox").check();
    await pane.getByRole("button", { name: "B안으로 정하기" }).click();
    await expect(page.locator(".row.sent")).toHaveCount(1);
  });
}

for (const [width, count] of [[1280, 25], [390, 25], [1280, OPTION_MEDIA_MAX], [390, OPTION_MEDIA_MAX]]) {
  test(`폭 ${width}px: 그림 ${count}장은 가까이 온 것만 받고, 끝까지 밀어 보고 크게 보기로 끝까지 넘긴다`, async ({ page, context }) => {
    const ids = Array.from({ length: count }, (_, i) => `m-many-${i + 1}`);
    const maker = await context.newPage();
    await maker.setViewportSize({ width: 200, height: 420 });
    for (const [i, id] of ids.entries()) {
      await maker.setContent(`<body style="margin:0;height:420px;display:grid;place-items:center;font:700 72px sans-serif;background:hsl(${i * 12} 60% 88%)">${i + 1}</body>`);
      const path = mediaFilePath(PROJECT_A1, `${id}.png`);
      await uploadFile(target, path, await maker.screenshot(), "image/png");
      await setDocument(target, `boardProjects/${PROJECT_A1}/media/${id}`, { path, type: "image", caption: `${i + 1}번`, w: 200, h: 420 });
    }
    await maker.close();
    await patchDocument(target, `boardProjects/${PROJECT_A1}/items/ask-slot`, { options: [{ label: "A 전체 화면", desc: "화면 목록입니다.", recommended: false, mediaIds: ids }] });
    const got = new Set<string>();
    page.on("request", (r) => {
      const name = /m-many-\d+/.exec(decodeURIComponent(r.url()))?.[0];
      if (name) got.add(name);
    });

    await page.setViewportSize({ width, height: 844 });
    await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
    await boardReady(page);
    const pane = paneOf(page);
    const pics = pane.locator(".shots .pic");
    await expect(pics).toHaveCount(count);
    await pics.first().scrollIntoViewIfNeeded();
    await expect(pics.first().locator("img")).toBeVisible();
    await waitForQuiet(context);
    // 멀리 있는 그림은 아직 받지 않는다.
    expect(got.size).toBeLessThan(count);
    expect(got.has(`m-many-${count}`)).toBe(false);

    for (const p of await pics.all()) {
      await p.scrollIntoViewIfNeeded();
      await expect(p.locator("img")).toBeVisible();
    }
    expect(got.size).toBe(count);
    const boxes = await Promise.all((await pics.all()).map((p) => p.boundingBox()));
    const rows = new Set(boxes.map((b) => Math.round(b!.y))).size;
    expect(rows).toBe(width === 1280 ? Math.ceil(count / 5) : 1);

    await pics.first().scrollIntoViewIfNeeded();
    await pane.getByRole("button", { name: "A안 1번 화면 크게 보기", exact: true }).click();
    const viewer = page.getByRole("dialog", { name: "화면 크게 보기" });
    const name = viewer.locator(".big-n");
    for (let i = 2; i <= count; i++) {
      await viewer.getByRole("button", { name: "다음" }).click();
      await expect(name).toHaveText(`A안 ${i}번`);
    }
    await viewer.getByRole("button", { name: "다음" }).click();
    await expect(name).toHaveText("A안 1번");
    await viewer.getByRole("button", { name: "이전" }).click();
    await expect(name).toHaveText(`A안 ${count}번`);
    await page.keyboard.press("Escape");

    if (process.env.PICS_DIR) {
      await page.evaluate(() => {
        document.querySelectorAll("*").forEach((el) => (el.scrollLeft = 0));
        window.scrollTo(0, 0);
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await page.screenshot({ path: `${process.env.PICS_DIR}/${width === 1280 ? "pc" : "phone"}-${count}.png`, fullPage: true });
    }
  });
}
