import { expect, test, type Page } from "./test.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { addAdmin, removeAdmin } from "../scripts/admin.ts";
import { latestMail, mailCount, readTarget, type MailKind } from "../scripts/emulator.ts";
import { CLIENT_A, INVITED, NEW_PASSWORD } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { authApi, claimsOf, passwordBox, readStatus, signIn, signUp, tokenFor } from "./helpers.ts";

// 가입 → 메일 → 링크 → 로그인을 끝까지 따라간다. 화면이 말한 메일과 실제로 간 메일이 맞는지,
// 링크를 우리 화면(/reset)이 처리하는지, 비밀번호 재설정만 거친 계정이 인증된 계정이 되는지 본다.

// 계정을 새로 만드는 시험이라, 이 파일은 시작할 때 자료를 새로 넣는다.
test.beforeAll(async () => {
  await seed();
});

const target = readTarget();
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

/**
 * 그 이메일 앞으로 간 가장 나중 메일의 링크를, 콘솔의 「작업 URL」을 <현황판>/reset 으로 바꿨을 때의 모양으로 만든다.
 * 서버가 링크에 붙인 것(mode · oobCode · apiKey · lang · continueUrl)은 하나도 빼지 않는다.
 */
async function linkInOurApp(email: string, kind: MailKind): Promise<string> {
  await expect.poll(() => mailCount(target, email, kind)).toBeGreaterThan(0);
  const sent = new URL((await latestMail(target, email, kind))!.link);
  for (const key of ["mode", "oobCode", "apiKey", "continueUrl"]) expect(sent.searchParams.get(key), key).toBeTruthy();
  return `${APP_ORIGIN}/reset${sent.search}`;
}

/** 가입 직후의 안내는 두 가지 메일을 다 말한다. */
async function expectBothMailsExplained(page: Page, email: string) {
  await expect(h1(page)).toHaveText("이메일 인증");
  const main = page.locator("main");
  await expect(main).toContainText(`${email}로 인증 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.`);
  await expect(main).toContainText(
    "이미 가입된 주소라면 인증 메일 대신 비밀번호 재설정 메일이 갑니다. 그 링크에서 비밀번호를 정한 뒤, 새 비밀번호로 로그인해 주세요.",
  );
}

async function setNewPassword(page: Page, password: string) {
  await expect(h1(page)).toHaveText("비밀번호 재설정");
  await passwordBox(page, "새 비밀번호").fill(password);
  await passwordBox(page, "새 비밀번호 확인").fill(password);
  await page.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(h1(page)).toHaveText("비밀번호가 변경되었습니다");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL("/login");
}

test("(처) 새 가입 → 인증 메일 → 링크를 우리 화면이 처리 → 로그인", async ({ page }) => {
  const who = { email: INVITED.email, password: NEW_PASSWORD };
  await signUp(page, who);
  await expectBothMailsExplained(page, who.email);
  await expect.poll(() => mailCount(target, who.email, "VERIFY_EMAIL")).toBe(1);
  expect(await mailCount(target, who.email, "PASSWORD_RESET")).toBe(0);

  await page.goto(await linkInOurApp(who.email, "VERIFY_EMAIL"));
  await expect(h1(page)).toHaveText("이메일 인증이 완료되었습니다");
  await page.getByRole("button", { name: "로그인" }).click();
  // 메일의 코드가 주소에 남지 않는다.
  await expect(page).toHaveURL("/login");

  await signIn(page, who);
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
});

test("(퍼) 인증 전의 관리자 이메일로 다시 가입 → 재설정 메일 → 우리 화면에서 비밀번호를 정하면 인증까지 끝나 바로 관리 화면이다", async ({
  page,
  browser,
}) => {
  const first = { email: "owner@studio.example", password: "first-password-2026" };
  await addAdmin(target, first.email);
  await signUp(page, first);
  expect(claimsOf(await tokenFor(first.email, first.password)).email_verified).toBe(false);

  // 다른 브라우저에서 같은 이메일로 다시 가입한다. 화면의 안내에 실제로 간 메일(재설정)이 들어 있다.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signUp(other, { email: first.email, password: "second-password-2026" });
  await expectBothMailsExplained(other, first.email);
  await expect.poll(() => mailCount(target, first.email, "PASSWORD_RESET")).toBe(1);
  expect(await mailCount(target, first.email, "VERIFY_EMAIL")).toBe(1);

  await other.goto(await linkInOurApp(first.email, "PASSWORD_RESET"));
  await setNewPassword(other, NEW_PASSWORD);

  // 재설정만으로 인증된 계정이 되었다. 규칙도 관리자로 본다.
  const token = await tokenFor(first.email, NEW_PASSWORD);
  expect(claimsOf(token).email_verified).toBe(true);
  expect(await readStatus(token, `boardClients/${CLIENT_A}`)).toBe(200);

  // 인증 안내를 다시 거치지 않는다. 처음 비밀번호와 다시 가입할 때 적은 비밀번호는 통하지 않는다.
  for (const password of [first.password, "second-password-2026"]) {
    const res = await authApi("accounts:signInWithPassword", { email: first.email, password });
    expect(res.error).toBeTruthy();
  }
  await signIn(other, { email: first.email, password: NEW_PASSWORD });
  await expect(h1(other)).toHaveText("고객사");
  await removeAdmin(target, first.email);
  await ctx.close();
});

test("(허) 인증하지 않은 채 로그인하면 「보냈다」고 하지 않고, 거기서 받은 인증 메일로 끝까지 이어진다", async ({ page }) => {
  const who = { email: "later@elsewhere.example.com", password: NEW_PASSWORD };
  await signUp(page, who);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(h1(page)).toHaveText("로그인");
  const before = await mailCount(target, who.email, "VERIFY_EMAIL");

  await signIn(page, who);
  await expect(h1(page)).toHaveText("이메일 인증");
  const main = page.locator("main");
  await expect(main).toContainText(`${who.email} 계정은 아직 이메일 인증을 마치지 않았습니다.`);
  // 로그인은 메일을 보내지 않는다. 그러니 보냈다고도, 재설정 메일이 간다고도 하지 않는다.
  await expect(main).not.toContainText("보냈습니다");
  await expect(main).not.toContainText("재설정");
  expect(await mailCount(target, who.email, "VERIFY_EMAIL")).toBe(before);

  await page.getByRole("button", { name: "인증 메일 다시 받기" }).click();
  await expect(page.getByRole("status")).toHaveText("인증 메일을 보냈습니다.");
  expect(await mailCount(target, who.email, "VERIFY_EMAIL")).toBe(before + 1);

  await page.goto(await linkInOurApp(who.email, "VERIFY_EMAIL"));
  await expect(h1(page)).toHaveText("이메일 인증이 완료되었습니다");
  await signIn(page, who);
  await expect(h1(page)).toHaveText("연결된 프로젝트가 없습니다");
});
