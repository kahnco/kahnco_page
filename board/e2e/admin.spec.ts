import { expect, test, type Page } from "./test.ts";
import { addAdmin, removeAdmin } from "../scripts/admin.ts";
import { createAccount, getDocumentFields, readTarget } from "../scripts/emulator.ts";
import {
  ADMIN,
  CLIENT_A,
  CLIENT_B_MARKERS,
  NEW_PASSWORD,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  STRANGER,
} from "../scripts/fixtures.ts";
import {
  adminDataRequests,
  ALL_PROJECT_MARKERS,
  expectNoSideScroll,
  listProjects,
  readStatus,
  signIn,
  signUp,
  tokenFor,
  verifyLinkFor,
  watch,
  writeMembers, boardReady,
} from "./helpers.ts";

const target = readTarget();
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

/** 관리자가 이 시험에서 새로 만드는 것. 씨앗 자료(고객 A · B)는 건드리지 않는다. */
const NEW_CLIENT = "달빛공방";
const NEW_PROJECT = "달빛공방 수업 예약 앱";
const NEW_PERSON = { email: "haneul@dalbit.example.com", name: "권하늘", password: NEW_PASSWORD };
const SECOND_PERSON = { email: "byeol@dalbit.example.com", name: "문별" };

async function memberEmails(projectId: string): Promise<string[]> {
  const fields = await getDocumentFields(target, `boardProjects/${projectId}`);
  const values =
    (fields?.memberEmails as { arrayValue?: { values?: { stringValue?: string }[] } } | undefined)?.arrayValue?.values ?? [];
  return values.map((v) => v.stringValue ?? "");
}

async function adminSignIn(page: Page, who: { email: string; password: string } = ADMIN) {
  await signIn(page, who);
  await expect(h1(page)).toHaveText("고객사");
  await expect(page).toHaveURL(/\/admin$/);
}

/** 채운 버튼은 화면에 하나까지. */
async function expectOnePrimaryAtMost(page: Page) {
  expect(await page.locator(".btn:visible").count()).toBeLessThanOrEqual(1);
}

test.describe.configure({ mode: "serial" });

test("(거) 관리자가 고객사 · 사람 · 프로젝트를 만들고 배정하면, 그 사람이 가입 · 인증한 뒤 그 프로젝트만 본다. 해제하면 사라지고, 중지하면 막힌다", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const net = watch(page);
  await adminSignIn(page);

  // 고객사 목록: 씨앗의 두 곳.
  await expect(page.getByText("2곳")).toBeVisible();
  await expect(page.getByRole("list", { name: "고객사 목록" }).locator(".nm")).toHaveText(["느루서점", "모퉁이빵집"]);
  await expectOnePrimaryAtMost(page);

  // 고객사 추가
  await page.getByRole("button", { name: "고객사 추가" }).click();
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("고객사 이름을 입력해 주세요.");
  await page.getByLabel("고객사 이름").fill(NEW_CLIENT);
  await expectOnePrimaryAtMost(page);
  await page.getByLabel("고객사 이름").press("Enter");
  await expect(page.getByText("3곳")).toBeVisible();
  await page.getByRole("link", { name: NEW_CLIENT }).click();

  // 고객사 화면: 아직 비어 있다.
  await expect(h1(page)).toHaveText(NEW_CLIENT);
  await expect(page.getByText("아직 프로젝트가 없습니다.")).toBeVisible();
  await expect(page.getByText("아직 등록된 사람이 없습니다.")).toBeVisible();
  const clientUrl = page.url();

  // 사람 추가
  await page.getByRole("button", { name: "사람 추가" }).click();
  await page.getByLabel("이메일").fill("not-an-email");
  await page.getByLabel("이름").fill(NEW_PERSON.name);
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("이메일 주소를 확인해 주세요.");
  await page.getByLabel("이메일").fill(`  ${NEW_PERSON.email.toUpperCase()} `);
  await page.getByRole("button", { name: "추가", exact: true }).click();
  const personRow = page.locator(`tr[data-email="${NEW_PERSON.email}"]`);
  await expect(personRow).toContainText(NEW_PERSON.name);
  await expect(personRow).toContainText(NEW_PERSON.email);
  await expect(personRow).toContainText("사용");

  // 프로젝트 추가
  await page.getByRole("button", { name: "프로젝트 추가" }).click();
  await page.getByLabel("프로젝트 이름").fill(NEW_PROJECT);
  await page.getByLabel("프로젝트 이름").press("Enter");
  const projectLink = page.getByRole("link", { name: new RegExp(NEW_PROJECT) });
  await expect(projectLink).toContainText("진행 중 · 0명");
  await projectLink.click();

  // 프로젝트 화면: 배정
  await expect(h1(page)).toHaveText(NEW_PROJECT);
  await expect(page.getByText("아직 배정된 사람이 없습니다.")).toBeVisible();
  await expect(page.getByText("배정한 이메일로 가입하고 이메일 인증을 마치면 바로 보입니다.")).toHaveCount(1);
  const projectUrl = page.url();
  const projectId = projectUrl.split("/").pop()!;
  expect(projectId).toMatch(/^[A-Za-z0-9]{20}$/);

  await page.getByRole("button", { name: "사람 배정" }).click();
  await expect(page.getByLabel("배정할 사람")).toHaveValue(NEW_PERSON.email);
  await expectOnePrimaryAtMost(page);
  await page.getByRole("button", { name: "배정", exact: true }).click();
  const memberRow = page.locator(`tr[data-email="${NEW_PERSON.email}"]`);
  await expect(memberRow).toContainText(NEW_PERSON.name);
  expect(await memberEmails(projectId)).toEqual([NEW_PERSON.email]);

  // 그 사람이 가입 · 인증 · 로그인한다.
  const ctx = await browser.newContext();
  const person = await ctx.newPage();
  const pnet = watch(person);
  await signUp(person, NEW_PERSON);
  await person.goto(await verifyLinkFor(NEW_PERSON.email));
  await expect(h1(person)).toHaveText("이메일 인증이 완료되었습니다");
  await signIn(person, NEW_PERSON);
  // 프로젝트가 하나뿐이라 바로 그 현황판이다.
  await expect(person).toHaveURL(new RegExp(`/p/${projectId}$`));
  await expect(h1(person)).toHaveText("프로젝트를 준비하고 있습니다");
  await expect(person.locator(".todo")).toContainText("지금은 보내 주실 것이 없습니다.");
  // 정확히 그 프로젝트 하나. 다른 고객의 것은 화면에도 요청 · 응답에도 없다.
  const token = await tokenFor(NEW_PERSON.email, NEW_PERSON.password);
  const clientId = clientUrl.split("/").pop()!;
  expect(await listProjects(token, NEW_PERSON.email, clientId)).toEqual([projectId]);
  await pnet.expectNowhere([...CLIENT_B_MARKERS, ...ALL_PROJECT_MARKERS]);
  expect(adminDataRequests(pnet, NEW_PERSON.email)).toEqual([]);
  for (const pid of [PROJECT_A1, PROJECT_A2, PROJECT_B1]) expect(await readStatus(token, `boardProjects/${pid}`)).toBe(403);

  // 배정 해제(확인 뒤) → 그 사람이 다시 열면 프로젝트가 없다.
  await memberRow.getByRole("button", { name: "배정 해제" }).click();
  await expect(page.getByText(`${NEW_PERSON.name} 님의 배정을 해제할까요? 이 프로젝트를 바로 볼 수 없게 됩니다.`)).toBeVisible();
  expect(await memberEmails(projectId)).toEqual([NEW_PERSON.email]);
  await page.getByRole("group", { name: "배정 해제" }).getByRole("button", { name: "취소" }).click();
  await expect(page.getByRole("group", { name: "배정 해제" })).toHaveCount(0);
  await memberRow.getByRole("button", { name: "배정 해제" }).click();
  await page.getByRole("group", { name: "배정 해제" }).getByRole("button", { name: "배정 해제" }).click();
  await expect(page.getByText("아직 배정된 사람이 없습니다.")).toBeVisible();
  expect(await memberEmails(projectId)).toEqual([]);

  await person.reload();
  await expect(h1(person)).toHaveText("연결된 프로젝트가 없습니다");
  expect(await readStatus(token, `boardProjects/${projectId}`)).toBe(403);
  expect(await listProjects(token, NEW_PERSON.email, clientId)).toEqual([]);

  // 다시 배정 → 다시 보인다.
  await page.getByRole("button", { name: "사람 배정" }).click();
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(memberRow).toBeVisible();
  await person.reload();
  await expect(h1(person)).toHaveText("프로젝트를 준비하고 있습니다");

  // 중지(확인 뒤) → 배정은 남아 있어도 막힌다.
  await page.getByRole("link", { name: NEW_CLIENT }).click();
  await expect(h1(page)).toHaveText(NEW_CLIENT);
  await personRow.getByRole("button", { name: "중지" }).click();
  await expect(page.getByRole("group", { name: "중지" })).toContainText(`${NEW_PERSON.name} 님을 중지할까요?`);
  await page.getByRole("group", { name: "중지" }).getByRole("button", { name: "중지" }).click();
  await expect(personRow).toContainText("중지");
  await expect(personRow.getByRole("button", { name: "다시 사용" })).toBeVisible();
  expect(await memberEmails(projectId)).toEqual([NEW_PERSON.email]);
  await person.reload();
  await expect(h1(person)).toHaveText("연결된 프로젝트가 없습니다");
  expect(await readStatus(token, `boardProjects/${projectId}`)).toBe(403);

  // 다시 사용 → 다시 보인다.
  await personRow.getByRole("button", { name: "다시 사용" }).click();
  await expect(personRow.getByRole("button", { name: "중지" })).toBeVisible();
  await person.reload();
  await expect(h1(person)).toHaveText("프로젝트를 준비하고 있습니다");
  await ctx.close();

  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(너) 프로젝트 화면에서 새 이메일을 적으면 사람 등록과 배정이 한 번에 된다", async ({ page }) => {
  await adminSignIn(page);
  await page.getByRole("link", { name: NEW_CLIENT }).click();
  await page.getByRole("link", { name: new RegExp(NEW_PROJECT) }).click();
  await expect(h1(page)).toHaveText(NEW_PROJECT);
  const projectId = page.url().split("/").pop()!;

  await page.getByRole("button", { name: "사람 배정" }).click();
  // 고를 사람이 남아 있지 않으면 바로 새 이메일 칸이 나온다.
  await expect(page.getByLabel("배정할 사람")).toHaveValue("new");
  await page.getByLabel("이메일").fill(SECOND_PERSON.email);
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("이름을 입력해 주세요.");
  expect(await memberEmails(projectId)).not.toContain(SECOND_PERSON.email);
  await page.getByLabel("이름").fill(SECOND_PERSON.name);
  await page.getByRole("button", { name: "배정", exact: true }).click();

  await expect(page.locator(`tr[data-email="${SECOND_PERSON.email}"]`)).toContainText(SECOND_PERSON.name);
  expect(await memberEmails(projectId)).toEqual([NEW_PERSON.email, SECOND_PERSON.email]);
  const fields = await getDocumentFields(target, `boardPeople/${SECOND_PERSON.email}`);
  expect((fields?.clientName as { stringValue: string }).stringValue).toBe(NEW_CLIENT);

  // 고객사 화면의 사람 표에도 나온다.
  await page.getByRole("navigation", { name: "위치" }).getByRole("link", { name: NEW_CLIENT }).click();
  await expect(page.locator(`tr[data-email="${SECOND_PERSON.email}"]`)).toContainText("사용");
  await expect(page.getByRole("link", { name: new RegExp(NEW_PROJECT) })).toContainText("2명");
});

test("(더) 다른 고객사의 사람은 배정되지 않는다. 화면이 이유를 말하고, 서버에 직접 요청해도 규칙이 거절한다", async ({ page }) => {
  await adminSignIn(page);
  await page.goto(`/admin/p/${PROJECT_A1}`);
  await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
  const before = await memberEmails(PROJECT_A1);

  // 고르는 목록에는 이 고객사의 사람만 있다.
  await page.getByRole("button", { name: "사람 배정" }).click();
  const options = await page.getByLabel("배정할 사람").locator("option").allInnerTexts();
  expect(options.join("\n")).not.toContain("neuru.example.com");
  expect(options[options.length - 1]).toBe("새 이메일로 추가");

  // 다른 고객사(느루서점)에 등록된 이메일을 적어 본다.
  await page.getByLabel("배정할 사람").selectOption("new");
  await page.getByLabel("이메일").fill(PEOPLE.maru.email);
  await page.getByLabel("이름").fill("아무 이름");
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "이 이메일은 이미 다른 고객사(느루서점)에 등록되어 있어 배정할 수 없습니다. 한 사람은 한 고객사에만 속합니다.",
  );
  expect(await memberEmails(PROJECT_A1)).toEqual(before);

  // 고객사 화면에서 그 이메일을 이 고객사의 사람으로 등록하려 해도 안 된다.
  await page.goto(`/admin/c/${CLIENT_A}`);
  await page.getByRole("button", { name: "사람 추가" }).click();
  await page.getByLabel("이메일").fill(PEOPLE.maru.email);
  await page.getByLabel("이름").fill("아무 이름");
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "이 이메일은 이미 다른 고객사(느루서점)에 등록되어 있습니다. 한 사람은 한 고객사에만 속합니다.",
  );
  const maru = await getDocumentFields(target, `boardPeople/${PEOPLE.maru.email}`);
  expect((maru?.clientId as { stringValue: string }).stringValue).toBe("client-neuru");

  // 화면을 거치지 않고 관리자의 로그인 표로 서버에 직접 요청한다.
  const token = await tokenFor(ADMIN.email, ADMIN.password);
  expect(await writeMembers(token, PROJECT_A1, [...before, PEOPLE.maru.email])).toBe(403);
  expect(await writeMembers(token, PROJECT_B1, [...(await memberEmails(PROJECT_B1)), PEOPLE.seojin.email])).toBe(403);
  expect(await writeMembers(token, PROJECT_A1, [...before, "nobody@nowhere.example.com"])).toBe(403);
  expect(await memberEmails(PROJECT_A1)).toEqual(before);
  // 같은 요청이라도 같은 고객사의 사람이면 통과한다(위의 403 이 요청 모양 탓이 아님을 본다). 끝나면 되돌린다.
  const a2 = await memberEmails(PROJECT_A2);
  expect(await writeMembers(token, PROJECT_A2, [...a2, PEOPLE.dohyun.email])).toBe(200);
  expect(await writeMembers(token, PROJECT_A2, a2)).toBe(200);
  expect(await memberEmails(PROJECT_A2)).toEqual(a2);
});

test("(러) 관리자가 아닌 사람에게 관리 주소는 없는 주소다. 관리 자료를 묻는 요청도 나가지 않는다", async ({ page, browser }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.seojin);
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");

  for (const path of ["/admin", `/admin/c/${CLIENT_A}`, `/admin/p/${PROJECT_A1}`, "/admin/p/doesNotExist00000000"]) {
    await page.goto(path);
    // 모르는 주소와 똑같이 「내 프로젝트」로 돌아간다.
    await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
    await expect(page).toHaveURL(/127\.0\.0\.1:5941\/$/);
    await expect(page.getByText("현황판 관리")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "고객사 추가" })).toHaveCount(0);
  }
  await net.settle();
  expect(adminDataRequests(net, PEOPLE.seojin.email)).toEqual([]);
  await net.expectNowhere(CLIENT_B_MARKERS);
  // 관리자 명단에 대해 물은 것은 자기 이메일의 자리뿐이고, 답은 비어 있다.
  expect(net.requests.some((r) => r.includes(`boardAdmins/${PEOPLE.seojin.email}`))).toBe(true);
  await net.expectNowhere([ADMIN.email]);
  expect(net.errors).toEqual([]);

  // 서버에 직접 물어도 관리 자료는 거절된다.
  const token = await tokenFor(PEOPLE.seojin.email, PEOPLE.seojin.password);
  expect(await readStatus(token, `boardClients/${CLIENT_A}`)).toBe(403);
  expect(await readStatus(token, `boardAdmins/${ADMIN.email}`)).toBe(403);
  expect(await readStatus(token, `boardPeople/${PEOPLE.dohyun.email}`)).toBe(403);
  expect(await writeMembers(token, PROJECT_A2, [PEOPLE.seojin.email, PEOPLE.dohyun.email])).toBe(403);

  // 등록되지 않은 사람, 로그인하지 않은 사람.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const onet = watch(other);
  await other.goto("/admin");
  await expect(h1(other)).toHaveText("로그인");
  await signIn(other, STRANGER, "/admin");
  await expect(h1(other)).toHaveText("연결된 프로젝트가 없습니다");
  await other.goto(`/admin/p/${PROJECT_A1}`);
  await expect(h1(other)).toHaveText("연결된 프로젝트가 없습니다");
  await onet.settle();
  expect(adminDataRequests(onet, STRANGER.email)).toEqual([]);
  // 주소에 직접 적은 번호 말고는 프로젝트 자료가 어디에도 없다.
  await onet.expectNowhere(ALL_PROJECT_MARKERS.filter((m) => m !== PROJECT_A1));
  await ctx.close();
});

test("(머) 관리자 명단에서 빼면 관리 화면이 사라진다. 인증하지 않은 관리자 이메일 계정은 관리자가 아니다", async ({ page, browser }) => {
  const second = { uid: "uid-second-admin", email: "second@studio.example", password: "studio-second-2026" };
  await createAccount(target, second);
  await addAdmin(target, "  Second@Studio.Example ");

  const net = watch(page);
  await adminSignIn(page, second);
  const token = await tokenFor(second.email, second.password);
  expect(await readStatus(token, `boardClients/${CLIENT_A}`)).toBe(200);

  await removeAdmin(target, second.email);
  // 같은 로그인 표로도 다음 요청부터 거절된다.
  expect(await readStatus(token, `boardClients/${CLIENT_A}`)).toBe(403);

  // 열려 있던 화면에서 다른 곳을 누르면 불러오지 못하고, 다시 불러오면 관리자가 아닌 사람의 화면이 된다.
  await page.getByRole("link", { name: "모퉁이빵집" }).click();
  await expect(h1(page)).toHaveText("지금은 내용을 불러올 수 없습니다");
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(h1(page)).toHaveText("연결된 프로젝트가 없습니다");
  for (const path of ["/admin", `/admin/c/${CLIENT_A}`, `/admin/p/${PROJECT_A1}`, `/p/${PROJECT_A1}`]) {
    await page.goto(path);
    await expect(h1(page)).toHaveText("연결된 프로젝트가 없습니다");
    await expect(page.getByText("현황판 관리")).toHaveCount(0);
  }
  await net.settle();

  // 명단에 있는 이메일로 가입만 하고 인증하지 않은 계정.
  await addAdmin(target, "pending@studio.example");
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const onet = watch(other);
  await signUp(other, { email: "pending@studio.example", password: NEW_PASSWORD });
  await other.goto("/admin");
  await expect(h1(other)).toHaveText("이메일 인증");
  await onet.settle();
  expect(adminDataRequests(onet, "pending@studio.example")).toEqual([]);
  const pending = await tokenFor("pending@studio.example", NEW_PASSWORD);
  expect(await readStatus(pending, `boardClients/${CLIENT_A}`)).toBe(403);
  expect(await readStatus(pending, "boardAdmins/pending@studio.example")).toBe(403);
  // 인증을 마치면 그때부터 관리자다.
  await other.goto(await verifyLinkFor("pending@studio.example"));
  await expect(h1(other)).toHaveText("이메일 인증이 완료되었습니다");
  await signIn(other, { email: "pending@studio.example", password: NEW_PASSWORD });
  await expect(h1(other)).toHaveText("고객사");
  await removeAdmin(target, "pending@studio.example");
  await ctx.close();
});

test("(버) 관리자는 어느 프로젝트든 고객이 보는 화면 그대로 열어 본다. 아무것도 쓰지 않는다", async ({ page }) => {
  const net = watch(page);
  await adminSignIn(page);
  await page.getByRole("link", { name: "모퉁이빵집" }).click();
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
  // 중지한 사람은 표에 「중지」로 보인다.
  await expect(page.locator(`tr[data-email="${PEOPLE.former.email}"]`)).toContainText("중지");

  await page.getByRole("link", { name: "고객 화면 보기" }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT_A1}$`));
  await expect(h1(page)).toHaveText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
  await boardReady(page);
  await expect(page.getByText("고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.")).toHaveCount(1 + 1);
  await expect(page.getByText("고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.").filter({ visible: true })).toHaveCount(1);
  await net.settle();
  // 읽기만 했다: 쓰기 요청(commit)이 하나도 없다.
  expect(net.requests.filter((r) => r.includes(":commit") || r.includes(":batchWrite"))).toEqual([]);

  await page.getByRole("link", { name: "관리 화면으로" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/p/${PROJECT_A1}$`));
  await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");

  // 없는 주소
  await page.goto("/admin/p/doesNotExist00000000");
  await expect(h1(page)).toHaveText("찾을 수 없습니다");
  await page.goto("/admin/c/no-such-client");
  await expect(h1(page)).toHaveText("찾을 수 없습니다");
  await page.getByRole("link", { name: "고객사 목록으로" }).click();
  await expect(h1(page)).toHaveText("고객사");
  await page.goto("/somewhere-else");
  await expect(page).toHaveURL(/\/admin$/);
  expect(net.errors).toEqual([]);
});

for (const width of [320, 390, 768, 1280]) {
  test(`(서) 폭 ${width}: 관리 화면이 가로로 넘치지 않고, 채운 버튼은 화면에 하나까지`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const net = watch(page);
    await adminSignIn(page);
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.getByRole("button", { name: "고객사 추가" }).click();
    await page.getByLabel("고객사 이름").fill("가".repeat(60));
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);

    await page.goto(`/admin/c/${CLIENT_A}`);
    await expect(h1(page)).toHaveText("모퉁이빵집");
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.getByRole("button", { name: "사람 추가" }).click();
    await page.getByLabel("이메일").fill(`${"long.name.".repeat(8)}@motungi.example.com`);
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.locator(`tr[data-email="${PEOPLE.seojin.email}"]`).getByRole("button", { name: "중지" }).click();
    await expect(page.getByRole("group", { name: "중지" })).toBeVisible();
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    // 지우기: 사람 줄의 확인, 맨 아래 「고객사 지우기」(프로젝트와 사람이 남아 있어 지울 수 없다는 안내).
    await page.locator(`tr[data-email="${PEOPLE.seojin.email}"]`).getByRole("button", { name: "지우기" }).click();
    await expect(page.getByRole("group", { name: "지우기", exact: true })).toContainText("배정된 프로젝트 2개에서도 빠지고");
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.getByRole("button", { name: "고객사 지우기" }).click();
    await expect(page.getByRole("group", { name: "고객사 지우기" })).toContainText("남아 있어 지울 수 없습니다");
    await expect(page.getByRole("group", { name: "지우기", exact: true })).toHaveCount(0);
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);

    await page.goto(`/admin/p/${PROJECT_A1}`);
    await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.getByRole("button", { name: "사람 배정" }).click();
    await page.getByLabel("배정할 사람").selectOption("new");
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await page.locator(`tr[data-email="${PEOPLE.seojin.email}"]`).getByRole("button", { name: "배정 해제" }).click();
    await expect(page.getByRole("group", { name: "배정 해제" })).toBeVisible();
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    // 맨 아래 「프로젝트 지우기」: 함께 지워질 것을 센 뒤에야 지우는 버튼이 눌린다.
    await page.getByRole("button", { name: "프로젝트 지우기" }).click();
    const ask = page.getByRole("group", { name: "프로젝트 지우기" });
    await expect(ask).toContainText("항목 17개 · 그림과 파일 17개");
    await expect(ask.getByRole("button", { name: "프로젝트 지우기" })).toBeEnabled();
    await expectNoSideScroll(page);
    await expectOnePrimaryAtMost(page);
    await ask.getByRole("button", { name: "취소" }).click();

    await net.settle();
    expect(net.errors).toEqual([]);
  });
}
