import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { INVITED, NEW_PASSWORD, PEOPLE, STRANGER } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { passwordBox, resetLinkFor, signIn, signUp, verifyLinkFor } from "./helpers.ts";

// 돌아가는 화면을 그림으로 남긴다. 평소 시험에서는 건너뛴다.
//   BOARD_SHOTS_DIR=/어딘가 yarn test:board:e2e -g 화면 그림
const dir = process.env.BOARD_SHOTS_DIR;

test.skip(!dir, "BOARD_SHOTS_DIR 가 없으면 그림을 남기지 않는다");

test.beforeAll(async () => {
  if (dir) await seed();
});

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  // 초점 테두리나 깜박이는 커서가 그림에 남지 않게 한다.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.screenshot({ path: resolve(dir!, name) });
}

/** 찍어 둔 그림 몇 장을 이름표와 함께 나란히 놓는다. */
async function sheet(browser: Browser, name: string, cells: [string, string][], w: number, h: number) {
  const ctx = await browser.newContext({
    viewport: { width: cells.length * (w + 20) + 20, height: h + 70 },
    locale: "ko-KR",
  });
  const page = await ctx.newPage();
  await page.setContent(
    `<body style="margin:0;background:#e8e8ed;font:600 14px/1 -apple-system,'Apple SD Gothic Neo',sans-serif;color:#1d1d1f">
     <div style="display:flex;gap:20px;padding:22px 20px 20px">${cells
       .map(
         ([label, file]) =>
           `<figure style="margin:0"><figcaption style="margin-bottom:14px">${label}</figcaption><img width="${w}" height="${h}" style="display:block" src="data:image/png;base64,${readFileSync(resolve(dir!, file)).toString("base64")}"></figure>`,
       )
       .join("")}</div></body>`,
  );
  await page.screenshot({ path: resolve(dir!, name) });
  await ctx.close();
}

test("화면 그림", async ({ page, browser }) => {
  test.setTimeout(120_000);
  mkdirSync(dir!, { recursive: true });
  const who = PEOPLE.seojin;

  // 로그인
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
  await shot(page, "login-390.png");

  // 틀렸을 때
  await page.getByLabel("이메일").fill(who.email);
  await passwordBox(page).fill("wrong-password");
  await passwordBox(page).press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await shot(page, "login-wrong-390.png");

  // 회원가입 (빈 화면, 그리고 잘못 적었을 때)
  await page.goto("/signup");
  await shot(page, "signup-390.png");
  await page.getByLabel("이메일").fill(INVITED.email);
  await passwordBox(page).fill("short-1");
  await passwordBox(page, "비밀번호 확인").fill("short-2");
  await shot(page, "signup-invalid-390.png");

  // 가입 → 이메일 인증 안내
  await signUp(page, { email: INVITED.email, password: NEW_PASSWORD });
  await shot(page, "verify-notice-390.png");

  // 메일의 링크 → 인증 완료
  await page.goto(await verifyLinkFor(INVITED.email));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증이 완료되었습니다");
  await shot(page, "verify-done-390.png");

  // 가입한 사람의 내 프로젝트
  await signIn(page, { email: INVITED.email, password: NEW_PASSWORD });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
  await shot(page, "projects-390.png");
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await shot(page, "board-390.png");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByText("로그아웃했습니다.")).toBeVisible();
  await shot(page, "login-after-logout-390.png");

  // 비밀번호 찾기 → 메일을 보냈습니다 → 비밀번호 재설정 (바꾸지는 않는다)
  await page.getByRole("link", { name: "비밀번호 찾기" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 찾기");
  await shot(page, "find-password-390.png");
  await page.getByLabel("이메일").fill(who.email);
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("메일을 보냈습니다");
  await shot(page, "find-password-sent-390.png");
  await page.goto(await resetLinkFor(who.email));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 재설정");
  await shot(page, "reset-set-390.png");

  // 통하지 않는 링크
  await page.goto("/reset?mode=resetPassword&oobCode=not-a-real-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("사용할 수 없는 링크입니다");
  await shot(page, "link-problem-390.png");

  // 가입 · 인증은 했지만 등록되지 않은 사람
  await signIn(page, STRANGER);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
  await shot(page, "noprojects-390.png");

  // 넓은 화면
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR" });
  const wp = await wide.newPage();
  for (const [path, name] of [
    ["/login", "login-1280.png"],
    ["/signup", "signup-1280.png"],
    ["/forgot", "find-password-1280.png"],
  ]) {
    await wp.goto(APP_ORIGIN + path);
    await shot(wp, name);
  }
  await wide.close();

  await sheet(
    browser,
    "flow-390.png",
    [
      ["1. 로그인", "login-390.png"],
      ["2. 회원가입", "signup-390.png"],
      ["3. 이메일 인증 안내", "verify-notice-390.png"],
      ["4. 내 프로젝트", "projects-390.png"],
    ],
    390,
    844,
  );
  await sheet(
    browser,
    "auth-1280.png",
    [
      ["로그인", "login-1280.png"],
      ["회원가입", "signup-1280.png"],
      ["비밀번호 찾기", "find-password-1280.png"],
    ],
    1280,
    800,
  );
});
