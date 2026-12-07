import { expect, test, type Page } from "./test.ts";
import { latestResetCode, readTarget } from "../scripts/emulator.ts";
import { NOBODY_EMAIL, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { passwordBox, resetLinkFor, signIn } from "./helpers.ts";

// 비밀번호를 바꾸는 시험이라, 이 파일은 시작할 때 자료를 새로 넣는다.
test.beforeAll(async () => {
  await seed();
});

const target = readTarget();
const who = PEOPLE.dohyun;
const NEW_PASSWORD = "new-dohyun-password-77";

async function requestReset(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("link", { name: "비밀번호 찾기" }).click();
  await expect(page).toHaveURL("/forgot");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 찾기");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("메일을 보냈습니다");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
}

test("(사) 비밀번호 찾기는 계정이 있는 이메일과 없는 이메일에서 화면이 똑같다", async ({ page }) => {
  await requestReset(page, who.email);
  const registered = (await page.locator("body").innerText()).split(who.email).join("<이메일>");

  await requestReset(page, NOBODY_EMAIL);
  const unknown = (await page.locator("body").innerText()).split(NOBODY_EMAIL).join("<이메일>");

  expect(unknown).toBe(registered);
  expect(registered).toContain(
    "<이메일>로 비밀번호 재설정 메일을 보냈습니다. 메일의 링크를 눌러 새 비밀번호를 정한 뒤(10자 이상 권장) 다시 로그인해 주세요.",
  );

  // 실제로 메일(코드)이 만들어진 것은 계정이 있는 쪽뿐이다.
  expect(await latestResetCode(target, who.email)).not.toBeNull();
  expect(await latestResetCode(target, NOBODY_EMAIL)).toBeNull();

  await page.getByRole("button", { name: "메일 다시 보내기" }).click();
  await expect(page.getByRole("status")).toHaveText("메일을 다시 보냈습니다.");
  await expect(page.getByRole("button", { name: "메일 다시 보내기" })).toHaveCount(0);
  await page.getByRole("button", { name: "로그인으로 돌아가기" }).click();
  await expect(page).toHaveURL("/login");
});

test("(사-2) 메일의 링크에서 새 비밀번호를 정하고, 그 뒤로는 새 비밀번호로만 로그인된다", async ({ page, browser }) => {
  await requestReset(page, who.email);
  const link = await resetLinkFor(who.email);

  // 메일은 다른 기기에서 열 수도 있다. 새 창(저장된 것이 없는 브라우저)에서 연다.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("비밀번호 재설정");
  await expect(other.locator("main")).toContainText(`${who.email} 계정의 새 비밀번호를 입력해 주세요.`);
  await expect(passwordBox(other, "새 비밀번호")).toHaveAttribute("autocomplete", "new-password");
  await expect(passwordBox(other, "새 비밀번호 확인")).toHaveAttribute("autocomplete", "new-password");

  // 최소 규칙: 10자 미만은 거절. 확인이 다르면 거절.
  await passwordBox(other, "새 비밀번호").fill("short-999");
  await passwordBox(other, "새 비밀번호 확인").fill("short-999");
  await passwordBox(other, "새 비밀번호 확인").press("Enter");
  await expect(other.locator("#new-password-note")).toHaveText("비밀번호는 10자 이상이어야 합니다.");
  await passwordBox(other, "새 비밀번호").fill(NEW_PASSWORD);
  await other.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(other.locator("#confirm-password-note")).toHaveText("비밀번호가 일치하지 않습니다.");
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("비밀번호 재설정");

  // 「보기」/「가리기」
  await expect(passwordBox(other, "새 비밀번호")).toHaveAttribute("type", "password");
  await other.getByRole("button", { name: "새 비밀번호 보기", exact: true }).click();
  await expect(passwordBox(other, "새 비밀번호")).toHaveAttribute("type", "text");
  await other.getByRole("button", { name: "새 비밀번호 가리기", exact: true }).click();
  await expect(passwordBox(other, "새 비밀번호")).toHaveAttribute("type", "password");

  await passwordBox(other, "새 비밀번호 확인").fill(NEW_PASSWORD);
  await other.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("비밀번호가 변경되었습니다");
  await expect(other.getByRole("heading", { level: 1 })).toBeFocused();
  await other.getByRole("button", { name: "로그인" }).click();
  // 주소에 코드가 남지 않는다.
  await expect(other).toHaveURL("/login");

  // 같은 링크를 다시 열면 「사용할 수 없는 링크입니다」 → 비밀번호 찾기.
  await other.goto(link);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");
  await other.getByRole("button", { name: "비밀번호 찾기" }).click();
  await expect(other).toHaveURL("/forgot");
  await ctx.close();

  // 예전 비밀번호는 통하지 않고, 새 비밀번호로 들어온다. 한도현은 프로젝트가 하나라 바로 현황판이다.
  await signIn(page, who);
  await expect(page.getByRole("alert")).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
  await signIn(page, { email: who.email, password: NEW_PASSWORD });
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);
});

test("(아) 잘못된 링크 · 이미 쓴 링크 · 알 수 없는 링크", async ({ page }) => {
  await page.goto("/reset?mode=resetPassword&oobCode=not-a-real-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");
  await expect(page.locator("main")).toContainText(
    "이미 사용했거나 올바르지 않은 링크입니다. 비밀번호 찾기에서 메일을 다시 받아 주세요.",
  );
  await expect(passwordBox(page, "새 비밀번호")).toHaveCount(0);
  await expect(page.locator(".btn")).toHaveCount(1);

  // 인증 메일의 링크가 통하지 않을 때는 로그인으로 보낸다.
  await page.goto("/reset?mode=verifyEmail&oobCode=not-a-real-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");
  await expect(page.locator("main")).toContainText("이미 인증을 마치셨다면 바로 로그인하실 수 있습니다.");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL("/login");

  // 이 앱이 다루지 않는 종류의 링크.
  await page.goto("/reset?mode=recoverEmail&oobCode=whatever");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");

  // 코드가 없는 /reset 은 로그인 화면이다.
  await page.goto("/reset");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
});
