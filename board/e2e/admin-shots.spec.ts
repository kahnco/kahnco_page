import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "./test.ts";
import { ADMIN, CLIENT_A, PEOPLE, PROJECT_A1, PROJECT_A2 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { signIn } from "./helpers.ts";
import { makeSheet, takeShot } from "./shot-helpers.ts";

// 돌아가는 관리 화면을 그림으로 남긴다. 평소 시험에서는 건너뛴다.
//   BOARD_ADMIN_SHOTS_DIR=/어딘가 yarn test:board:e2e
// 그림에 나오는 이메일은 전부 지어낸 것(씨앗 자료)이다.
const dir = process.env.BOARD_ADMIN_SHOTS_DIR;

test.skip(!dir, "BOARD_ADMIN_SHOTS_DIR 가 없으면 그림을 남기지 않는다");

test.beforeAll(async () => {
  if (dir) await seed();
});

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

async function openAssign(page: Page) {
  await page.goto(`/admin/p/${PROJECT_A1}`);
  await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
  await page.getByRole("button", { name: "사람 배정" }).click();
  await page.getByLabel("배정할 사람").selectOption("new");
}

test("관리 화면 그림", async ({ page, browser }) => {
  test.setTimeout(120_000);
  mkdirSync(dir!, { recursive: true });

  // 좁은 화면(390). 길어지는 화면은 아래까지 다 찍는다.
  await signIn(page, ADMIN);
  await expect(h1(page)).toHaveText("고객사");
  await takeShot(page, dir!, "admin-clients-390.png");

  await page.goto(`/admin/c/${CLIENT_A}`);
  await expect(h1(page)).toHaveText("모퉁이빵집");
  await takeShot(page, dir!, "admin-client-390.png", true);

  await page.goto(`/admin/p/${PROJECT_A1}`);
  await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
  await takeShot(page, dir!, "admin-project-390.png", true);

  await openAssign(page);
  await takeShot(page, dir!, "admin-assign-390.png", true);

  // 다른 고객사에 등록된 이메일을 적었을 때.
  await page.getByLabel("이메일").fill(PEOPLE.maru.email);
  await page.getByLabel("이름").fill("서마루");
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("배정할 수 없습니다");
  await takeShot(page, dir!, "admin-assign-refused-390.png", true);

  // 넓은 화면(1280)
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR" });
  const wp = await wide.newPage();
  await signIn(wp, ADMIN);
  await expect(h1(wp)).toHaveText("고객사");
  await takeShot(wp, dir!, "admin-clients-1280.png");
  await wp.goto(`/admin/c/${CLIENT_A}`);
  await expect(h1(wp)).toHaveText("모퉁이빵집");
  await takeShot(wp, dir!, "admin-client-1280.png");
  await wp.goto(`/admin/p/${PROJECT_A1}`);
  await expect(h1(wp)).toHaveText("모퉁이빵집 예약 주문 앱");
  await takeShot(wp, dir!, "admin-project-1280.png");
  await openAssign(wp);
  await takeShot(wp, dir!, "admin-assign-1280.png");
  await wide.close();

  await makeSheet(
    browser,
    dir!,
    "admin-flow-1280.png",
    [
      ["1. 고객사", "admin-clients-1280.png"],
      ["2. 고객사 한 곳", "admin-client-1280.png"],
      ["3. 프로젝트", "admin-project-1280.png"],
      ["4. 사람 배정", "admin-assign-1280.png"],
    ],
    1280,
    800,
  );
});

// 지우기 화면의 그림. 같은 환경 변수로 켠다. 파일 이름은 delete- 로 시작한다.
test("지우기 그림", async ({ browser }) => {
  test.setTimeout(180_000);
  mkdirSync(dir!, { recursive: true });

  for (const width of [390, 1280]) {
    // 폭마다 처음 상태에서 찍는다(앞 폭에서 지운 프로젝트가 다음 폭의 그림에 빠져 있지 않게).
    await seed();
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, locale: "ko-KR" });
    const page = await ctx.newPage();
    const shot = (name: string) => takeShot(page, dir!, `delete-${name}-${width}.png`, true);
    await signIn(page, ADMIN);
    await expect(h1(page)).toHaveText("고객사");

    // 1) 고객사 한 곳: 사람 줄의 「중지」「지우기」, 맨 아래 「고객사 지우기」
    await page.goto(`/admin/c/${CLIENT_A}`);
    await expect(h1(page)).toHaveText("모퉁이빵집");
    await shot("1-client");

    // 2) 사람 지우기 확인
    await page.locator(`tr[data-email="${PEOPLE.dohyun.email}"]`).getByRole("button", { name: "지우기" }).click();
    await expect(page.getByRole("group", { name: "지우기", exact: true })).toBeVisible();
    await shot("2-person-confirm");

    // 3) 고객사 지우기: 프로젝트와 사람이 남아 있어 지울 수 없다
    await page.getByRole("button", { name: "고객사 지우기" }).click();
    await expect(page.getByRole("group", { name: "고객사 지우기" })).toContainText("남아 있어 지울 수 없습니다");
    await shot("3-client-blocked");

    // 4) 프로젝트: 맨 아래 「프로젝트 지우기」
    await page.goto(`/admin/p/${PROJECT_A1}`);
    await expect(h1(page)).toHaveText("모퉁이빵집 예약 주문 앱");
    await shot("4-project");

    // 5) 프로젝트 지우기 확인(무엇이 함께 지워지는지)
    await page.getByRole("button", { name: "프로젝트 지우기" }).click();
    await expect(page.getByRole("group", { name: "프로젝트 지우기" })).toContainText("항목 17개");
    await shot("5-project-confirm");

    // 6) 지운 뒤: 고객사 화면으로 돌아와 있고 목록에 없다 (끝나면 씨앗을 다시 넣는다)
    await page.goto(`/admin/p/${PROJECT_A2}`);
    await expect(h1(page)).toHaveText("모퉁이빵집 소개 홈페이지");
    await page.getByRole("button", { name: "프로젝트 지우기" }).click();
    const ask = page.getByRole("group", { name: "프로젝트 지우기" });
    await expect(ask.getByRole("button", { name: "프로젝트 지우기" })).toBeEnabled();
    await ask.getByRole("button", { name: "프로젝트 지우기" }).click();
    await expect(h1(page)).toHaveText("모퉁이빵집");
    await shot("6-after-project-delete");

    // 7) 비어 있는 고객사 지우기 확인
    await page.goto("/admin");
    await page.getByRole("button", { name: "고객사 추가" }).click();
    await page.getByLabel("고객사 이름").fill(`달빛공방 ${width}`);
    await page.getByLabel("고객사 이름").press("Enter");
    await page.getByRole("link", { name: `달빛공방 ${width}` }).click();
    await expect(h1(page)).toHaveText(`달빛공방 ${width}`);
    await page.getByRole("button", { name: "고객사 지우기" }).click();
    await expect(page.getByRole("group", { name: "고객사 지우기" })).toContainText("남아 있는 프로젝트와 사람이 없습니다");
    await shot("7-client-confirm");
    await page.getByRole("group", { name: "고객사 지우기" }).getByRole("button", { name: "고객사 지우기" }).click();
    await expect(h1(page)).toHaveText("고객사");
    await shot("8-after-client-delete");
    await ctx.close();
  }
  await seed();
});
