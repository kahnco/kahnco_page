import { expect, test } from "./test.ts";
import {
  CLIENT_B_MARKERS,
  NOBODY_EMAIL,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  STRANGER,
} from "../scripts/fixtures.ts";
import { ALL_PROJECT_MARKERS, passwordBox, signIn, watch, unfoldBoard } from "./helpers.ts";

test("(가) 고객 A 의 사람은 A 의 프로젝트 둘만 본다. B 의 것은 화면에도 응답에도 없다", async ({ page }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.seojin);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
  await expect(page.getByText("모퉁이빵집 · 2개")).toBeVisible();

  const rows = page.locator("ol.list > li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole("heading")).toHaveText("모퉁이빵집 예약 주문 앱");
  await expect(rows.nth(0)).toContainText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
  await expect(rows.nth(0)).toContainText("확인해 주실 것 2건");
  await expect(rows.nth(0)).toContainText("6주 가운데 3주차");
  await expect(rows.nth(1).getByRole("heading")).toHaveText("모퉁이빵집 소개 홈페이지");
  await expect(rows.nth(1)).toContainText("끝난 프로젝트입니다");
  await expect(rows.nth(1)).toContainText("10월 23일에 넘겨 드렸습니다");
  await expect(rows.nth(0).getByRole("link")).toHaveAttribute("href", `/p/${PROJECT_A1}`);
  await expect(rows.nth(1).getByRole("link")).toHaveAttribute("href", `/p/${PROJECT_A2}`);
  await expect(page.getByText(`${PEOPLE.seojin.email} 로 로그인했습니다. 다른 분은 이 목록을 볼 수 없습니다.`)).toBeVisible();

  await net.expectNowhere(CLIENT_B_MARKERS);

  // 응답을 제대로 모으고 있는지: A 의 프로젝트 번호는 응답 안에 있어야 한다.
  expect(net.responses.some((r) => r.includes(PROJECT_A1))).toBe(true);

  // 목록 질의는 조건 두 개를 모두 달고 나갔다.
  const queries = net.requests.filter((r) => r.includes(":runQuery"));
  const listQueries = queries.filter((r) => r.includes('"collectionId":"boardProjects"'));
  expect(listQueries).toHaveLength(1);
  // 그 밖의 질의는 건수를 다시 세는 둘뿐이다: 건수가 남은 진행 중 프로젝트(A1)의 질문과 답. 끝난 프로젝트(A2)는 묻지 않는다.
  const others = queries.filter((r) => !listQueries.includes(r));
  expect(others.map((r) => r.split("\n")[0].split("/documents/")[1].split("?")[0]).sort()).toEqual([`boardProjects/${PROJECT_A1}:runQuery`, `boardProjects/${PROJECT_A1}:runQuery`]);
  expect(others.map((r) => JSON.parse(r.split("\n")[1]).structuredQuery.from[0].collectionId).sort()).toEqual(["answers", "items"]);
  const body = JSON.parse(listQueries[0].split("\n")[1]);
  const filters = body.structuredQuery.where.compositeFilter.filters.map(
    (f: { fieldFilter: { field: { fieldPath: string }; op: string; value: { stringValue: string } } }) =>
      `${f.fieldFilter.field.fieldPath} ${f.fieldFilter.op} ${f.fieldFilter.value.stringValue}`,
  );
  expect(filters.sort()).toEqual(
    [`clientId EQUAL ${PEOPLE.seojin.clientId}`, `memberEmails ARRAY_CONTAINS ${PEOPLE.seojin.email}`].sort(),
  );

  expect(net.errors).toEqual([]);
});

test("(가-2) 목록에서 프로젝트를 누르면 현황판 첫 화면이 실제 자료로 나온다", async ({ page }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.seojin);
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();

  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
  await expect(page.getByText("6주 가운데 3주차")).toBeVisible();
  await expect(page.locator("#you .blkh")).toHaveText(["결정해 주실 사항 2개 답 기다림", "진행해 주실 절차 1 / 3"]);
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await expect(page.locator(".reel .cell h4")).toHaveText([
    "장바구니 수량 버튼고치기 전 · 후",
    "간편 로그인",
    "시간 고르기",
    "주문 내역",
    "다 팔린 빵 표시",
  ]);
  await expect(page.locator("#ask h4")).toHaveText([
    "받으러 오는 시간을 몇 분 간격으로 고르게 할까요?",
    "다 팔린 빵은 목록에서 어떻게 보여 드릴까요?",
  ]);
  // 여러 개일 때는 목록으로 돌아가는 글자가 있다.
  await page.getByRole("link", { name: "내 프로젝트 목록으로" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");

  await net.expectNowhere(CLIENT_B_MARKERS);
  expect(net.errors).toEqual([]);
});

test("(나) 프로젝트가 하나뿐이면 목록 없이 바로 그 현황판이 열린다", async ({ page }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.maru);

  await expect(page).toHaveURL(`/p/${PROJECT_B1}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("지금은 책 예약 화면을 만들고 있습니다");
  await expect(page.locator(".hero .pjn")).toHaveText("느루서점 예약 앱 · 느루서점");
  await expect(page.getByRole("link", { name: "내 프로젝트 목록으로" })).toHaveCount(0);
  await expect(page.getByText("맡기신 프로젝트입니다")).toHaveCount(0);
  // 하실 일이 없으면 「고객님께서 해 주실 일」은 한 줄이다.
  await expect(page.locator("#you")).toHaveText("지금은 해 주실 일이 없습니다");
  await expect(page.locator("#ask")).toHaveCount(0);

  // 고객 B 에게는 고객 A 의 것이 없다.
  await net.expectNowhere([PROJECT_A1, PROJECT_A2, "모퉁이빵집", PEOPLE.seojin.email]);
  expect(net.errors).toEqual([]);
});

test("(다) 틀린 비밀번호와 없는 이메일은 똑같은 한 문장을 본다", async ({ page }) => {
  const seen: string[] = [];
  for (const who of [
    { email: PEOPLE.seojin.email, password: "wrong-password-000" },
    { email: NOBODY_EMAIL, password: "wrong-password-000" },
    { email: PEOPLE.former.email, password: "wrong-password-000" },
  ]) {
    await signIn(page, who);
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    seen.push(await page.locator("main").innerText());
    await expect(passwordBox(page)).toHaveValue("");
  }
  expect(seen[0]).toContain("이메일 또는 비밀번호가 올바르지 않습니다.");
  expect(seen[1]).toBe(seen[0]);
  expect(seen[2]).toBe(seen[0]);
});

for (const [label, who] of [
  ["(다-2) 가입하고 인증도 마쳤지만 등록되지 않은 사람", STRANGER],
  ["(라) 등록은 됐지만 꺼 둔 사람", PEOPLE.former],
] as const) {
  test(`${label}은 「연결된 프로젝트가 없습니다」만 보고 프로젝트 자료는 하나도 받지 못한다`, async ({ page }) => {
    const net = watch(page);
    await signIn(page, who);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
    await expect(page.locator("main")).toContainText(who.email);
    await net.expectNowhere(ALL_PROJECT_MARKERS);
    // 목록을 묻지도 않는다.
    expect(net.requests.filter((r) => r.includes(":runQuery"))).toHaveLength(0);

    // 주소로 직접 가도 같다.
    await page.goto(`/p/${PROJECT_A1}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("연결된 프로젝트가 없습니다");
    await net.expectNowhere(ALL_PROJECT_MARKERS.filter((m) => m !== PROJECT_A1));

    // 화면에 있는 것은 안내 한 줄과 로그아웃뿐이다.
    await expect(page.locator("main")).toContainText("프로젝트를 시작할 때 알려 주신 이메일로 가입하셨는지 확인해 주세요.");
    await page.locator("main").getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
  });
}

test("(마) 로그아웃하면 로그인 화면으로 돌아가고, 뒤로 가도 아무것도 보이지 않는다", async ({ page }) => {
  await signIn(page, PEOPLE.seojin);
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
  await expect(page.getByText("로그아웃했습니다.")).toBeVisible();
  await expect(page).toHaveURL("/login");

  const projectWords = ["모퉁이빵집", "예약 시간을 고르는", "확인해 주실 것", "윤서진"];
  const expectNothing = async () => {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("로그인");
    const text = await page.locator("body").innerText();
    for (const w of projectWords) expect(text).not.toContain(w);
  };

  // 뒤로 가기: 로그인 전의 첫 화면으로 돌아갈 뿐, 현황판은 다시 나오지 않는다.
  await page.goBack();
  await expectNothing();
  await page.goForward();
  await expectNothing();
  await page.goto(`/p/${PROJECT_A1}`);
  await expectNothing();
  await page.reload();
  await expectNothing();
});

test("(바) 다른 고객의 프로젝트 주소를 직접 열면 「찾을 수 없습니다」이고 자료는 오지 않는다", async ({ page }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_B1}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
  const blocked = await page.locator("main").innerText();
  // 주소에 넣은 번호 말고는 B 의 것이 어디에도 없다.
  await net.expectNowhere(CLIENT_B_MARKERS.filter((m) => m !== PROJECT_B1));
  // 서버는 그 문서를 내어 주지 않았다.
  // 화면은 실제로 그 문서를 달라고 했고, 서버가 거절했다.
  expect(net.requests.some((r) => r.includes(":batchGet") && r.includes(PROJECT_B1))).toBe(true);
  const gets = net.responses.filter((r) => r.split("\n")[0].includes(":batchGet"));
  expect(gets[gets.length - 1]).toContain("PERMISSION_DENIED");

  // 없는 번호도 똑같은 화면이다. 「없음」과 「볼 수 없음」을 구분할 수 없다.
  await page.goto("/p/doesNotExist00000000");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
  expect(await page.locator("main").innerText()).toBe(blocked);

  await page.getByRole("link", { name: "내 프로젝트로" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("맡기신 프로젝트입니다");
});

test("(바-2) 같은 고객사라도 멤버가 아닌 프로젝트는 열리지 않는다", async ({ page }) => {
  // 한도현은 A 의 진행 중인 프로젝트만 본다. 끝난 프로젝트(A2)의 멤버가 아니다.
  const net = watch(page);
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A2}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("프로젝트를 찾을 수 없습니다");
  await net.expectNowhere(["모퉁이빵집 소개 홈페이지", "도메인 연결과 인수인계"]);
});
