import { expect, test } from "./test.ts";
import { patchDocument, readTarget } from "../scripts/emulator.ts";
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
