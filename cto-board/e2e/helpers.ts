// CTO 보고판 화면 시험의 도우미. 에뮬레이터 REST 는 고객 현황판 것을 쓰되, 대상은 CTO 에뮬레이터(cto-board/firebase.json)다.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { createAccount, type EmulatorTarget } from "../../board/scripts/emulator.ts";

export const ctoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ctoConfig = JSON.parse(readFileSync(resolve(ctoDir, "firebase.json"), "utf8"));
const { auth, firestore, storage } = ctoConfig.emulators;
export const target: EmulatorTarget = { projectId: "demo-kahnco-cto", auth, firestore, storage };

/** 지어낸 계정들의 비밀번호. */
export const PASSWORD = "reader-password-2026";

/** 계정을 만든다(이메일 인증을 마친 것으로). 이미 있으면 그대로 둔다. */
export async function ensureAccount(email: string, verified = true): Promise<void> {
  try {
    await createAccount(target, { uid: `u-${email.replace(/\W/g, "-")}`, email, password: PASSWORD, verified });
  } catch (e) {
    if (!/EMAIL_EXISTS|DUPLICATE/.test(String(e))) throw e;
  }
}

/** 열려 있는 로그인 문에 적고 누른다. */
export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
}
