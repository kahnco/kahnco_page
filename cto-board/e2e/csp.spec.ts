// 실제처럼 빌드한 묶음이 올라갈 응답 머리(cto-board/firebase.json) 아래에서 로그인되는지 본다.
// 묶음은 진짜 주소(https://…googleapis.com)로 요청하고, 시험이 받아 에뮬레이터로 넘긴다. CSP 판정은 요청이 나가기 전에 끝난다.
import { expect, test, type BrowserContext } from "@playwright/test";
import { baseUrl, clearAll, mailCount, setDocument } from "../../board/scripts/emulator.ts";
import { CSP_ORIGIN } from "../playwright.config.ts";
import { ensureAccount, signIn, target } from "./helpers.ts";

const READER = "reader@cto.example";
const REAL: Record<string, string> = {
  "https://identitytoolkit.googleapis.com": `${baseUrl(target.auth)}/identitytoolkit.googleapis.com`,
  "https://securetoken.googleapis.com": `${baseUrl(target.auth)}/securetoken.googleapis.com`,
  "https://firestore.googleapis.com": baseUrl(target.firestore),
};
const SMOKE_PROJECT = "real-kahnco-cto"; // scripts/serve-smoke.ts
const swap = (s: string) => s.replaceAll(SMOKE_PROJECT, target.projectId);
const swapBack = (s: string) => s.replaceAll(target.projectId, SMOKE_PROJECT);

/** Firestore 의 수신 요청은 서버가 끝내지 않고 붙들어 둔다. 받은 것이 잠깐 끊기면 거기까지만 넘긴다(화면이 이어서 다시 묻는다). */
async function readHeld(url: string, headers: Record<string, string>) {
  const stop = new AbortController();
  const res = await fetch(url, { headers, signal: stop.signal });
  const chunks: Uint8Array[] = [];
  const reader = res.body!.getReader();
  for (;;) {
    const idle = new Promise<null>((ok) => setTimeout(ok, chunks.length ? 300 : 10_000, null));
    const got = await Promise.race([reader.read(), idle]);
    if (!got || got.done) break;
    chunks.push(got.value);
  }
  stop.abort();
  const { "content-encoding": _e, "content-length": _l, "transfer-encoding": _t, ...rest } = Object.fromEntries(res.headers);
  return { status: res.status, headers: rest, body: swapBack(Buffer.concat(chunks).toString("utf8")) };
}

async function bridge(context: BrowserContext) {
  for (const [real, emulator] of Object.entries(REAL)) {
    await context.route(`${real}/**`, async (route) => {
      const req = route.request();
      const headers = Object.fromEntries(Object.entries(req.headers()).map(([k, v]) => [k, swap(v)]));
      const body = req.postData();
      const url = emulator + swap(req.url().slice(real.length));
      if (req.method() === "GET" && url.includes("RID=rpc")) return route.fulfill(await readHeld(url, headers));
      const res = await route.fetch({ url, headers, postData: body ? swap(body) : undefined });
      await route.fulfill({ response: res, body: swapBack(await res.text()) });
    });
  }
}

test.use({ baseURL: CSP_ORIGIN });
test.afterEach(({ context }) => context.unrouteAll({ behavior: "ignoreErrors" }));

test("응답 머리 아래에서 로그인 · 명단 확인 · 재설정 메일 · 답 보내기가 되고 CSP 위반이 없다. 구글 로그인 흔적도 없다", async ({ page, context, request }) => {
  await clearAll(target);
  await ensureAccount(READER);
  await setDocument(target, `cto_readers/${READER}`, {});
  await setDocument(target, "cto_items/q1", { title: "질문", project: "CTO", status: "open", options: [{ key: "A", label: "가" }] });

  const res = await request.get("/");
  expect(res.headers()["cross-origin-opener-policy"]).toBe("same-origin");
  expect(res.headers()["content-security-policy"]).toContain("frame-src 'none'");
  expect(res.headers()["content-security-policy"]).not.toMatch(/apis\.google\.com|accounts\.google\.com|firebaseapp\.com/);

  const violations: string[] = [];
  await page.exposeFunction("__csp", (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: (v: string) => void }).__csp(`${e.effectiveDirective} ${e.blockedURI}`),
    );
  });
  await bridge(context);
  const before = await mailCount(target, READER, "PASSWORD_RESET");

  await page.goto("/");
  await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
  await page.getByLabel("이메일").fill(READER);
  await page.getByRole("button", { name: "재설정 메일 받기" }).click();
  await expect(page.locator("#gate-msg")).toContainText("비밀번호 재설정 메일이 갑니다.");
  expect(await mailCount(target, READER, "PASSWORD_RESET")).toBe(before + 1);

  await page.getByRole("button", { name: "로그인 화면으로" }).click();
  await signIn(page, READER);
  await expect(page.locator("#board h1")).toHaveText("고를 것 1", { timeout: 30_000 });
  await page.getByRole("button", { name: "가", exact: true }).click();
  await expect(page.locator(".told")).toContainText("보냈습니다", { timeout: 30_000 });
  expect(violations).toEqual([]);
});
