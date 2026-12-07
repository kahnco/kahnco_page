import { expect, test } from "./test.ts";
import { latestResetCode, latestVerifyCode, mailCount, readTarget } from "../scripts/emulator.ts";
import {
  CLIENT_A,
  CLIENT_B_MARKERS,
  INVITED,
  INVITED_B,
  NEW_PASSWORD,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
} from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import {
  ALL_PROJECT_MARKERS,
  claimsOf,
  expectTokenGetsNothing,
  firestoreRequests,
  listProjects,
  passwordBox,
  readStatus,
  resetLinkFor,
  signIn,
  signUp,
  tokenFor,
  verifyLinkFor,
  watch,
} from "./helpers.ts";

// 계정을 새로 만드는 시험이라, 이 파일은 시작할 때 자료를 새로 넣는다.
test.beforeAll(async () => {
  await seed();
});

const target = readTarget();

test("(자) 미리 등록된 이메일로 가입 → 인증 → 로그인하면 자기 고객사의 프로젝트만 정확히 보인다", async ({ page }) => {
  const net = watch(page);
  const who = { email: INVITED.email, password: NEW_PASSWORD };

  // 로그인 화면에서 「회원가입」으로.
  await page.goto("/login");
  await page.getByRole("link", { name: "회원가입" }).click();
  await expect(page).toHaveURL("/signup");
  await signUp(page, who);

  // 가입 직후: 「이메일 인증」 안내. 프로젝트 자료는 오지 않았고 Firestore 에는 묻지도 않았다.
  await expect(page.locator("main")).toContainText(
    `${INVITED.email}로 인증 메일을 보냈습니다. 메일의 링크를 누르면 인증 완료 안내가 나옵니다. 그 뒤 다시 로그인해 주세요.`,
  );
  await net.expectNowhere(ALL_PROJECT_MARKERS);
  expect(firestoreRequests(net)).toEqual([]);

  // 인증 전의 로그인 표로는 서버가 아무것도 내어 주지 않는다(화면이 아니라 규칙이 막는다).
  const before = await tokenFor(who.email, who.password);
  expect(claimsOf(before).email_verified).toBe(false);
  await expectTokenGetsNothing(before, INVITED);

  // 메일의 링크를 같은 브라우저에서 연다 → 바로 인증 완료.
  await page.goto(await verifyLinkFor(who.email));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증이 완료되었습니다");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");

  // 다시 로그인 → 고객 A 의 프로젝트 둘.
  await page.getByLabel("이메일").fill(who.email);
  await passwordBox(page).fill(who.password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
  await expect(page.getByText("모퉁이빵집 · 2개")).toBeVisible();
  const rows = page.locator("ol.list > li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole("link")).toHaveAttribute("href", `/p/${PROJECT_A1}`);
  await expect(rows.nth(1).getByRole("link")).toHaveAttribute("href", `/p/${PROJECT_A2}`);
  await expect(page.locator(".gn-me .who")).toHaveText(INVITED.name);

  // 고객 B 의 것은 화면 · 주소 · 모든 요청 · 모든 응답 어디에도 없다.
  await net.expectNowhere(CLIENT_B_MARKERS);
  expect(net.responses.some((r) => r.includes(PROJECT_A1))).toBe(true);

  // 목록 질의는 조건 두 개(내 이메일, 내 고객사)를 달고 나갔다.
  // (건수를 다시 세는 질의 둘은 프로젝트 아래의 items · answers 를 묻는다. 목록 질의는 boardProjects 컬렉션을 묻는 것 하나다.)
  const listQueries = net.requests.filter((r) => r.includes(":runQuery") && r.includes('"collectionId":"boardProjects"'));
  expect(listQueries).toHaveLength(1);
  const body = JSON.parse(listQueries[0].split("\n")[1]);
  const filters = body.structuredQuery.where.compositeFilter.filters.map(
    (f: { fieldFilter: { field: { fieldPath: string }; op: string; value: { stringValue: string } } }) =>
      `${f.fieldFilter.field.fieldPath} ${f.fieldFilter.op} ${f.fieldFilter.value.stringValue}`,
  );
  expect(filters.sort()).toEqual([`clientId EQUAL ${CLIENT_A}`, `memberEmails ARRAY_CONTAINS ${INVITED.email}`].sort());

  // 인증을 마친 표로 서버에 직접 물어도 A 의 것만 열린다.
  const after = await tokenFor(who.email, who.password);
  expect(claimsOf(after).email_verified).toBe(true);
  expect(await listProjects(after, INVITED.email, CLIENT_A)).toEqual([PROJECT_A1, PROJECT_A2].sort());
  expect(await readStatus(after, `boardProjects/${PROJECT_A1}`)).toBe(200);
  expect(await readStatus(after, `boardProjects/${PROJECT_B1}`)).toBe(403);
  expect(await listProjects(after, INVITED.email, INVITED_B.clientId)).toBeNull();

  // 다른 고객의 프로젝트 주소를 직접 열어도 열리지 않는다.
  await page.goto(`/p/${PROJECT_B1}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
  await net.expectNowhere(CLIENT_B_MARKERS.filter((m) => m !== PROJECT_B1));
  expect(net.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
});

test("(차) 남의 등록 이메일로 먼저 가입한 사람은 인증하지 못해 아무것도 보지 못하고, 주인은 비밀번호 찾기로 계정을 되찾는다", async ({
  page,
  browser,
}) => {
  const squatter = { email: INVITED_B.email, password: "squatter-password-1" };
  const net = watch(page);

  // 1) 고객 B 의 등록 이메일을 아는 누군가가 먼저 가입한다.
  await signUp(page, squatter);
  await net.expectNowhere(ALL_PROJECT_MARKERS);

  // 2) 인증하지 않은 채 로그아웃하고 다시 로그인 → 같은 「이메일 인증」 안내에서 멈춘다.
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
  await signIn(page, squatter);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await expect(page.locator("main")).toContainText(`${INVITED_B.email}로 인증 메일을 보냈습니다.`);
  // 프로젝트 주소로 직접 가도 같다.
  await page.goto(`/p/${PROJECT_B1}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await net.expectNowhere(ALL_PROJECT_MARKERS.filter((m) => m !== PROJECT_B1));
  expect(firestoreRequests(net)).toEqual([]);

  // 3) 화면을 거치지 않고 서버에 직접 물어도 전부 거절된다.
  const token = await tokenFor(squatter.email, squatter.password);
  expect(claimsOf(token).email_verified).toBe(false);
  await expectTokenGetsNothing(token, INVITED_B);

  // 4) 인증 메일은 이메일의 주인에게 간다. 주인이 무심코 링크를 눌러도(다른 브라우저),
  //    가입한 사람이 정한 비밀번호를 모르면 인증이 끝나지 않는다.
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await owner.goto(await verifyLinkFor(squatter.email));
  await expect(owner.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await expect(owner.locator("main")).toContainText("인증을 마치려면 가입할 때 정한 비밀번호를 입력해 주세요.");
  await passwordBox(owner).fill("owner-does-not-know-it");
  await owner.getByRole("button", { name: "인증 완료" }).click();
  await expect(owner.getByRole("alert")).toHaveText("비밀번호가 올바르지 않습니다.");
  expect(claimsOf(await tokenFor(squatter.email, squatter.password)).email_verified).toBe(false);

  // 5) 주인은 「비밀번호 찾기」로 메일을 받아 새 비밀번호를 정한다.
  await owner.goto("/forgot");
  await owner.getByLabel("이메일").fill(INVITED_B.email);
  await owner.getByRole("button", { name: "재설정 메일 보내기" }).click();
  await expect(owner.getByRole("heading", { level: 1 })).toHaveText("메일을 보냈습니다");
  await owner.goto(await resetLinkFor(INVITED_B.email));
  await passwordBox(owner, "새 비밀번호").fill(NEW_PASSWORD);
  await passwordBox(owner, "새 비밀번호 확인").fill(NEW_PASSWORD);
  await owner.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(owner.getByRole("heading", { level: 1 })).toHaveText("비밀번호가 변경되었습니다");
  await owner.getByRole("button", { name: "로그인" }).click();

  // 6) 주인은 새 비밀번호로 들어온다. 프로젝트가 하나뿐이라 바로 현황판이다.
  await owner.getByLabel("이메일").fill(INVITED_B.email);
  await passwordBox(owner).fill(NEW_PASSWORD);
  await owner.getByRole("button", { name: "로그인" }).click();
  await expect(owner).toHaveURL(`/p/${PROJECT_B1}`);
  await expect(owner.getByRole("heading", { level: 1 })).toHaveText("지금은 책 예약 화면을 만들고 있습니다");
  await ownerCtx.close();

  // 7) 먼저 가입했던 사람의 비밀번호는 더 통하지 않는다.
  await signIn(page, squatter);
  await expect(page.getByRole("alert")).toHaveText("이메일 또는 비밀번호가 올바르지 않습니다.");
  const stale = await fetch(
    `http://${target.auth.host}:${target.auth.port}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(squatter) },
  );
  expect(stale.status).toBe(400);
});

test("(카) 등록되지 않은 이메일로 가입하고 인증까지 마쳐도 「연결된 프로젝트가 없습니다」뿐이다", async ({ page, browser }) => {
  const who = { email: "passerby@elsewhere.example.com", password: NEW_PASSWORD };
  await signUp(page, who);

  // 메일의 링크를 다른 브라우저에서 연다 → 가입할 때 정한 비밀번호를 한 번 묻는다.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(await verifyLinkFor(who.email));
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
  await passwordBox(other).fill(who.password);
  await other.getByRole("button", { name: "인증 완료" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("이메일 인증이 완료되었습니다");
  await other.getByRole("button", { name: "로그인" }).click();

  const net = watch(other);
  await other.getByLabel("이메일").fill(who.email);
  await passwordBox(other).fill(who.password);
  await other.getByRole("button", { name: "로그인" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
  await expect(other.locator("main")).toContainText(
    `프로젝트를 시작할 때 알려 주신 이메일로 가입하셨는지 확인해 주세요. 지금 로그인한 이메일은 ${who.email}`,
  );
  await net.expectNowhere(ALL_PROJECT_MARKERS);
  // 목록은 묻지도 않았다. 물은 것은 자기 이메일의 자리 둘뿐이다: 관리자 명단의 자기 자리(비어 있다)와 자기 사람 문서.
  expect(net.requests.filter((r) => r.includes(":runQuery"))).toHaveLength(0);
  expect(
    firestoreRequests(net).every(
      (r) => r.includes(`boardPeople/${who.email}`) || r.includes(`boardAdmins/${who.email}`),
    ),
  ).toBe(true);

  await other.goto(`/p/${PROJECT_A1}`);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
  await net.expectNowhere(ALL_PROJECT_MARKERS.filter((m) => m !== PROJECT_A1));

  // 서버에 직접 물어도 없다. 남의 등록 이메일로 목록을 물어도 거절된다.
  const token = await tokenFor(who.email, who.password);
  expect(claimsOf(token).email_verified).toBe(true);
  expect(await readStatus(token, `boardPeople/${who.email}`)).toBe(404);
  expect(await readStatus(token, `boardPeople/${PEOPLE.seojin.email}`)).toBe(403);
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}`)).toBe(403);
  expect(await listProjects(token, PEOPLE.seojin.email, CLIENT_A)).toBeNull();
  expect(await listProjects(token, who.email, CLIENT_A)).toBeNull();

  await other.locator("main").getByRole("button", { name: "로그아웃" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("로그인");
  await ctx.close();

  // 가입한 창은 아직 안내 화면이다. 새로 고치면 인증된 것을 알아보고 넘어간다.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
});

test("(타) 이미 가입된 이메일로 가입해도 화면은 새로 가입했을 때와 글자 하나 다르지 않다", async ({ page, browser }) => {
  const fresh = "fresh-person@elsewhere.example.com";
  await signUp(page, { email: fresh, password: NEW_PASSWORD });
  const seenFresh = (await page.locator("body").innerText()).split(fresh).join("<이메일>");

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const net = watch(other);
  const taken = PEOPLE.seojin.email;
  const verifyBefore = await mailCount(target, taken, "VERIFY_EMAIL");
  await signUp(other, { email: taken, password: NEW_PASSWORD });
  const seenTaken = (await other.locator("body").innerText()).split(taken).join("<이메일>");
  expect(seenTaken).toBe(seenFresh);
  expect(seenTaken).toContain("이미 가입된 이메일이면 인증 메일 대신 비밀번호 재설정 메일이 갑니다.");

  // 인증 메일 대신 비밀번호 재설정 메일이 계정의 주인에게 갔다. 원래 비밀번호는 그대로다.
  await expect.poll(() => latestResetCode(target, taken)).not.toBeNull();
  expect(await mailCount(target, taken, "VERIFY_EMAIL")).toBe(verifyBefore);
  expect(claimsOf(await tokenFor(taken, PEOPLE.seojin.password)).email).toBe(taken);
  await net.expectNowhere(ALL_PROJECT_MARKERS);

  // 「다시 보내기」와 「로그인」도 같은 모양으로 움직인다.
  const resets = await mailCount(target, taken, "PASSWORD_RESET");
  await other.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await expect(other.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
  expect(await mailCount(target, taken, "PASSWORD_RESET")).toBe(resets + 1);
  await other.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(other).toHaveURL("/login");
  await ctx.close();

  // 새로 가입한 쪽의 「다시 보내기」는 인증 메일을 한 통 더 보낸다.
  await expect.poll(() => latestVerifyCode(target, fresh)).not.toBeNull();
  const verifies = await mailCount(target, fresh, "VERIFY_EMAIL");
  await page.getByRole("button", { name: "인증 메일 다시 보내기" }).click();
  await expect(page.getByRole("status")).toHaveText("인증 메일을 다시 보냈습니다.");
  expect(await mailCount(target, fresh, "VERIFY_EMAIL")).toBe(verifies + 1);
});

test("(파) 회원가입 칸의 안내: 짧은 비밀번호 · 일치하지 않는 확인 · 이메일 모양", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.locator("main")).toContainText("10자 이상");

  // 적는 동안 바로 알려 준다.
  await passwordBox(page).fill("short-1");
  await expect(page.locator("#new-password-note")).toHaveText("비밀번호는 10자 이상이어야 합니다.");
  await passwordBox(page).fill("long-enough-password");
  await expect(page.locator("#new-password-note")).toHaveText("10자 이상");
  await passwordBox(page, "비밀번호 확인").fill("long-enough-passw0rd");
  await expect(page.locator("#confirm-password-note")).toHaveText("비밀번호가 일치하지 않습니다.");

  // 그대로 보내면 가입되지 않는다.
  await page.getByLabel("이메일").fill("not-an-email");
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page.locator("#email-note")).toHaveText("이메일 주소를 확인해 주세요.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("회원가입");

  await page.getByLabel("이메일").fill("typo@elsewhere.example.com");
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("회원가입");
  expect(await latestVerifyCode(target, "typo@elsewhere.example.com")).toBeNull();

  // 고치면 가입된다.
  await passwordBox(page, "비밀번호 확인").fill("long-enough-password");
  await expect(page.locator("#confirm-password-note")).toHaveCount(0);
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");

  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await page.getByRole("link", { name: "회원가입" }).click();
  await page.getByRole("link", { name: "로그인" }).click();
  await expect(page).toHaveURL("/login");
});
