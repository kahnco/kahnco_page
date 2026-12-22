import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { CSP_ORIGIN } from "../playwright.csp.config.ts";
import { PDF_NAME, publishWithFiles, ZIP_NAME } from "../e2e/attach.ts";
import { passwordBox, signIn, signUp, slideReel, unfoldBoard } from "../e2e/helpers.ts";
import { SMOKE_ENV } from "../scripts/csp-smoke.ts";
import { baseUrl, bucketOf, continueUrlOf, latestMail, latestResetCode, latestVerifyCode, readTarget } from "../scripts/emulator.ts";
import { ADMIN, INVITED, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { headersFor, hostingConfig, serveDist } from "../scripts/serve-dist.ts";

// PDF 미리보기는 온전한 브라우저에만 있다(가벼운 머리 없는 브라우저에는 없다). 창은 뜨지 않는다.
test.use({ channel: "chromium" });

// 빌드한 묶음이 올라갈 응답 머리(board/firebase.json 의 headers) 아래에서 도는지 본다.
// 묶음은 에뮬레이터를 모른다. 진짜 주소(https://…googleapis.com)로 요청을 보낸다.
// 브라우저의 CSP 판정은 요청이 나가기 전에 끝나므로, 그 뒤에 시험이 요청을 받아 에뮬레이터로 넘겨도 판정은 실제와 같다.

const target = readTarget();
const SMOKE_PROJECT = SMOKE_ENV.VITE_BOARD_FIREBASE_PROJECT_ID;
const SMOKE_BUCKET = SMOKE_ENV.VITE_BOARD_FIREBASE_STORAGE_BUCKET;

/** 진짜 주소 → 에뮬레이터 주소. 묶음이 이 밖의 주소로 요청하면 CSP 가 막아야 한다. */
const UPSTREAMS: Record<string, string> = {
  "https://identitytoolkit.googleapis.com": `${baseUrl(target.auth)}/identitytoolkit.googleapis.com`,
  "https://securetoken.googleapis.com": `${baseUrl(target.auth)}/securetoken.googleapis.com`,
  "https://firestore.googleapis.com": baseUrl(target.firestore),
  "https://firebasestorage.googleapis.com": baseUrl(target.storage!),
};
const swap = (s: string, from: string, to: string) => s.split(from).join(to);
const toEmulator = (s: string) => swap(swap(s, SMOKE_BUCKET, bucketOf(target)), SMOKE_PROJECT, target.projectId);
const toSmoke = (s: string) => swap(swap(s, bucketOf(target), SMOKE_BUCKET), target.projectId, SMOKE_PROJECT);

/** 묶음이 진짜 주소로 보낸 요청을 에뮬레이터로 넘긴다. 넘긴 요청의 진짜 주소를 적어 둔다. */
async function bridge(context: BrowserContext): Promise<string[]> {
  const seen: string[] = [];
  for (const [real, emulator] of Object.entries(UPSTREAMS)) {
    await context.route(`${real}/**`, async (route) => {
      const req = route.request();
      seen.push(req.url());
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers())) headers[k] = toEmulator(v);
      const body = req.postDataBuffer();
      const res = await route.fetch({
        url: emulator + toEmulator(req.url().slice(real.length)),
        headers,
        postData: body ? Buffer.from(toEmulator(body.toString("utf8"))) : undefined,
      });
      const type = res.headers()["content-type"] ?? "";
      if (/json|text/.test(type)) await route.fulfill({ response: res, body: toSmoke(await res.text()) });
      else await route.fulfill({ response: res });
    });
  }
  return seen;
}

/** CSP 위반과 콘솔 오류를 모은다. */
async function watchCsp(page: Page) {
  const violations: string[] = [];
  const errors: string[] = [];
  await page.exposeFunction("__boardCsp", (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __boardCsp: (v: string) => void }).__boardCsp(`${e.effectiveDirective} ${e.blockedURI}`);
    });
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return { violations, errors };
}

/** 거절된 요청에 브라우저가 스스로 찍는 줄은 뺀다(화면 시험과 같은 기준). CSP 위반은 「Refused to …」로 찍히므로 남는다. */
const loud = (errors: string[]) => errors.filter((e) => !e.startsWith("Failed to load resource"));

test.afterEach(async ({ context }) => {
  // 넘기고 있던 요청이 남아 있어도 시험 끝에서 오류로 치지 않는다.
  await context.unrouteAll({ behavior: "ignoreErrors" });
});

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
// 코드를 이 앱에서 처리하는 주소(/reset. 남겨 둔 화면). 지금 실제 메일의 링크는 Firebase 의 기본 화면으로 가고 이 꼴이 아니다.
const mailLink = (mode: string, code: string) =>
  // Firebase 가 만드는 링크처럼 apiKey · lang 이 함께 붙어 온다.
  `${CSP_ORIGIN}/reset?mode=${mode}&oobCode=${encodeURIComponent(code)}&apiKey=${SMOKE_ENV.VITE_BOARD_FIREBASE_API_KEY}&lang=ko`;

test.beforeAll(async () => {
  await seed();
});

test("응답 머리: 문서 · 깊은 주소 · 묶음 파일에 올라갈 설정 그대로 붙는다", async ({ request }) => {
  const config = hostingConfig();
  for (const path of ["/", "/login", `/p/${PROJECT_A1}`, "/reset?mode=verifyEmail&oobCode=x"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(await res.text()).toContain('<div id="root">');
    const h = res.headers();
    expect(h["content-security-policy"]).toBe(headersFor(config, "/")["Content-Security-Policy"]);
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("no-referrer");
    expect(h["x-robots-tag"]).toBe("noindex, nofollow");
    expect(h["cache-control"]).toBe("no-cache");
  }
  const html = await (await request.get("/")).text();
  const asset = html.match(/\/assets\/[^"]+\.js/)![0];
  const js = await request.get(asset);
  expect(js.status()).toBe(200);
  expect(js.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect(js.headers()["x-content-type-options"]).toBe("nosniff");
  // cleanUrls: /index.html 은 / 로 보낸다.
  const moved = await request.get("/index.html", { maxRedirects: 0 });
  expect(moved.status()).toBe(301);
  expect(moved.headers().location).toBe("/");
  // 묶음에 에뮬레이터 주소가 없다(진짜 주소로 요청한다).
  expect(await js.text()).not.toContain("127.0.0.1");
});

test("고객: 로그인 → 목록 → 현황판의 그림 · 영상 · 크게 보기 · 답 보내기 → 로그아웃. CSP 위반 0건", async ({ page, context }) => {
  const seen = await bridge(context);
  const { violations, errors } = await watchCsp(page);
  // 넓은 화면에서는 맨 위 줄의 그림이 한 번에 다 보인다(좁은 화면에서는 가려진 그림을 나중에 받는다).
  await page.setViewportSize({ width: 1280, height: 800 });

  await signIn(page, PEOPLE.seojin);
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
  await expect(page.locator("ol.list > li").first()).toContainText("확인해 주실 것 2건");
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();

  // 그림: 로그인 표를 실어 받은 것을 이 탭 안의 주소(blob:)로 그린다. 실제로 그려졌는지(가로가 0이 아닌지) 본다.
  await slideReel(page);
  await expect(page.locator(".reel img")).toHaveCount(6);
  const drawn = await page.locator(".reel img").evaluateAll((els) => els.map((e) => [(e as HTMLImageElement).src.slice(0, 5), (e as HTMLImageElement).naturalWidth > 0]));
  expect(drawn).toEqual(Array.from({ length: 6 }, () => ["blob:", true]));

  // 영상: 누르면 그 자리에서 재생된다(media-src blob:).
  await page.getByRole("button", { name: /시간 고르기 짧은 영상 재생/ }).click();
  await expect.poll(() => page.locator(".reel video").evaluate((v: HTMLVideoElement) => v.src.startsWith("blob:") && !v.paused && v.currentTime > 0)).toBe(true);

  // 크게 보기.
  await page.getByRole("button", { name: "주문 내역 화면 크게 보기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // 답 보내기(Firestore 쓰기).
  const q = page.locator('[data-item="ask-slot"]');
  await q.getByRole("radio", { name: /30분 간격/ }).check();
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(page.locator("#ask .pill")).toHaveText("1개 답 기다림");

  // 글꼴: 스타일시트(style-src)와 글꼴 파일(font-src)이 막히지 않았다. CDN 에 닿지 않는 환경이면 이 줄은 건너뛴다.
  const sheet = await page.evaluate(() => Array.from(document.styleSheets).some((s) => (s.href ?? "").includes("cdn.jsdelivr.net")));
  if (sheet) {
    await expect.poll(() => page.evaluate(() => Array.from(document.fonts as unknown as Iterable<FontFace>).some((f) => f.family.includes("Pretendard") && f.status === "loaded"))).toBe(true);
  } else test.info().annotations.push({ type: "건너뜀", description: "글꼴 CDN 에 닿지 않아 글꼴이 실제로 받아졌는지는 보지 못함" });

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(h1(page)).toHaveText("로그인");

  // 묶음은 진짜 주소 네 곳으로 요청했다.
  for (const real of Object.keys(UPSTREAMS).filter((u) => !u.includes("securetoken"))) {
    expect(seen.some((u) => u.startsWith(real)), real).toBe(true);
  }
  expect(seen.every((u) => !u.includes("127.0.0.1"))).toBe(true);
  expect(violations).toEqual([]);
  expect(loud(errors)).toEqual([]);
});

test("첨부: PDF 는 새 탭의 PDF 보기로 열리고, 파일은 내려받아진다. CSP 위반 0건", async ({ page, context }) => {
  await publishWithFiles();
  try {
    await bridge(context);
    const { violations, errors } = await watchCsp(page);
    await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
    await unfoldBoard(page);
    await page.getByRole("button", { name: "화면 설계를 확정했습니다" }).click();
    const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: `${PDF_NAME} 미리보기` }).click()]);
    await tab.waitForURL(/^blob:/);
    expect(await tab.evaluate(() => document.contentType)).toBe("application/pdf");
    await tab.close();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${ZIP_NAME} 내려받기` }).click()]);
    expect(download.suggestedFilename()).toBe(ZIP_NAME);
    expect(violations).toEqual([]);
    expect(loud(errors)).toEqual([]);
  } finally {
    await seed();
  }
});

test("메일: 묶음이 보낸 메일에 돌아올 주소(/login)가 실린다. 남겨 둔 /reset 화면(verifyEmail · resetPassword)도 그대로 돈다. CSP 위반 0건", async ({ page, context }) => {
  await bridge(context);
  const { violations, errors } = await watchCsp(page);
  const who = { email: INVITED.email, password: "smoke-password-1" };

  await signUp(page, who);
  await expect.poll(() => latestVerifyCode(target, who.email)).not.toBeNull();
  // 실제와 같은 방법으로 빌드한 묶음도 돌아올 주소를 싣는다(기본 화면의 「돌아가기」 버튼이 갈 곳).
  expect(continueUrlOf((await latestMail(target, who.email, "VERIFY_EMAIL"))!.link)).toBe(`${CSP_ORIGIN}/login`);
  await page.goto(mailLink("verifyEmail", (await latestVerifyCode(target, who.email))!));
  await expect(h1(page)).toHaveText("이메일 인증이 완료되었습니다");
  await page.getByRole("button", { name: "로그인" }).click();
  await signIn(page, who);
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(h1(page)).toHaveText("로그인");

  await page.goto("/forgot");
  await page.getByLabel("이메일").fill(who.email);
  await page.getByRole("button", { name: "재설정 메일 보내기" }).click();
  await expect(h1(page)).toHaveText("메일을 보냈습니다");
  await expect.poll(() => latestResetCode(target, who.email)).not.toBeNull();
  expect(continueUrlOf((await latestMail(target, who.email, "PASSWORD_RESET"))!.link)).toBe(`${CSP_ORIGIN}/login`);
  await page.goto(mailLink("resetPassword", (await latestResetCode(target, who.email))!));
  await expect(h1(page)).toHaveText("비밀번호 재설정");
  await passwordBox(page, "새 비밀번호").fill("smoke-password-2");
  await passwordBox(page, "새 비밀번호 확인").fill("smoke-password-2");
  await page.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(h1(page)).toHaveText("비밀번호가 변경되었습니다");
  await page.getByRole("button", { name: "로그인" }).click();
  await signIn(page, { email: who.email, password: "smoke-password-2" });
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");

  expect(violations).toEqual([]);
  expect(loud(errors)).toEqual([]);
});

test("관리자: 로그인 → 고객사 → 프로젝트(지우기 확인 줄의 세기) → 고객 화면 보기의 그림. CSP 위반 0건", async ({ page, context }) => {
  await bridge(context);
  const { violations, errors } = await watchCsp(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await expect(h1(page)).toHaveText("고객사");
  await page.goto(`/admin/p/${PROJECT_A1}`);
  await expect(page.getByRole("heading", { name: "볼 수 있는 사람" })).toBeVisible();
  // 「프로젝트 지우기」의 확인 줄: 함께 지워질 것을 서버에 세어 묻는 요청(수만 묻는 질의)도 CSP 아래에서 통한다. 지우지는 않는다.
  await page.getByRole("button", { name: "프로젝트 지우기" }).click();
  const ask = page.getByRole("group", { name: "프로젝트 지우기" });
  await expect(ask).toContainText("항목 17개 · 그림과 파일 13개");
  await expect(ask.getByRole("button", { name: "프로젝트 지우기" })).toBeEnabled();
  await ask.getByRole("button", { name: "취소" }).click();
  await page.getByRole("link", { name: "고객 화면 보기" }).click();
  await unfoldBoard(page);
  await slideReel(page);
  await expect(page.locator(".reel img")).toHaveCount(6);
  expect(violations).toEqual([]);
  expect(loud(errors)).toEqual([]);
});

test("일부러 풀어 보기: connect-src 에서 저장소 주소를 빼면 그림이 막히고, 이 시험의 눈이 그것을 잡는다", async ({ page, context }) => {
  // 같은 묶음을, 저장소 주소만 뺀 CSP 로 다른 포트에서 내어 준다.
  const config = hostingConfig();
  const broken = {
    ...config,
    headers: config.headers!.map((rule) => ({
      ...rule,
      headers: rule.headers.map((h) => (h.key === "Content-Security-Policy" ? { ...h, value: h.value.replace(" https://firebasestorage.googleapis.com", "") } : h)),
    })),
  };
  expect(JSON.stringify(broken)).not.toContain("firebasestorage");
  const server = serveDist(resolve(import.meta.dirname, "../dist-smoke"), 5943, broken);
  try {
    await bridge(context);
    const { violations } = await watchCsp(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, PEOPLE.seojin, `http://127.0.0.1:5943/p/${PROJECT_A1}`);
    // 글과 질문은 그대로 나오지만(Firestore 는 허용), 그림은 한 장도 오지 않는다.
    await unfoldBoard(page);
    await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
    await expect.poll(() => violations.length).toBeGreaterThan(0);
    expect(violations.every((v) => v.startsWith("connect-src https://firebasestorage.googleapis.com"))).toBe(true);
    await expect(page.locator(".reel img")).toHaveCount(0);
  } finally {
    await new Promise((ok) => server.close(ok));
    server.closeAllConnections();
  }
});
