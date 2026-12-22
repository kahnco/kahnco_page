// 로그인 문: 이메일 · 비밀번호, 이메일 인증, 허락 명단, 비밀번호 재설정. 이메일은 모두 지어낸 것이다.
import { expect, test, type Page } from "@playwright/test";
import { clearAll, continueUrlOf, latestMail, mailCount, setDocument } from "../../board/scripts/emulator.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { ensureAccount, PASSWORD, signIn, target } from "./helpers.ts";

const READER = "reader@cto.example"; // 명단 + 인증
const LATER = "later@cto.example"; // 명단에 있지만 인증 전
const OTHER = "someone@else.example"; // 인증했지만 명단에 없음
const NOBODY = "nobody@else.example"; // 계정이 없음
const TITLE = "시험용 질문 하나";

test.beforeEach(async () => {
  await clearAll(target);
  await ensureAccount(READER);
  await ensureAccount(LATER, false);
  await ensureAccount(OTHER);
  for (const email of [READER, LATER]) await setDocument(target, `cto_readers/${email}`, {});
  await setDocument(target, "cto_items/q1", { title: TITLE, project: "CTO", status: "open", ts: "2026-12-22T00:00:00Z", options: [{ key: "A", label: "가" }] });
});

const msg = (page: Page) => page.locator("#gate-msg");
const note = (page: Page) => page.locator("#gate-note");
const board = (page: Page) => page.locator("#projects button").first();

/** 이 화면이 Firestore · Storage 에 무엇을 물었는지 모은다. */
function dataRequests(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(`:${target.firestore.port}/`) || r.url().includes(`:${target.storage!.port}/`)) {
      asked.push(decodeURIComponent(`${r.url()} ${r.postData() ?? ""}`));
    }
  });
  return asked;
}
const BOARD_DATA = /cto_(items|entries|answers|meta)/;

/** 메일의 링크를 누른 것과 같다(에뮬레이터가 링크를 처리한다). 재설정이면 새 비밀번호를 함께 준다. */
async function followMail(email: string, kind: "VERIFY_EMAIL" | "PASSWORD_RESET", newPassword?: string) {
  const { link } = (await latestMail(target, email, kind))!;
  expect(continueUrlOf(link)).toBe(`${APP_ORIGIN}/`);
  const res = await fetch(newPassword ? `${link}&newPassword=${encodeURIComponent(newPassword)}` : link);
  expect(res.ok).toBe(true);
}

test("명단에 있고 인증한 계정 → 들어간다. 새로 고쳐도 그대로, 로그아웃하면 로그인 문", async ({ page }) => {
  await page.goto("/");
  await expect(msg(page)).toContainText("로그인해 주세요");
  await expect(page.locator("body")).not.toContainText(/Google|회원가입/);
  await signIn(page, READER);
  await expect(board(page)).toBeVisible();
  await expect(page.locator("body")).toContainText(TITLE);
  await expect(page.locator("#gate")).toBeHidden();

  await page.reload();
  await expect(board(page)).toBeVisible();

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByLabel("비밀번호")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(TITLE);
});

test("명단에 없는 계정 → 「볼 수 없는 계정」, 판 자료는 묻지 않는다 → 다른 계정으로 들어갈 수 있다", async ({ page }) => {
  const asked = dataRequests(page);
  await page.goto("/");
  await signIn(page, OTHER);
  await expect(msg(page)).toHaveText("볼 수 없는 계정입니다.");
  await expect(page.locator("#board")).toBeHidden();
  await expect(page.getByLabel("이메일")).toBeHidden();
  expect(asked.some((a) => a.includes("cto_readers"))).toBe(true);
  expect(asked.filter((a) => BOARD_DATA.test(a))).toEqual([]);

  await page.getByRole("button", { name: "다른 계정으로 로그인" }).click();
  await signIn(page, READER);
  await expect(board(page)).toBeVisible();
});

test("명단에 있어도 인증 전이면 → 인증 안내와 다시 받기 → 링크를 누르고 새로 고치면 들어간다", async ({ page }) => {
  const asked = dataRequests(page);
  await page.goto("/");
  await signIn(page, LATER);
  await expect(msg(page)).toContainText("이메일 인증을 마쳐 주세요.");
  await expect(page.locator("#board")).toBeHidden();
  expect(asked).toEqual([]);
  expect(await mailCount(target, LATER, "VERIFY_EMAIL")).toBe(0);

  await page.getByRole("button", { name: "인증 메일 다시 받기" }).click();
  await expect(note(page)).toContainText("인증 메일을 보냈습니다.");
  expect(await mailCount(target, LATER, "VERIFY_EMAIL")).toBe(1);

  // 아직 누르지 않았으면 새로 고쳐도 그대로다.
  await page.reload();
  await expect(msg(page)).toContainText("이메일 인증을 마쳐 주세요.");

  // 로그인해 둔 브라우저의 표(email_verified: false)를 새로 받아야 규칙을 지난다.
  await followMail(LATER, "VERIFY_EMAIL");
  await page.reload();
  await expect(board(page)).toBeVisible();
});

test("인증 안내에서 「로그인 화면으로」 → 인증한 뒤 다시 로그인하면 들어간다", async ({ page }) => {
  await page.goto("/");
  await signIn(page, LATER);
  await page.getByRole("button", { name: "인증 메일 다시 받기" }).click();
  await expect(note(page)).toContainText("인증 메일을 보냈습니다.");
  await page.getByRole("button", { name: "로그인 화면으로" }).click();
  await expect(page.getByLabel("비밀번호")).toBeVisible();
  await followMail(LATER, "VERIFY_EMAIL");
  await signIn(page, LATER);
  await expect(board(page)).toBeVisible();
});

test("비밀번호 재설정: 계정이 있든 없든 화면이 같고, 메일로 바꾼 비밀번호로 들어간다", async ({ page }) => {
  const seen: string[] = [];
  // 에뮬레이터는 계정을 비워도 보낸 메일의 기록을 남겨 두므로 늘어난 수를 센다.
  const before = await mailCount(target, READER, "PASSWORD_RESET");
  for (const email of [NOBODY, READER]) {
    await page.goto("/");
    await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
    await page.getByLabel("이메일").fill(email);
    await page.getByRole("button", { name: "재설정 메일 받기" }).click();
    await expect(msg(page)).toContainText("비밀번호 재설정 메일이 갑니다.");
    seen.push((await page.locator("body").innerText()).replaceAll(email, "<이메일>"));
  }
  expect(seen[1]).toBe(seen[0]);
  expect(await mailCount(target, NOBODY, "PASSWORD_RESET")).toBe(0);
  expect(await mailCount(target, READER, "PASSWORD_RESET")).toBe(before + 1);

  await followMail(READER, "PASSWORD_RESET", "changed-password-2026");
  await page.getByRole("button", { name: "로그인 화면으로" }).click();
  await signIn(page, READER, PASSWORD);
  await expect(note(page)).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
  await signIn(page, READER, "changed-password-2026");
  await expect(board(page)).toBeVisible();
});

test("틀린 비밀번호와 없는 계정은 같은 말이다", async ({ page }) => {
  await page.goto("/");
  for (const email of [READER, NOBODY]) {
    await signIn(page, email, "wrong-password-1");
    await expect(note(page)).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
    await page.reload();
  }
});

test("화면 그림", async ({ page }) => {
  const dir = process.env.CTO_SHOTS_DIR;
  test.skip(!dir, "CTO_SHOTS_DIR 가 없으면 그림을 남기지 않는다");
  const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });
  await page.goto("/");
  await expect(page.getByLabel("비밀번호")).toBeVisible();
  await shot("1-login");
  await signIn(page, LATER);
  await expect(msg(page)).toContainText("이메일 인증을 마쳐 주세요.");
  await shot("2-verify");
  await page.getByRole("button", { name: "로그인 화면으로" }).click();
  await signIn(page, OTHER);
  await expect(msg(page)).toHaveText("볼 수 없는 계정입니다.");
  await shot("3-denied");
  await page.getByRole("button", { name: "다른 계정으로 로그인" }).click();
  await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
  await page.getByLabel("이메일").fill(READER);
  await page.getByRole("button", { name: "재설정 메일 받기" }).click();
  await expect(msg(page)).toContainText("비밀번호 재설정 메일이 갑니다.");
  await shot("4-reset-sent");
});
