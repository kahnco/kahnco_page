import { expect, test } from "./test.ts";
import { NEW_PASSWORD, PEOPLE, PROJECT_A1, STRANGER } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { expectNoSideScroll, passwordBox, signIn, signUp, watch, unfoldBoard } from "./helpers.ts";

test.beforeAll(async () => {
  await seed();
});

const WIDTHS = [320, 390, 768, 1280];

test("로그인 화면: 칸마다 이름표가 있고, 탭 순서가 위에서 아래이며, 엔터로 보낸다", async ({ page }) => {
  const net = watch(page);
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
  await expect(page.locator(".auth-brand")).toHaveText("칸코테크 현황판");

  // 이름표로 칸을 찾을 수 있고, 비밀번호 관리 프로그램이 알아보는 값이 달려 있다.
  await expect(page.getByLabel("이메일")).toHaveAttribute("type", "email");
  await expect(passwordBox(page)).toHaveAttribute("type", "password");
  await expect(page.getByLabel("이메일")).toHaveAttribute("autocomplete", "username");
  await expect(passwordBox(page)).toHaveAttribute("autocomplete", "current-password");

  // 채운 버튼은 하나뿐이고 칸과 같은 폭이다.
  await expect(page.locator(".btn")).toHaveCount(1);
  const button = (await page.getByRole("button", { name: "로그인" }).boundingBox())!;
  const input = (await page.getByLabel("이메일").boundingBox())!;
  expect(Math.round(button.width)).toBe(Math.round(input.width));

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(passwordBox(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "비밀번호 보기", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "로그인" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "회원가입" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "비밀번호 찾기" })).toBeFocused();

  // 「보기」를 누르면 비밀번호가 보인다.
  await passwordBox(page).fill("visible-or-not");
  await page.getByRole("button", { name: "비밀번호 보기", exact: true }).click();
  await expect(passwordBox(page)).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "비밀번호 가리기", exact: true }).click();
  await expect(passwordBox(page)).toHaveAttribute("type", "password");
  await passwordBox(page).fill("");

  // 빈 칸으로 보내면 오류가 읽히는 자리(role=alert)에 나온다.
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("alert")).toHaveText("이메일과 비밀번호를 입력해 주세요.");

  // 키보드만으로 로그인.
  await page.getByLabel("이메일").fill(PEOPLE.seojin.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PEOPLE.seojin.password);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");

  // 목록도 키보드로: 머리 줄의 로그아웃 → 프로젝트 줄.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);

  await net.settle();
  expect(net.errors).toEqual([]);
});

test("회원가입 화면: 이름표 · 탭 순서 · 자동 완성 값 · 채운 버튼 하나", async ({ page }) => {
  const net = watch(page);
  await page.goto("/signup");
  await expect(page.getByLabel("이메일")).toHaveAttribute("autocomplete", "username");
  await expect(passwordBox(page)).toHaveAttribute("autocomplete", "new-password");
  await expect(passwordBox(page, "비밀번호 확인")).toHaveAttribute("autocomplete", "new-password");
  await expect(page.locator(".btn")).toHaveCount(1);

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(passwordBox(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "비밀번호 보기", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(passwordBox(page, "비밀번호 확인")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "비밀번호 확인 보기", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "회원가입" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "로그인" })).toBeFocused();

  // 엔터로 보낸다. 안내 화면에서는 제목으로 초점이 옮겨진다.
  await page.getByLabel("이메일").fill("keyboard-only@elsewhere.example.com");
  await passwordBox(page).fill(NEW_PASSWORD);
  await passwordBox(page, "비밀번호 확인").fill(NEW_PASSWORD);
  await passwordBox(page, "비밀번호 확인").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.locator(".btn")).toHaveCount(1);

  await net.settle();
  expect(net.errors).toEqual([]);
});

test("비밀번호 찾기 화면: 이름표 · 엔터 · 잘못된 이메일 안내", async ({ page }) => {
  await page.goto("/forgot");
  await expect(page.locator(".btn")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.keyboard.type("not-an-email");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("이메일 주소를 확인해 주세요.");
  await expect(page.getByLabel("이메일")).toBeFocused();
  await page.getByRole("link", { name: "로그인으로 돌아가기" }).click();
  await expect(page).toHaveURL("/login");
});

for (const width of WIDTHS) {
  test(`폭 ${width}px: 어느 화면도 가로로 넘치지 않고, 로그인 쪽 칸은 400px 을 넘지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const net = watch(page);
    const long = `a-rather-long-address.for-wrapping-${width}@some-long-domain.example.com`;

    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
    await expectNoSideScroll(page);
    // 좁으면 폭을 다 쓰고, 넓으면 가운데 400px.
    const col = (await page.locator(".auth-col").boundingBox())!;
    expect(col.width).toBeLessThanOrEqual(400);
    expect(Math.abs(col.x + col.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    if (width <= 400) expect(col.width).toBeGreaterThanOrEqual(width - 2 * 22);

    await page.goto("/forgot");
    await expectNoSideScroll(page);
    await page.getByLabel("이메일").fill(long);
    await page.getByLabel("이메일").press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("메일을 보냈습니다");
    await expectNoSideScroll(page);

    await page.goto("/reset?mode=resetPassword&oobCode=nope");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");
    await expectNoSideScroll(page);

    // 회원가입 → 「이메일 인증」 안내
    await page.goto("/signup");
    await passwordBox(page).fill("short");
    await passwordBox(page, "비밀번호 확인").fill("different");
    await page.getByRole("button", { name: "회원가입" }).click();
    await expectNoSideScroll(page);
    await signUp(page, { email: long, password: NEW_PASSWORD });
    await expectNoSideScroll(page);
    await page.getByRole("button", { name: "로그인 화면으로" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");

    await signIn(page, PEOPLE.seojin);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
    await expectNoSideScroll(page);

    await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
    await unfoldBoard(page);
    await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
    await expectNoSideScroll(page);
    // 그림을 받는 도중에 떠나면 버려진 응답의 본문을 끝까지 기다리게 될 수 있다. 다 받은 뒤에 넘어간다.
    await net.settle();

    await page.goto("/p/doesNotExist00000000");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
    await expectNoSideScroll(page);

    await page.getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByText("로그아웃했습니다.")).toBeVisible();
    await expectNoSideScroll(page);
    await signIn(page, STRANGER);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
    await expectNoSideScroll(page);

    await net.settle();
    // 거절된 요청(없는 번호 · 잘못된 코드)에 브라우저가 스스로 찍는 줄 말고는 오류가 없어야 한다.
    expect(net.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
  });
}
