import { expect, test } from "@playwright/test";
import { PEOPLE, PROJECT_A1, STRANGER } from "../scripts/fixtures.ts";
import { expectNoSideScroll, signIn, watch } from "./helpers.ts";

const WIDTHS = [320, 390, 768, 1280];

test("로그인 화면: 칸마다 이름표가 있고, 탭 순서가 위에서 아래이며, 엔터로 보낸다", async ({ page }) => {
  const net = watch(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("현황판에 로그인합니다");

  // 이름표로 칸을 찾을 수 있다.
  await expect(page.getByLabel("이메일")).toHaveAttribute("type", "email");
  await expect(page.getByLabel("비밀번호")).toHaveAttribute("type", "password");
  await expect(page.getByLabel("이메일")).toHaveAttribute("autocomplete", "username");
  await expect(page.getByLabel("비밀번호")).toHaveAttribute("autocomplete", "current-password");

  // 채운 버튼은 하나뿐.
  await expect(page.locator(".btn")).toHaveCount(1);

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("비밀번호")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "로그인" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "비밀번호를 잊으셨나요" })).toBeFocused();

  // 빈 칸으로 보내면 오류가 읽히는 자리(role=alert)에 나온다.
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("alert")).toHaveText("이메일과 비밀번호를 적어 주세요.");

  // 키보드만으로 로그인.
  await page.getByLabel("이메일").fill(PEOPLE.seojin.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PEOPLE.seojin.password);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");

  // 목록도 키보드로: 프로젝트 줄 → 줄 → 로그아웃 순서는 머리 줄이 먼저.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);

  await net.settle();
  expect(net.errors).toEqual([]);
});

test("비밀번호 설정 요청 화면: 이름표 · 엔터 · 잘못된 이메일 안내", async ({ page }) => {
  await page.goto("/forgot");
  await expect(page.locator(".btn")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.keyboard.type("not-an-email");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("이메일 주소를 다시 확인해 주세요.");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.getByRole("link", { name: "로그인으로 돌아가기" }).click();
  await expect(page).toHaveURL("/");
});

for (const width of WIDTHS) {
  test(`폭 ${width}px: 어느 화면도 가로로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const net = watch(page);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("현황판에 로그인합니다");
    await expectNoSideScroll(page);

    await page.goto("/forgot");
    await expectNoSideScroll(page);
    await page.getByLabel("이메일").fill("a-rather-long-address.for-wrapping@some-long-domain.example.com");
    await page.getByLabel("이메일").press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 설정 메일을 보냈습니다");
    await expectNoSideScroll(page);

    await page.goto("/reset?mode=resetPassword&oobCode=nope");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("이미 사용한 링크입니다");
    await expectNoSideScroll(page);

    await signIn(page, PEOPLE.seojin);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
    await expectNoSideScroll(page);

    await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
    await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
    await expectNoSideScroll(page);

    await page.goto("/p/doesNotExist00000000");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
    await expectNoSideScroll(page);

    await page.getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByText("로그아웃했습니다.")).toBeVisible();
    await expectNoSideScroll(page);
    await signIn(page, STRANGER);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("등록되지 않은 이메일입니다");
    await expectNoSideScroll(page);

    await net.settle();
    // 거절된 요청(없는 번호 · 잘못된 코드)에 브라우저가 스스로 찍는 줄 말고는 오류가 없어야 한다.
    expect(net.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
  });
}
