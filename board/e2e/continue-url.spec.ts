import { expect, test, type Page } from "./test.ts";
import { APP_ORIGIN } from "../playwright.config.ts";
import { continueUrlOf, latestMail, mailCount, readTarget, type MailKind } from "../scripts/emulator.ts";
import { NEW_PASSWORD, NOBODY_EMAIL, PEOPLE } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { signUp, watch } from "./helpers.ts";

// 메일의 링크는 Firebase 의 기본 화면에서 열린다(README 「메일의 링크」). 화면은 메일을 보낼 때 「돌아올 주소」를
// 함께 보내고, 기본 화면은 그 주소로 돌아가는 버튼을 보여 준다. 에뮬레이터는 보낸 것으로 친 메일의 링크를 적어 두므로
// 거기에 돌아올 주소가 실렸는지 본다.

// 계정을 새로 만드는 시험이라, 이 파일은 시작할 때 자료를 새로 넣는다.
test.beforeAll(async () => {
  await seed();
});

const target = readTarget();
const LOGIN = `${APP_ORIGIN}/login`;

/** 그 이메일 앞으로 그 종류의 메일이 before 통보다 많아질 때까지 기다린 뒤, 가장 나중 메일의 링크에 실린 돌아올 주소. */
async function continueUrlOfNext(email: string, kind: MailKind, before: number): Promise<string | null> {
  await expect.poll(() => mailCount(target, email, kind)).toBe(before + 1);
  return continueUrlOf((await latestMail(target, email, kind))!.link);
}

/** 화면이 메일을 보내 달라고 한 요청들의 본문. */
const mailRequests = (net: { requests: string[] }) =>
  net.requests.filter((r) => r.startsWith("POST") && r.includes("accounts:sendOobCode")).map((r) => r.split("\n")[1]);

async function requestReset(page: Page, email: string) {
  await page.goto("/forgot");
  await page.getByLabel("이메일").fill(email);
  await page.getByRole("button", { name: "재설정 메일 보내기" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("메일을 보냈습니다");
}

test("(커) 인증 메일 · 재설정 메일의 링크에는 돌아올 주소(같은 주소의 /login)가 실린다: 가입 · 다시 보내기 · 비밀번호 찾기 · 이미 가입된 이메일", async ({
  page,
  browser,
}) => {
  const net = watch(page);

  // 1) 회원가입 → 인증 메일.
  const fresh = "continue-fresh@elsewhere.example.com";
  await signUp(page, { email: fresh, password: NEW_PASSWORD });
  expect(await continueUrlOfNext(fresh, "VERIFY_EMAIL", 0)).toBe(LOGIN);

  // 2) 「인증 메일 다시 보내기」.
  await page.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await expect(page.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
  expect(await continueUrlOfNext(fresh, "VERIFY_EMAIL", 1)).toBe(LOGIN);

  // 인증하지 않은 채 다시 로그인한 뒤의 「다시 보내기」(App 의 것)도 같다.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await page.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await expect(page.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
  expect(await continueUrlOfNext(fresh, "VERIFY_EMAIL", 2)).toBe(LOGIN);

  // 3) 비밀번호 찾기 → 재설정 메일, 「메일 다시 보내기」.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const otherNet = watch(other);
  const known = PEOPLE.seojin.email;
  const resets = await mailCount(target, known, "PASSWORD_RESET");
  await requestReset(other, known);
  expect(await continueUrlOfNext(known, "PASSWORD_RESET", resets)).toBe(LOGIN);
  await other.getByRole("button", { name: "메일 다시 보내기" }).click();
  await expect(other.getByRole("status")).toHaveText("메일을 다시 보냈습니다.");
  expect(await continueUrlOfNext(known, "PASSWORD_RESET", resets + 1)).toBe(LOGIN);

  // 4) 이미 가입된 이메일로 회원가입 → 인증 메일 대신 재설정 메일. 그 「다시 보내기」도.
  await signUp(other, { email: known, password: NEW_PASSWORD });
  expect(await continueUrlOfNext(known, "PASSWORD_RESET", resets + 2)).toBe(LOGIN);
  await other.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await expect(other.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
  expect(await continueUrlOfNext(known, "PASSWORD_RESET", resets + 3)).toBe(LOGIN);

  // 보낸 요청마다 돌아올 주소가 실렸고, 「코드를 앱에서 처리」 표시는 달지 않았다(기본 화면이 처리한다).
  await net.settle();
  await otherNet.settle();
  const bodies = [...mailRequests(net), ...mailRequests(otherNet)].map((b) => JSON.parse(b) as Record<string, unknown>);
  expect(bodies).toHaveLength(7);
  for (const body of bodies) {
    expect(body.continueUrl).toBe(LOGIN);
    expect(body.canHandleCodeInApp ?? false).toBe(false);
  }
  await ctx.close();
});

for (const reason of ["UNAUTHORIZED_DOMAIN", "INVALID_CONTINUE_URI"]) {
  test(`(터) 서버가 돌아올 주소를 거절하면(${reason}) 주소 없이 다시 보낸다. 메일은 가고 화면은 그대로다`, async ({ page }) => {
    const warnings: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "warning") warnings.push(m.text());
    });
    // 돌아올 주소가 실린 요청만 실제 서버처럼 거절한다. 주소 없는 요청은 에뮬레이터로 그대로 간다.
    let refused = 0;
    await page.route("**/accounts:sendOobCode**", async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !(request.postData() ?? "").includes("continueUrl")) return route.continue();
      refused += 1;
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ error: { code: 400, message: reason, errors: [{ message: reason, reason: "invalid" }] } }),
      });
    });
    const net = watch(page);

    // 회원가입: 안내 화면은 그대로이고 인증 메일이 실제로 갔다(돌아올 주소만 없다).
    const fresh = `continue-${reason.toLowerCase().split("_").join("-")}@elsewhere.example.com`;
    await signUp(page, { email: fresh, password: NEW_PASSWORD });
    await expect(page.locator("main")).toContainText(`${fresh}로 인증 메일을 보냈습니다.`);
    expect(await continueUrlOfNext(fresh, "VERIFY_EMAIL", 0)).toBeNull();

    // 다시 보내기.
    await page.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
    await expect(page.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
    expect(await continueUrlOfNext(fresh, "VERIFY_EMAIL", 1)).toBeNull();
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");

    // 비밀번호 찾기: 계정이 있는 이메일에는 메일이 가고, 없는 이메일과 화면이 글자 하나 다르지 않다.
    const known = PEOPLE.seojin.email;
    const resets = await mailCount(target, known, "PASSWORD_RESET");
    await requestReset(page, known);
    const seenKnown = (await page.locator("body").innerText()).split(known).join("<이메일>");
    expect(await continueUrlOfNext(known, "PASSWORD_RESET", resets)).toBeNull();
    await requestReset(page, NOBODY_EMAIL);
    const seenNobody = (await page.locator("body").innerText()).split(NOBODY_EMAIL).join("<이메일>");
    expect(seenNobody).toBe(seenKnown);
    expect(await mailCount(target, NOBODY_EMAIL, "PASSWORD_RESET")).toBe(0);

    // 요청은 둘씩 나갔다: 돌아올 주소가 실린 것(거절됨) → 주소 없는 것.
    await net.settle();
    const bodies = mailRequests(net).map((b) => JSON.parse(b) as Record<string, unknown>);
    expect(bodies.map((b) => "continueUrl" in b)).toEqual([true, false, true, false, true, false, true, false]);
    expect(refused).toBe(4);

    // 콘솔에는 우리 설정의 오류 코드만 남는다(이메일은 없다). 화면의 코드가 찍는 오류는 없다.
    const code = reason === "UNAUTHORIZED_DOMAIN" ? "auth/unauthorized-continue-uri" : "auth/invalid-continue-uri";
    expect(warnings).toHaveLength(4);
    for (const w of warnings) {
      expect(w).toContain(code);
      for (const email of [fresh, known, NOBODY_EMAIL]) expect(w).not.toContain(email);
    }
    expect(net.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
  });
}
