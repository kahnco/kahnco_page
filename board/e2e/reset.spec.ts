import { expect, test, type Page } from "@playwright/test";
import { latestResetCode, readTarget, resetUrl } from "../scripts/emulator.ts";
import { NOBODY_EMAIL, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { signIn } from "./helpers.ts";

// 비밀번호를 바꾸는 시험이라, 이 파일은 시작할 때 자료를 새로 넣는다.
test.beforeAll(async () => {
  await seed();
});

const target = readTarget();
const who = PEOPLE.dohyun;
const NEW_PASSWORD = "new-dohyun-password-77";

async function requestReset(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요" }).click();
  await expect(page).toHaveURL("/forgot");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호를 정합니다");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 설정 메일을 보냈습니다");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
}

test("(사) 비밀번호 설정 메일 요청 화면은 등록된 이메일과 없는 이메일이 똑같다", async ({ page }) => {
  await requestReset(page, who.email);
  const registered = (await page.locator("main").innerText()).split(who.email).join("<이메일>");

  await requestReset(page, NOBODY_EMAIL);
  const unknown = (await page.locator("main").innerText()).split(NOBODY_EMAIL).join("<이메일>");

  expect(unknown).toBe(registered);
  expect(registered).toContain("<이메일> 앞으로 메일을 보냈습니다.");

  // 실제로 메일(코드)이 만들어진 것은 등록된 쪽뿐이다.
  expect(await latestResetCode(target, who.email)).not.toBeNull();
  expect(await latestResetCode(target, NOBODY_EMAIL)).toBeNull();

  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(page.getByRole("status")).toHaveText("다시 보냈습니다. 잠시 뒤에 또 보낼 수 있습니다.");
  await expect(page.getByRole("button", { name: "다시 보내기" })).toHaveCount(0);
});

test("(사-2) 메일 속 링크로 새 비밀번호를 정하면 바로 들어오고, 그 뒤로는 새 비밀번호로만 로그인된다", async ({
  page,
  browser,
}) => {
  await requestReset(page, who.email);
  const code = await latestResetCode(target, who.email);
  expect(code).not.toBeNull();
  const link = resetUrl(APP_ORIGIN, code!);

  // 메일은 다른 기기에서 열 수도 있다. 새 창(저장된 것이 없는 브라우저)에서 연다.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("새 비밀번호를 정합니다");
  await expect(other.locator("main")).toContainText(`${who.email} 의 비밀번호입니다. 10자 이상으로 정해 주세요.`);

  // 최소 규칙: 10자 미만은 거절.
  await other.getByLabel("새 비밀번호").fill("short-999");
  await other.getByLabel("새 비밀번호").press("Enter");
  await expect(other.getByRole("alert")).toHaveText("10자 이상으로 정해 주세요.");

  // 「비밀번호 보기」
  await other.getByLabel("새 비밀번호").fill(NEW_PASSWORD);
  await expect(other.getByLabel("새 비밀번호")).toHaveAttribute("type", "password");
  await other.getByRole("button", { name: "비밀번호 보기" }).click();
  await expect(other.getByLabel("새 비밀번호")).toHaveAttribute("type", "text");
  await other.getByRole("button", { name: "비밀번호 가리기" }).click();

  await other.getByRole("button", { name: "비밀번호 정하고 들어가기" }).click();
  // 한도현은 프로젝트가 하나라 바로 현황판이다. 주소에 코드가 남지 않는다.
  await expect(other).toHaveURL(`/p/${PROJECT_A1}`);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText(
    "지금은 예약 시간을 고르는 화면을 만들고 있습니다",
  );

  // 같은 링크를 다시 열면 「이미 사용한 링크입니다」.
  await other.getByRole("button", { name: "로그아웃" }).click();
  await other.goto(link);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("이미 사용한 링크입니다");
  await ctx.close();

  // 예전 비밀번호는 통하지 않고, 새 비밀번호로 들어온다.
  await signIn(page, who);
  await expect(page.getByRole("alert")).toHaveText("이메일 또는 비밀번호가 맞지 않습니다.");
  await signIn(page, { email: who.email, password: NEW_PASSWORD });
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);
});

test("(아) 잘못된 코드 · 이미 쓴 코드는 같은 화면에서 새 링크를 받을 수 있다", async ({ page }) => {
  await page.goto("/reset?mode=resetPassword&oobCode=not-a-real-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이미 사용한 링크입니다");
  await expect(page.locator("main")).toContainText(
    "링크는 한 번만 쓸 수 있습니다. 이메일을 다시 적어 주시면 새 링크를 보내 드립니다.",
  );
  await expect(page.getByLabel("새 비밀번호")).toHaveCount(0);

  await page.getByLabel("이메일").fill(who.email);
  await page.getByRole("button", { name: "새 링크 받기" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 설정 메일을 보냈습니다");

  // 코드가 없는 /reset 은 로그인 화면이다.
  await page.goto("/reset");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("현황판에 로그인합니다");
});
