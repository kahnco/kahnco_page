import { expect, test, type Page } from "./test.ts";
import { patchDocument, readTarget } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { signIn, trackRequests, waitForQuiet, watch } from "./helpers.ts";

// 고객이 「진행해 주실 절차」의 단계에서 바로 글 · 「다 했습니다」를 보내고, 같은 프로젝트의 사람과 관리자가 본다.
// 씨앗(모퉁이빵집)의 절차를 바꿔 둔다: D-U-N-S(글 9자리 + 다 했습니다), 회사 메일(글 이메일), 끝난 「가게 사진」(다 했습니다).

const target = readTarget();

const GUIDE = [
  { title: "가게 사진", done: true, body: "가게 앞모습을 찍어 주십시오.", submit: [{ kind: "done", key: "photos-done" }] },
  {
    title: "D-U-N-S 번호 신청",
    body: "애플 개발자 등록에 필요한 번호입니다.",
    submit: [
      { kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" },
      { kind: "done", key: "duns-done", label: "신청했습니다", hint: "신청한 날짜나 받은 메일 제목" },
    ],
  },
  { title: "회사 메일", body: "앱 심사 연락을 받을 메일을 알려 주십시오.", submit: [{ kind: "text", key: "mail", label: "회사 메일", example: "dev@company.com", format: "email" }] },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
  await patchDocument(target, `boardProjects/${PROJECT_A1}`, { guide: GUIDE, submitKeys: ["photos-done", "duns", "duns-done", "mail"] });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

const step = (page: Page, title: string) => page.locator("#guide > ol > li").filter({ has: page.locator("h4", { hasText: title }) });

test("D-U-N-S 번호: 형식이 틀리면 알리고, 맞으면 보내 주신 내용에 쌓인다. 같은 프로젝트의 다른 고객도 본다", async ({ page, browser }) => {
  const net = watch(page);
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const duns = step(page, "D-U-N-S 번호 신청");
  const box = duns.getByLabel("D-U-N-S 번호");
  await expect(box).toHaveAttribute("placeholder", "예: 123456789");
  await expect(duns.locator('form[data-key="duns"] .sbh')).toContainText("비밀번호나 카드 번호는 적지 마세요");
  await expect(duns.locator(".chk")).toHaveCount(0);

  await box.fill("12345678");
  await duns.locator('form[data-key="duns"]').getByRole("button", { name: "보내기" }).click();
  await expect(duns.locator('form[data-key="duns"] .sbe')).toHaveText("D-U-N-S 번호는 숫자 9자리입니다. 예: 123456789");
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expect(duns.locator(".sent-l")).toHaveCount(0);

  await box.fill("12-345-6789");
  await box.press("Enter");
  await expect(duns.locator('form[data-key="duns"] .sbs')).toHaveText("보냈습니다. 확인하고 알려 드리겠습니다.");
  await expect(box).toHaveValue("");
  await expect(duns.locator(".sent-l h5")).toHaveText("보내 주신 내용 1건");
  await expect(duns.locator(".sent-l .sv")).toHaveText("D-U-N-S 번호 · 123456789");
  await expect(duns.locator(".sent-l .fw")).toHaveText(/^한도현 · \d+월 \d+일 \d\d:\d\d$/);
  await expect(duns.locator(".chk")).toHaveText("보내 주셨습니다 · 확인 중");
  // 다시 보내면 새 줄로 쌓인다(새것이 위).
  await box.fill("987654321");
  await box.press("Enter");
  await expect(duns.locator(".sent-l .sv")).toHaveText(["D-U-N-S 번호 · 987654321", "D-U-N-S 번호 · 123456789"]);
  await net.settle();
  expect(net.errors).toEqual([]);

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await signIn(p2, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  await expect(step(p2, "D-U-N-S 번호 신청").locator(".sent-l .sv")).toHaveText(["D-U-N-S 번호 · 987654321", "D-U-N-S 번호 · 123456789"]);
  await other.close();
});

test("카드 번호처럼 보이는 숫자 · 비밀번호 낱말 · 이메일이 아닌 것은 보내기 전에 막는다", async ({ page }) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/submissions")) posts += 1;
  });
  const mail = step(page, "회사 메일");
  const box = mail.getByLabel("회사 메일");
  const err = mail.locator(".sbe");
  await box.fill("4111 1111 1111 1111");
  await box.press("Enter");
  await expect(err).toHaveText("카드 번호 · 계좌 · 주민번호처럼 보이는 긴 숫자는 보낼 수 없습니다. 이런 정보는 받지 않습니다.");
  await box.fill("비밀번호 abcd1234");
  await box.press("Enter");
  await expect(err).toHaveText("비밀번호는 여기에 적지 마세요. 비밀번호는 받지 않습니다.");
  await box.fill("dev@archcare");
  await box.press("Enter");
  await expect(err).toHaveText("이메일 주소 모양이 아닙니다. 예: name@company.com");
  // 다 했습니다의 메모도 같이 막는다.
  const done = step(page, "D-U-N-S 번호 신청").locator('form[data-key="duns-done"]');
  await done.getByLabel(/메모/).fill("카드 5500-0000-0000-0004 로 결제");
  await done.getByRole("button", { name: "신청했습니다" }).click();
  await expect(done.locator(".sbe")).toHaveText(/^카드 번호/);
  expect(posts).toBe(0);
  await expect(page.locator(".sent-l")).toHaveCount(0);

  await box.fill("Dev@Archcare.co.kr");
  await box.press("Enter");
  await expect(mail.locator(".sent-l .sv")).toHaveText("회사 메일 · dev@archcare.co.kr");
});

test("다 했습니다: 메모와 함께 보내도 단계는 끝남으로 바뀌지 않고 「확인 중」이 붙는다", async ({ page }) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const duns = step(page, "D-U-N-S 번호 신청");
  const done = duns.locator('form[data-key="duns-done"]');
  await expect(done.getByLabel(/메모/)).toHaveAttribute("placeholder", "신청한 날짜나 받은 메일 제목");
  await done.getByRole("button", { name: "신청했습니다" }).click();
  await expect(done.locator(".sbs")).toHaveText("알려 주셔서 감사합니다. 확인하고 이 단계를 끝냄으로 바꾸겠습니다.");
  await done.getByLabel(/메모/).fill("12월 20일 신청");
  await done.getByRole("button", { name: "신청했습니다" }).click();
  await expect(duns.locator(".sent-l .sv")).toHaveText(["신청했습니다 · 12월 20일 신청", "신청했습니다"]);
  await expect(duns.locator(".chk")).toHaveText("보내 주셨습니다 · 확인 중");
  // 단계는 그대로 남은 단계(「지금」)다.
  await expect(duns.locator("details")).toHaveClass(/cur/);
  await expect(page.locator("#guide .blkh .cnt")).toHaveText("1 / 3");
  // 다시 열어도 남아 있다.
  await page.reload();
  await expect(step(page, "D-U-N-S 번호 신청").locator(".sent-l li")).toHaveCount(2);
});

test("관리자 미리보기: 칸이 같은 자리에 보이지만 누를 수 없고, 받은 것이 없으면 그렇게 알린다", async ({ page, browser }) => {
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  const box = step(page, "D-U-N-S 번호 신청").getByLabel("D-U-N-S 번호");
  await box.fill("123456789");
  await box.press("Enter");
  await expect(step(page, "D-U-N-S 번호 신청").locator(".sent-l li")).toHaveCount(1);

  const admin = await browser.newContext();
  const ap = await admin.newPage();
  await signIn(ap, ADMIN, `/p/${PROJECT_A1}`);
  const duns = step(ap, "D-U-N-S 번호 신청");
  await expect(duns.locator(".subp")).toHaveText("고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.");
  await expect(duns.getByLabel("D-U-N-S 번호")).toBeDisabled();
  await expect(duns.getByRole("button", { name: "보내기" })).toBeDisabled();
  await expect(duns.getByRole("button", { name: "신청했습니다" })).toBeDisabled();
  await expect(duns.locator(".sent-l .sv")).toHaveText("D-U-N-S 번호 · 123456789");
  await expect(duns.locator(".subn")).toHaveCount(0);
  const mail = step(ap, "회사 메일");
  await expect(mail.getByLabel("회사 메일")).toBeDisabled();
  await expect(mail.locator(".subn")).toHaveText("아직 받은 것이 없습니다.");
  await admin.close();
});
