import { expect, test, type Page } from "./test.ts";
import { patchDocument, readTarget } from "../scripts/emulator.ts";
import { PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, openLog, openRow, paneOf, rowOf, signIn, trackRequests, waitForQuiet, watch } from "./helpers.ts";

// 고객이 절차의 칸에 글을 보내고, 같은 프로젝트의 사람이 본다. 묶음(tasks)이 없는 예전 판에서도 단계마다 한 줄로 보인다.

const target = readTarget();
const GUIDE = [
  { title: "가게 사진", done: true, body: "가게 앞모습을 찍어 주십시오.", submit: [{ kind: "done", key: "photos-done" }] },
  { title: "번호 신청", body: "등록에 필요한 번호입니다.", submit: [{ kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" }] },
  { title: "회사 메일", body: "메일을 알려 주십시오.", submit: [{ kind: "text", key: "mail", label: "회사 메일", example: "dev@company.com", format: "email" }] },
  { title: "초대", body: "초대해 주십시오.", submit: [{ kind: "done", key: "invite", label: "초대했습니다", hint: "초대한 곳" }] },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
  await patchDocument(target, `boardProjects/${PROJECT_A1}`, { guide: GUIDE, submitKeys: ["photos-done", "duns", "mail", "invite"] });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

const open = async (page: Page, title: string, who: { email: string; password: string } = PEOPLE.dohyun) => {
  await signIn(page, who, `/p/${PROJECT_A1}`);
  await boardReady(page);
  await openRow(page, title);
};
const send = (page: Page) => paneOf(page).getByRole("button", { name: "보내기" });

test("번호: 모양이 맞아야 보내기가 켜지고, 보내면 다음 줄이 열린다. 다시 보낼 수 있고, 다른 고객도 본다", async ({ page, browser }) => {
  const net = watch(page);
  await open(page, "번호 신청");
  // 판에서 끝낸 단계는 줄이 없다.
  await expect(rowOf(page, "가게 사진")).toHaveCount(0);
  const box = paneOf(page).getByLabel("D-U-N-S 번호");
  await expect(box).toHaveAttribute("placeholder", "9자리 숫자");
  await expect(send(page)).toBeDisabled();
  await box.fill("12345678");
  await expect(send(page)).toBeDisabled();
  await box.blur();
  await expect(paneOf(page).getByRole("alert")).toHaveText("D-U-N-S 번호는 숫자 9자리입니다. 예: 123456789");
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await box.fill("12-345-6789");
  await box.press("Enter");
  await expect(paneOf(page).locator("h2")).toHaveText("회사 메일");
  await expect(paneOf(page).locator(".note")).toHaveText("번호 신청 잘 받았습니다.");
  await expect(rowOf(page, "번호 신청")).toHaveClass("row sent");

  // 잘못 보냈으면 다시 보낸다. 새것이 지금 것이고 예전 것은 끝난 일에 남는다.
  await openRow(page, "번호 신청");
  await expect(paneOf(page).locator(".got")).toHaveText(/^\d+월 \d+일 보내신 것: 123456789$/);
  await box.fill("987654321");
  await box.press("Enter");
  await expect(paneOf(page).locator("h2")).toHaveText("회사 메일");
  const log = await openLog(page);
  await expect(log.locator("li", { hasText: "D-U-N-S 번호" })).toHaveText([/987654321$/, /123456789$/]);
  await net.settle();
  expect(net.errors).toEqual([]);

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await open(p2, "번호 신청", PEOPLE.seojin);
  await expect(paneOf(p2).locator(".got")).toHaveText(/한도현 님이 보낸 것: 987654321$/);
  await other.close();
});

test("카드 번호처럼 보이는 숫자 · 비밀번호 낱말 · 이메일이 아닌 것은 보내기 전에 막는다", async ({ page }) => {
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes(":commit") && (r.postData() ?? "").includes("/submissions/")) posts += 1;
  });
  await open(page, "회사 메일");
  const box = paneOf(page).getByLabel("회사 메일");
  const alert = paneOf(page).getByRole("alert");
  await box.fill("4111 1111 1111 1111");
  await expect(alert).toHaveText("카드 번호 · 계좌 · 주민번호처럼 보이는 긴 숫자는 보낼 수 없습니다. 이런 정보는 받지 않습니다.");
  await box.press("Enter");
  await box.fill("비밀번호 abcd1234");
  await expect(alert).toHaveText("비밀번호는 여기에 적지 마세요. 비밀번호는 받지 않습니다.");
  await box.press("Enter");
  await box.fill("dev@archcare");
  await box.press("Enter");
  await box.blur();
  await expect(alert).toHaveText("이메일 주소 모양이 아닙니다. 예: name@company.com");
  // 「다 했습니다」의 메모도 같이 막는다.
  await rowOf(page, "초대").click();
  await paneOf(page).getByLabel("메모").fill("카드 5500-0000-0000-0004 로 결제");
  await expect(paneOf(page).getByRole("button", { name: "초대했습니다" })).toBeDisabled();
  await expect(paneOf(page).getByRole("alert")).toHaveText(/^카드 번호/);
  expect(posts).toBe(0);

  await rowOf(page, "회사 메일").click();
  await box.fill("Dev@Archcare.co.kr");
  await send(page).click();
  await expect(rowOf(page, "회사 메일")).toHaveClass("row sent");
  await openRow(page, "회사 메일");
  await expect(paneOf(page).locator(".got")).toHaveText(/dev@archcare\.co\.kr$/);
  expect(posts).toBe(1);
});

test("보내지 못하면 알리고 적은 것은 그대로 둔다", async ({ page }) => {
  await open(page, "초대");
  await paneOf(page).getByLabel("메모").fill("애플 · 구글");
  await patchDocument(target, `boardPeople/${PEOPLE.dohyun.email}`, { active: false });
  await paneOf(page).getByRole("button", { name: "초대했습니다" }).click();
  await expect(paneOf(page).getByRole("alert")).toBeVisible();
  await expect(paneOf(page).getByLabel("메모")).toHaveValue("애플 · 구글");
  await expect(rowOf(page, "초대")).toHaveClass("row");
  await patchDocument(target, `boardPeople/${PEOPLE.dohyun.email}`, { active: true });
  await paneOf(page).getByRole("button", { name: "초대했습니다" }).click();
  await expect(rowOf(page, "초대")).toHaveClass("row sent");
});
