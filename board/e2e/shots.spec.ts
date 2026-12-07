import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { latestResetCode, readTarget, resetUrl } from "../scripts/emulator.ts";
import { PEOPLE, STRANGER } from "../scripts/fixtures.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { signIn } from "./helpers.ts";

// 돌아가는 화면을 그림으로 남긴다. 평소 시험에서는 건너뛴다.
//   BOARD_SHOTS_DIR=/어딘가 yarn test:board:e2e -g 화면 그림
const dir = process.env.BOARD_SHOTS_DIR;

test.skip(!dir, "BOARD_SHOTS_DIR 가 없으면 그림을 남기지 않는다");

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: resolve(dir!, name) });
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByText("로그아웃했습니다.")).toBeVisible();
}

test("화면 그림", async ({ page, browser }) => {
  mkdirSync(dir!, { recursive: true });
  const who = PEOPLE.seojin;

  // 로그인
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("현황판에 로그인합니다");
  await shot(page, "login-390.png");

  // 틀렸을 때
  await page.getByLabel("이메일").fill(who.email);
  await page.getByLabel("비밀번호").fill("wrong-password");
  await page.getByLabel("비밀번호").press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await shot(page, "login-wrong-390.png");

  // 비밀번호 설정 메일 요청 → 보냈습니다
  await page.getByRole("link", { name: "비밀번호를 잊으셨나요" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호를 정합니다");
  await shot(page, "reset-request-390.png");
  await page.getByLabel("이메일").fill(who.email);
  await page.getByLabel("이메일").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("비밀번호 설정 메일을 보냈습니다");
  await shot(page, "reset-sent-390.png");

  // 메일 속 링크 → 새 비밀번호 (정하지는 않는다. 다른 시험의 비밀번호를 바꾸지 않기 위해)
  const code = await latestResetCode(readTarget(), who.email);
  await page.goto(resetUrl(APP_ORIGIN, code!));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("새 비밀번호를 정합니다");
  await shot(page, "reset-set-390.png");

  // 이미 쓴 링크
  await page.goto("/reset?mode=resetPassword&oobCode=not-a-real-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이미 사용한 링크입니다");
  await shot(page, "reset-used-390.png");

  // 내 프로젝트 → 현황판
  await signIn(page, who);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
  await shot(page, "projects-390.png");
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await shot(page, "board-390.png");
  await page.screenshot({ path: resolve(dir!, "board-full-390.png"), fullPage: true });

  // 볼 수 없는 프로젝트
  await page.goto("/p/doesNotExist00000000");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
  await shot(page, "notfound-390.png");
  await signOut(page);

  // 등록되지 않은 사람
  await signIn(page, STRANGER);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("등록되지 않은 이메일입니다");
  await shot(page, "notregistered-390.png");

  // 넓은 화면
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR" });
  const wp = await wide.newPage();
  await wp.goto(APP_ORIGIN);
  await shot(wp, "login-1280.png");
  await signIn(wp, who, APP_ORIGIN);
  await expect(wp.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
  await shot(wp, "projects-1280.png");
  await wp.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(wp.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await shot(wp, "board-1280.png");
  await wide.close();

  // 네 화면을 나란히
  const flow = [
    ["1. 새 비밀번호 정하기 (처음 한 번)", "reset-set-390.png"],
    ["2. 로그인", "login-390.png"],
    ["3. 내 프로젝트", "projects-390.png"],
    ["4. 현황판 첫 화면", "board-390.png"],
  ];
  const sheet = await browser.newContext({ viewport: { width: 1660, height: 914 }, locale: "ko-KR" });
  const sp = await sheet.newPage();
  await sp.setContent(
    `<body style="margin:0;background:#e8e8ed;font:600 14px/1 -apple-system,'Apple SD Gothic Neo',sans-serif;color:#1d1d1f">
     <div style="display:flex;gap:20px;padding:22px 20px 20px">${flow
       .map(
         ([label, file]) =>
           `<figure style="margin:0"><figcaption style="margin-bottom:14px">${label}</figcaption><img width="390" height="844" style="display:block" src="data:image/png;base64,${readFileSync(resolve(dir!, file)).toString("base64")}"></figure>`,
       )
       .join("")}</div></body>`,
  );
  await sp.screenshot({ path: resolve(dir!, "flow-390.png") });
  await sheet.close();
});
