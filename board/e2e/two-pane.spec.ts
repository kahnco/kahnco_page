import { expect, test, type Page } from "./test.ts";
import { listDocuments, patchDocument, readTarget, stringOf } from "../scripts/emulator.ts";
import { ADMIN, PEOPLE, PROJECT_A1 } from "../scripts/fixtures.ts";
import { seed } from "../scripts/seed.ts";
import { boardReady, expectNoSideScroll, openLog, openRow, paneOf, rowOf, signIn, tabOf, trackRequests, waitForQuiet, watch } from "./helpers.ts";

// 「보내 주실 것」 카드(12-24 시안 「A」): 판의 tasks 로 묶은 줄, 앞 단계를 기다리는 줄, 여러 단계를 차례로 받는 줄,
// 모양(넓은 화면은 왼쪽 목록 · 오른쪽 하나, 휴대폰은 그 줄 바로 아래), 글자 대비.
// 씨앗(모퉁이빵집)의 절차를 바꾸고 묶음을 붙여 둔다.

const target = readTarget();
const A1 = `boardProjects/${PROJECT_A1}`;
const PATH = `/p/${PROJECT_A1}`;
const THIS_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const GUIDE = [
  {
    title: "번호 절차",
    body: "국제 기업 번호입니다.",
    submit: [
      { kind: "text", key: "duns", label: "D-U-N-S 번호", example: "123456789", format: "duns" },
      { kind: "done", key: "duns-done", label: "신청했습니다" },
    ],
  },
  { title: "애플 계정", body: "조직으로 가입합니다.", submit: [{ kind: "done", key: "apple", label: "신청했습니다", hint: "신청한 날짜" }] },
  { title: "구글 계정", body: "조직 계정입니다.", submit: [{ kind: "done", key: "google" }] },
  { title: "묶음에 없는 자료", body: "파일로 주십시오.", submit: [{ kind: "file", key: "docs" }] },
];
const TASKS = [
  { title: "시간 간격", due: THIS_DAY, parts: ["ask-slot"] },
  { title: "D-U-N-S 번호", due: "되도록 빨리", parts: ["duns"], link: { label: "번호가 없어요", url: "https://example.com/duns", done: "duns-done" } },
  { title: "앱 스토어 계정", parts: ["apple", "google"], after: { part: "duns", label: "D-U-N-S 다음" }, body: "번호가 나오면 하실 일입니다." },
];

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await context.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "바깥" }));
  await seed();
  await patchDocument(target, A1, { guide: GUIDE, tasks: TASKS, tasksNote: "서버 계정은 먼저 연락드립니다.", submitKeys: ["duns", "duns-done", "apple", "google"], uploadKeys: ["docs"] });
});
test.afterEach(async ({ context }) => {
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

const open = async (page: Page, who: { email: string; password: string } = PEOPLE.dohyun) => {
  await signIn(page, who, PATH);
  await boardReady(page);
};
const submissions = async () => (await listDocuments(target, `${A1}/submissions`)).map((d) => `${stringOf(d.fields.stepKey)} ${stringOf(d.fields.kind)} ${stringOf(d.fields.value)}`).sort();

test("줄은 판에 묶은 차례대로, 묶지 않은 것은 그 뒤에. 첫 줄이 열려 있고 기한이 된 줄만 색 배지", async ({ page }) => {
  await open(page);
  await expect(page.locator(".row")).toHaveText(["시간 간격오늘까지", "D-U-N-S 번호되도록 빨리", "앱 스토어 계정D-U-N-S 다음", "다 팔린 빵 표시11월 24일(화)까지", "묶음에 없는 자료"]);
  await expect(page.locator(".today")).toHaveText("오늘까지");
  await expect(page.locator('.row[aria-expanded="true"]')).toHaveCount(1);
  await expect(paneOf(page).locator("h2")).toHaveText("시간 간격");
  await expect(page.locator(".contact")).toHaveText("서버 계정은 먼저 연락드립니다.");
  // 아이콘은 없다.
  await expect(page.locator("svg")).toHaveCount(0);
  // 다른 줄을 보고 와도 적던 것이 남는다(키보드로).
  await paneOf(page).getByLabel("의견").fill("적던 글");
  await rowOf(page, "다 팔린 빵 표시").focus();
  await page.keyboard.press("Enter");
  await expect(paneOf(page).locator("h2")).toHaveText("다 팔린 빵 표시");
  await rowOf(page, "시간 간격").click();
  await expect(paneOf(page).getByLabel("의견")).toHaveValue("적던 글");
});

test("번호가 없으면 링크 → 조용한 「신청했습니다」. 번호를 받아야 앱 스토어 계정이 풀리고, 그 안에서 하나씩 차례로 나온다", async ({ page, context }) => {
  const net = watch(page);
  await open(page);
  const store = rowOf(page, "앱 스토어 계정");
  await store.click();
  await expect(paneOf(page)).toHaveText("앱 스토어 계정번호가 나오면 하실 일입니다.");
  await expect(paneOf(page).locator("input, button")).toHaveCount(0);

  const duns = rowOf(page, "D-U-N-S 번호");
  await duns.click();
  await expect(paneOf(page).getByRole("button", { name: "신청했습니다" })).toHaveCount(0);
  const [out] = await Promise.all([context.waitForEvent("page"), paneOf(page).getByRole("link", { name: "번호가 없어요" }).click()]);
  await expect(out).toHaveURL("https://example.com/duns");
  await out.close();
  expect(await submissions()).toEqual([]);
  await paneOf(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(duns).toContainText("기다리는 중");
  await expect(store).toContainText("D-U-N-S 다음");
  await expect(paneOf(page).locator("h2")).not.toHaveText(/D-U-N-S|앱 스토어/);
  await duns.click();
  await expect(paneOf(page)).toContainText("신청했습니다 · 알려 주셨습니다");

  await paneOf(page).getByLabel("D-U-N-S 번호").fill("123456789");
  await paneOf(page).getByLabel("D-U-N-S 번호").press("Enter");
  await expect(paneOf(page).locator("h2")).toHaveText("앱 스토어 계정");
  await expect(paneOf(page).locator(".note")).toHaveText("D-U-N-S 번호 잘 받았습니다.");
  await expect(paneOf(page).locator(".note")).toBeFocused();
  await expect(duns).toHaveClass("row sent");
  await expect(paneOf(page).locator("h3")).toHaveText(["애플 계정"]);
  await expect(paneOf(page)).not.toContainText("번호가 나오면 하실 일입니다.");
  await paneOf(page).getByLabel("메모").fill("12월 20일");
  await paneOf(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(paneOf(page).locator("h3")).toHaveText(["애플 계정", "구글 계정"]);
  await expect(paneOf(page).locator(".got")).toContainText("신청했습니다 · 12월 20일");
  await paneOf(page).getByRole("button", { name: "다 했습니다" }).click();
  await expect(store).toHaveClass("row sent");
  expect(await submissions()).toEqual(["apple done ", "duns text 123456789", "duns-done done ", "google done "]);
  await net.settle();
  expect(net.errors).toEqual([]);

  // 새로 고쳐도 그대로이고, 끝난 일에 모두 보인다.
  await page.reload();
  await expect(page.locator(".row.sent")).toHaveText(["D-U-N-S 번호", "앱 스토어 계정"]);
  const log = await openLog(page);
  for (const t of ["구글 계정: 다 했습니다", "애플 계정: 신청했습니다 · 12월 20일", "D-U-N-S 번호: 123456789", "번호 절차: 신청했습니다", "장바구니 수량 버튼을 키웠습니다"]) await expect(log).toContainText(t);
});

test("관리자 미리보기: 같은 화면에서 칸만 흐리다. 안내는 열린 줄에 한 번", async ({ page }) => {
  const net = watch(page);
  await open(page, ADMIN);
  await expect(page.locator(".row")).toHaveCount(5);
  for (const title of ["시간 간격", "D-U-N-S 번호", "묶음에 없는 자료"]) {
    await openRow(page, title);
    await expect(paneOf(page).getByText("고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.")).toHaveCount(1);
    for (const el of await paneOf(page).locator("input:not([hidden]), textarea, .go").all()) await expect(el).toBeDisabled();
  }
  await net.settle();
  expect(net.requests.filter((r) => r.includes(":commit"))).toEqual([]);
});

test("보내 주실 것 · 보내신 것: 숫자는 보이는 줄 수, 다 보낸 줄만 옮겨 간다. 오가도 적던 글이 남고, 넓으면 첫 줄이 · 휴대폰은 접힌 채로 열린다", async ({ page }) => {
  const net = watch(page);
  const seen = page.locator(".row:visible > span:first-child");
  const [todo, sent] = [tabOf(page, "보내 주실 것"), tabOf(page, "보내신 것")];
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  // 보내신 것이 없으면 제목만.
  await expect(page.locator(".todo-h")).toHaveText("보내 주실 것");
  await expect(page.locator(".todo-h button")).toHaveCount(0);

  await openRow(page, "D-U-N-S 번호");
  await paneOf(page).getByLabel("D-U-N-S 번호").fill("123456789");
  await paneOf(page).getByRole("button", { name: "보내기" }).click();
  await expect(paneOf(page).locator(".note")).toHaveText("D-U-N-S 번호 잘 받았습니다.");
  await expect(page.locator(".todo-h button")).toHaveText(["보내 주실 것 4", "보내신 것 1"]);
  await expect(seen).toHaveText(["시간 간격", "앱 스토어 계정", "다 팔린 빵 표시", "묶음에 없는 자료"]);
  // 묶은 줄은 하나만 보내면 남는다.
  await paneOf(page).getByLabel("메모").fill("12월 20일");
  await paneOf(page).getByRole("button", { name: "신청했습니다" }).click();
  await expect(paneOf(page).locator("h3")).toHaveText(["애플 계정", "구글 계정"]);
  await expect(todo).toHaveText("보내 주실 것 4");
  await openRow(page, "시간 간격");
  await paneOf(page).getByLabel("의견").fill("적던 글");

  // 자판으로 옮겨 간다. 넓은 화면은 첫 줄이 열려 있고, 아래 한 줄은 없다.
  await expect(page.locator(".contact")).toBeVisible();
  await todo.focus();
  await page.keyboard.press("Tab");
  await expect(sent).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sent).toHaveAttribute("aria-pressed", "true");
  await expect(todo).toHaveAttribute("aria-pressed", "false");
  await expect(seen).toHaveText(["D-U-N-S 번호"]);
  await expect(paneOf(page).locator("h2")).toHaveText("D-U-N-S 번호");
  await expect(paneOf(page).locator(".got")).toContainText("123456789");
  await expect(page.locator(".contact")).toHaveCount(0);
  await todo.click();
  await expect(paneOf(page).getByLabel("의견")).toHaveValue("적던 글");

  // 글자의 왼쪽 선이 줄과 같다(휴대폰은 큰 제목과 같다).
  const left = (s: string) => page.locator(s).first().evaluate((e) => e.getBoundingClientRect().left);
  expect(await left(".tabs button")).toBe(await left(".row > span"));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await left(".tabs button")).toBe(await left("h1"));
  await sent.click();
  await expect(paneOf(page)).toHaveCount(0);
  // 다시 보내면 「보내 주실 것」으로 돌아와 다음 줄이 열린다.
  await openRow(page, "D-U-N-S 번호");
  await paneOf(page).getByLabel("D-U-N-S 번호").fill("987654321");
  await paneOf(page).getByRole("button", { name: "보내기" }).click();
  await expect(todo).toHaveAttribute("aria-pressed", "true");
  await expect(paneOf(page).locator(".note")).toHaveText("D-U-N-S 번호 잘 받았습니다.");
  await expect(sent).toHaveText("보내신 것 1");
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("모양: 넓으면 왼쪽 목록 · 오른쪽 하나(줄을 바꿔도 목록은 제자리), 휴대폰은 누른 줄 바로 아래에 펼쳐진다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;
  const tops = () => page.locator(".row").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  const before = await tops();
  for (const r of await page.locator(".row").all()) {
    await r.click();
    expect(await tops()).toEqual(before);
    const [list, pane] = [await box(r), await box(paneOf(page))];
    expect(pane.x).toBeGreaterThanOrEqual(list.x + list.width);
    expect(pane.y).toBeLessThan(before[0]);
  }
  await expect(page.locator(".stages .nm")).toHaveCount(5);
  await expect(page.locator(".stage-now")).toBeHidden();

  await page.setViewportSize({ width: 400, height: 860 });
  await rowOf(page, "D-U-N-S 번호").click();
  const [row, pane, next] = [await box(rowOf(page, "D-U-N-S 번호")), await box(paneOf(page)), await box(rowOf(page, "앱 스토어 계정"))];
  expect(Math.abs(pane.y - (row.y + row.height))).toBeLessThanOrEqual(1);
  expect(next.y).toBeGreaterThanOrEqual(pane.y + pane.height - 1);
  // 막대 아래에는 지금 단계의 이름 하나.
  await expect(page.locator(".stage-now")).toBeVisible();
  await expect(page.locator(".stage-now")).toHaveText("화면 만들기");
});

test("접기: 휴대폰에서 열린 줄을 다시 누르면 접힌다(키보드로도). 모두 접어도 틀린 글이 없고, 넓은 화면은 늘 하나가 열려 있다", async ({ page }) => {
  await open(page);
  const slot = rowOf(page, "시간 간격");
  const opened = page.locator('.row[aria-expanded="true"]');
  await paneOf(page).getByLabel("의견").fill("적던 글");
  await slot.click();
  await expect(opened).toHaveCount(0);
  await expect(paneOf(page)).toHaveCount(0);
  await expect(page.locator(".todo")).not.toContainText("지금 보내 주실 것이 없습니다");
  // 키보드로 열고 접는다. 초점은 그 줄에 남고, 적던 것도 남는다.
  await slot.focus();
  await page.keyboard.press("Enter");
  await expect(slot).toHaveAttribute("aria-expanded", "true");
  await expect(paneOf(page).getByLabel("의견")).toHaveValue("적던 글");
  await page.keyboard.press("Space");
  await expect(slot).toHaveAttribute("aria-expanded", "false");
  await expect(slot).toBeFocused();
  // 접은 채로 넓어지면 그 줄이 열려 있고, 넓은 화면에서는 다시 눌러도 접히지 않는다.
  await page.setViewportSize({ width: 801, height: 844 });
  await expect(paneOf(page).locator("h2")).toHaveText("시간 간격");
  await slot.click();
  await expect(slot).toHaveAttribute("aria-expanded", "true");
  await expect(paneOf(page)).toHaveCount(1);
  await page.setViewportSize({ width: 800, height: 844 });
  await expect(opened).toHaveCount(1);
  await slot.click();
  await expect(opened).toHaveCount(0);
  // 접었다가 다른 줄에서 보내면 다음 줄이 열린다.
  await rowOf(page, "D-U-N-S 번호").click();
  await paneOf(page).getByLabel("D-U-N-S 번호").fill("123456789");
  await paneOf(page).getByRole("button", { name: "보내기" }).click();
  await expect(rowOf(page, "앱 스토어 계정")).toHaveAttribute("aria-expanded", "true");
  await expect(paneOf(page).locator(".note")).toHaveText("D-U-N-S 번호 잘 받았습니다.");
});

test("휴대폰 목록: 제목은 카드 밖 왼쪽 선에, 긴 제목 · 긴 기한 · 큰 글자에서도 서로 겹치지 않는다", async ({ page }) => {
  const late = [{ title: "새 애플 계정 만들기", due: "2025-12-24", parts: ["duns"] }, { title: "아주 길어서 두 줄로 내려가는 제목의 자료 보내 주시기", due: "회사 메일을 만드신 다음에 천천히", parts: ["docs"] }];
  await patchDocument(target, A1, { tasks: late });
  await open(page);
  for (const [width, zoom] of [[320, 1], [320, 1.5], [390, 1], [430, 1], [800, 1]]) {
    await page.setViewportSize({ width, height: 844 });
    // 글자만 키운 모습(기기의 글자 크기 설정).
    await page.evaluate((z) => document.querySelectorAll<HTMLElement>(".todo-h, .row, .row > *").forEach((e) => {
      e.style.fontSize = "";
      if (z !== 1) e.style.fontSize = `${parseFloat(getComputedStyle(e).fontSize) * z}px`;
    }), zoom);
    await expectNoSideScroll(page);
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return {
        h1: box("h1").left,
        title: box(".todo-h").left,
        gap: box(".card").top - box(".todo-h").bottom,
        rows: Array.from(document.querySelectorAll(".row")).map((r) => {
          const [me, a, b] = [r, r.children[0], r.children[1] ?? r.children[0]].map((e) => e.getBoundingClientRect());
          return { height: me.height, apart: b === a || r.children.length < 2 ? 1 : b.left - a.right, inside: Math.min(a.top - me.top, b.top - me.top, me.bottom - a.bottom, me.bottom - b.bottom), arrow: me.right - b.right };
        }),
      };
    });
    expect(at.title).toBe(at.h1);
    expect(at.gap).toBeGreaterThanOrEqual(0);
    for (const r of at.rows) {
      expect(r.height).toBeGreaterThanOrEqual(58);
      expect(r.apart).toBeGreaterThan(0);
      expect(r.inside).toBeGreaterThanOrEqual(0);
      expect(r.arrow).toBeGreaterThanOrEqual(36);
    }
  }
});

/** 눈에 보이는 글자마다 바탕과의 대비. 4.5 에 못 미치는 것만 돌려준다(누를 수 없는 칸은 뺀다). */
const lowContrast = (page: Page) =>
  page.evaluate(() => {
    const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const back = (el: Element | null): number[] => {
      for (let e = el; e; e = e.parentElement) {
        const c = rgb(getComputedStyle(e).backgroundColor);
        if (c.length === 3 || c[3] === 1) return c;
      }
      return [255, 255, 255];
    };
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const text = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join("");
      if (!text || !(el as HTMLElement).checkVisibility() || el.closest(":disabled, .sr")) continue;
      const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(back(el))].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < 4.5) out.push(`${text.slice(0, 20)} ${ratio.toFixed(2)}`);
    }
    return out;
  });

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme}: 글자 대비 4.5:1, 320 · 400 · 768 · 1280 폭에서 가로로 넘치지 않는다(모든 줄 · 끝난 일 · 자주 묻는 질문)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await rowOf(page, "D-U-N-S 번호").click();
    await paneOf(page).getByLabel("D-U-N-S 번호").fill("123456789");
    await paneOf(page).getByRole("button", { name: "보내기" }).click();
    await expect(rowOf(page, "D-U-N-S 번호")).toHaveClass("row sent");
    for (const width of [320, 400, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const title of await page.locator(".row > span:first-child").allInnerTexts()) {
        await openRow(page, title);
        await expectNoSideScroll(page);
        expect(await lowContrast(page)).toEqual([]);
      }
      await tabOf(page, "보내 주실 것").click();
      await openLog(page);
      expect(await lowContrast(page)).toEqual([]);
      await expectNoSideScroll(page);
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "자주 묻는 질문" }).click();
    for (const s of await page.locator(".faq summary").all()) await s.click();
    expect(await lowContrast(page)).toEqual([]);
    await expectNoSideScroll(page);
  });
}
