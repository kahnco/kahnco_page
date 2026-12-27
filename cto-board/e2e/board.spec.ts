// 보고판 화면(한 번에 하나): 고를 것 · 볼 것 · 진행 중 · 끝난 일. 자료는 sample.ts 의 지어낸 것이다.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { baseUrl, clearAll, deleteDocument, getDocumentFields, patchDocument, setDocument, uploadFile } from "../../board/scripts/emulator.ts";
import { ctoDir, signIn, target } from "./helpers.ts";
import { ITEMS, MANY, READER, seedSample, without } from "./sample.ts";

const PC = { width: 1440, height: 900 }, PHONE = { width: 400, height: 860 };
type Fields = Record<string, Record<string, unknown>>;
const isAsk = (_: string, d: { status?: unknown }) => d.status === "waiting";
const NO_ASKS = without(ITEMS, isAsk);
const NOTHING = without(ITEMS, (id, d) => isAsk(id, d) || Boolean(d.lookAt));

test.beforeEach(async () => { await clearAll(target); });
async function open(page: Page, items = ITEMS) {
  await seedSample(items);
  await page.goto("/");
  await signIn(page, READER);
  await expect(h1(page)).toBeVisible();
}
const h1 = (page: Page) => page.locator("#board h1");
const now = (page: Page) => page.locator("#now");
const list = (page: Page) => page.locator("#list .item");
const pick = (page: Page, name: string | RegExp) => now(page).locator(".pick", { hasText: name });
const say = (page: Page) => now(page).locator(".say input");
const told = (page: Page) => now(page).locator(".told");
const sideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const saved = async (id: string) => {
  const f = (await getDocumentFields(target, `cto_answers/${id}`)) as Fields | null;
  return f && { keys: Object.keys(f).sort(), choice: f.choice.stringValue, note: f.note.stringValue, seen: f.seenByCto.booleanValue };
};
const drawn = (page: Page, where: string) => page.locator(where).evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);

test("첫 화면: 맨 위 한 줄, 열린 것 하나, 남은 것의 목록. 탭 제목에 고를 것 수. 바깥 통신도 오류도 없다", async ({ page }) => {
  const hosts = new Set<string>(), errors: string[] = [];
  page.on("request", (r) => { if (/^http/.test(r.url())) hosts.add(new URL(r.url()).hostname); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await open(page);
  await expect(h1(page)).toHaveText("고를 것 3, 볼 것 3");
  await expect(page).toHaveTitle("(3) CTO 보고판");
  await expect(now(page).locator("h2")).toHaveText("덕아웃첫 판 안내");
  await expect(now(page).locator(".line")).toHaveText("첫 회에서 나가는 사람을 줄이려는 것입니다.");
  await expect(list(page).locator("b")).toHaveText(["덕아웃", "칸코테크", "밤지기", "작전판", "덕아웃", "해로 가는 배"]);
  await expect(page.locator("#list [aria-current]")).toHaveCount(1);
  await expect(page.locator("#pj .fold")).toHaveText(["진행 중 7", "끝난 일 11"]);
  await expect.poll(() => drawn(page, "#now .stage img")).toBe(2);
  expect([...hosts].sort()).toEqual(["127.0.0.1", "cdn.jsdelivr.net"]);
  expect(errors).toEqual([]);
});

test("누르면 바로 보내진다: 네 칸 저장, 「보냈습니다 · 바꾸기」, 잠시 뒤 다음 것. 다시 열면 진행 중에서 바꿀 수 있다", async ({ page }) => {
  await open(page);
  await say(page).fill("봄에 다시 봅시다");
  await page.reload(); // 보내기 전에 새로 고쳐도 적은 글이 남는다
  await expect(say(page)).toHaveValue("봄에 다시 봅시다");
  await pick(page, "연습 타석을 따로").click();
  await expect(told(page)).toHaveText("보냈습니다바꾸기");
  await expect(pick(page, "연습 타석을 따로")).toHaveAttribute("aria-pressed", "true");
  await expect(h1(page)).toHaveText("고를 것 2, 볼 것 3");
  expect(await saved("dg-first")).toEqual({ keys: ["choice", "note", "savedAt", "seenByCto"], choice: "B", note: "봄에 다시 봅시다", seen: false });
  await expect(now(page).locator("h2")).toHaveText("칸코테크답장 메일 문구"); // 3.5초 뒤
  await expect(list(page).last()).toContainText("연습 타석을 따로. 보냈습니다");

  await page.reload();
  await expect(list(page)).toHaveCount(5);
  await page.getByRole("button", { name: /^진행 중/ }).click();
  await page.locator("#pj .pjr", { hasText: "덕아웃" }).click();
  await page.locator("#pj .ln", { hasText: "첫 판 안내" }).click();
  await expect(now(page).locator("h2")).toBeFocused();
  await expect(told(page)).toContainText("보냈습니다");
  await told(page).getByRole("button", { name: "바꾸기" }).click();
  await expect(now(page).locator(".pick[aria-pressed=true]")).toHaveCount(0);
  await pick(page, "그대로 두기").click();
  await expect(told(page)).toContainText("보냈습니다");
  expect(await saved("dg-first")).toMatchObject({ choice: "C", note: "봄에 다시 봅시다" }); // 먼저 적은 글은 남는다
});

test("CTO 가 이미 처리한 답도 바꿀 수 있다. 바꾸면 다시 새 답이 된다", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^진행 중/ }).click();
  await page.locator("#pj .pjr", { hasText: "밤지기" }).click();
  await page.locator("#pj .ln", { hasText: "도끼 그림" }).click();
  await expect(pick(page, "짙은 갈색")).toHaveAttribute("aria-pressed", "true");
  await now(page).getByText("자세히").click();
  await expect(now(page)).toContainText("눈밭에서 더 잘 보여서요");
  await told(page).getByRole("button", { name: "바꾸기" }).click();
  await pick(page, "밝은 나무색").click();
  await expect(told(page)).toContainText("보냈습니다");
  expect(await saved("fw-axe")).toMatchObject({ choice: "A", note: "눈밭에서 더 잘 보여서요", seen: false });
});

test("글만 보내도 답이다. 두 번 눌러도 한 번만 가고, 적는 동안에는 넘어가지 않는다", async ({ page }) => {
  await open(page);
  await expect(now(page).getByRole("button", { name: "보내기" })).toHaveCount(0);
  await say(page).fill("둘 다 해 봅시다");
  await now(page).getByRole("button", { name: "보내기" }).dblclick();
  await expect(told(page)).toContainText("보냈습니다");
  expect(await saved("dg-first")).toMatchObject({ choice: "", note: "둘 다 해 봅시다" });
  await say(page).fill("그리고");
  await page.waitForTimeout(4_500);
  await expect(now(page).locator("h2")).toContainText("첫 판 안내");
  await say(page).press("Enter");
  await expect.poll(async () => (await saved("dg-first"))!.note).toBe("둘 다 해 봅시다\n그리고");
  await expect(now(page).locator("h2")).toContainText("답장 메일 문구");
});

test("선택지를 빠르게 두 번 눌러도 한 번만 간다", async ({ page }) => {
  let commits = 0;
  page.on("request", (r) => { if (r.url().includes(":commit")) commits++; });
  await open(page);
  await say(page).fill("한 번만");
  await pick(page, "연습 타석을 따로").dblclick();
  await expect(told(page)).toContainText("보냈습니다");
  await pick(page, "연습 타석을 따로").click();
  await page.waitForTimeout(500);
  expect(commits).toBe(1);
  expect(await saved("dg-first")).toMatchObject({ choice: "B", note: "한 번만" });
});

test("저장은 됐는데 응답이 끊겨도 글이 두 번 이어지지 않는다", async ({ page }) => {
  await open(page);
  let cut = 0;
  await page.route("**/*:commit*", async (route) => {
    if (route.request().method() !== "POST" || cut) return route.fallback();
    cut++;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await say(page).fill("끊긴 글");
  await pick(page, "연습 타석을 따로").click();
  await expect(told(page)).toContainText("보냈습니다", { timeout: 30_000 });
  expect(cut).toBe(1);
  expect(await saved("dg-first")).toMatchObject({ choice: "B", note: "끊긴 글" });
});

test("보내지 못하면 알리고, 적은 글은 새로 고쳐도 남는다. 다시 누르면 간다", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await say(page).fill("연결이 없을 때 적은 글");
  await page.route(/:(batchGet|commit)/, (route) => route.abort("internetdisconnected"));
  await pick(page, "연습 타석을 따로").click();
  await expect(now(page).getByRole("alert")).toContainText("보내지 못했습니다.", { timeout: 60_000 });
  await expect(say(page)).toHaveValue("연결이 없을 때 적은 글");
  await expect(h1(page)).toHaveText("고를 것 3, 볼 것 3");
  expect(await saved("dg-first")).toBeNull();
  await page.reload();
  await expect(say(page)).toHaveValue("연결이 없을 때 적은 글");
  await page.unroute(/:(batchGet|commit)/);
  await pick(page, "연습 타석을 따로").click();
  await expect(told(page)).toContainText("보냈습니다");
  expect(await saved("dg-first")).toMatchObject({ choice: "B", note: "연결이 없을 때 적은 글" });
});

test("규칙의 4000자를 넘으면 보내지 않고 알린다. 글은 그대로다", async ({ page }) => {
  await open(page);
  await say(page).fill("가".repeat(4001));
  await now(page).getByRole("button", { name: "보내기" }).click();
  await expect(now(page).getByRole("alert")).toContainText("글이 너무 길어");
  expect((await say(page).inputValue()).length).toBe(4001);
  await say(page).fill("가".repeat(4000));
  await now(page).getByRole("button", { name: "보내기" }).click();
  await expect(told(page)).toContainText("보냈습니다");
});

test("볼 것: 재생하면 봄. 본 시각만 저장되고, 열린 것은 그대로, 새로 올리면 다시 볼 것", async ({ page }) => {
  await open(page, NO_ASKS);
  await expect(h1(page)).toHaveText("볼 것 3");
  await expect(page).toHaveTitle("CTO 보고판");
  await expect(now(page).locator("h2")).toHaveText("작전판첫 화면 영상");
  await expect(now(page).locator(".strip button")).toHaveCount(3);
  await now(page).getByRole("button", { name: "첫 1분 재생" }).click();
  await expect(h1(page)).toHaveText("볼 것 2");
  await expect(list(page).last()).toContainText("첫 화면 영상. 봄");
  await expect(now(page).locator("h2")).toHaveText("작전판첫 화면 영상");
  // 끝나면 다음 영상이 이어진다.
  await expect(now(page).locator(".strip button").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => now(page).locator(".stage video").evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
  const seen = (await getDocumentFields(target, "cto_seen/ng-first")) as Fields;
  expect(Object.keys(seen)).toEqual(["at"]);
  expect(seen.at).toHaveProperty("timestampValue");

  await page.evaluate(() => localStorage.clear()); // 다른 기기에서 연 것과 같다
  await page.reload();
  await expect(h1(page)).toHaveText("볼 것 2");
  await patchDocument(target, "cto_items/ng-first", { lookAt: new Date(Date.now() + 1000).toISOString() });
  await expect(h1(page)).toHaveText("볼 것 3");
});

test("cto_seen 규칙이 아직 없어도 화면이 뜨고, 본 것은 이 기기가 기억한다", async ({ page }) => {
  const rules = readFileSync(resolve(ctoDir, "firestore.rules"), "utf8");
  const put = async (content: string) => {
    const res = await fetch(`${baseUrl(target.firestore)}/emulator/v1/projects/${target.projectId}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content }] } }) });
    expect(res.ok).toBe(true);
  };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await put(rules.replace("match /cto_seen/", "match /cto_not_yet/"));
  try {
    await open(page, NO_ASKS);
    await expect(h1(page)).toHaveText("볼 것 3");
    await now(page).getByRole("button", { name: "첫 1분 재생" }).click();
    await expect(h1(page)).toHaveText("볼 것 2");
    await page.reload();
    await expect(h1(page)).toHaveText("볼 것 2");
    expect(await getDocumentFields(target, "cto_seen/ng-first")).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    await put(rules);
  }
});

test("한마디: 고른 것 없이 글만 저장되고, 앞 글 뒤에 줄을 바꿔 잇는다. 잠시 뒤 다음 것", async ({ page }) => {
  await seedSample(NO_ASKS);
  await setDocument(target, "cto_answers/ng-first", { choice: "", note: "지난번 글", savedAt: "2026-12-20T00:00:00Z", seenByCto: true });
  await open(page, NO_ASKS);
  await expect(say(page)).toHaveAttribute("placeholder", "보고 한마디");
  await say(page).fill("글자가 작습니다");
  await say(page).press("Enter");
  await expect(told(page)).toHaveText("보냈습니다");
  expect(await saved("ng-first")).toEqual({ keys: ["choice", "note", "savedAt", "seenByCto"], choice: "", note: "지난번 글\n글자가 작습니다", seen: false });
  await expect(now(page).locator("h2")).toHaveText("덕아웃놓친 공");
  await expect(h1(page)).toHaveText("볼 것 2");
});

test("다른 기기에서 그사이 적은 글도 덮지 않는다", async ({ page }) => {
  await open(page, NO_ASKS);
  await page.route(/Listen\/channel/, (route) => route.abort()); // 새 소식을 못 받는 동안
  await setDocument(target, "cto_answers/ng-first", { choice: "", note: "폰에서 적은 글", savedAt: "2026-12-20T00:00:00Z", seenByCto: false });
  await say(page).fill("PC 에서 적은 글");
  await say(page).press("Enter");
  await expect.poll(async () => (await saved("ng-first"))?.note).toBe("폰에서 적은 글\nPC 에서 적은 글");
});

test("세로 영상 둘은 나란히, 화면을 넘지 않는다. 해 볼 파일은 이름과 여는 법", async ({ page }) => {
  await open(page, NO_ASKS);
  await list(page).filter({ hasText: "놓친 공" }).click();
  for (const size of [PC, PHONE]) {
    await page.setViewportSize(size);
    await expect(now(page).locator(".talls .stage.tall")).toHaveCount(2);
    const [a, b] = await now(page).locator(".stage").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()));
    expect(a.top).toBe(b.top);
    expect(a.right).toBeLessThan(b.left);
    expect(a.bottom).toBeLessThanOrEqual(size.height);
    expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  }
  await page.getByRole("button", { name: /시험판/ }).click();
  await expect(now(page).locator(".file")).toHaveText("시험판-1.zip풀어서 나온 것을 오른쪽 클릭하고 「열기」 · 채팅으로 보냈습니다");
  await expect(now(page).locator(".line")).toHaveText("한 판에 10분입니다.");
  await expect(now(page).getByText("자세히")).toHaveCount(0); // 내용이 없으면 줄도 없다
  await expect(h1(page)).toHaveText("볼 것 2", { timeout: 12_000 }); // 누를 것이 없는 항목은 5초 떠 있으면 본 것이다
});

test("그림은 선택지마다 하나여도, 항목에 여러 장이어도 크게 본다", async ({ page }) => {
  await open(page);
  const box = page.getByRole("dialog", { name: "크게 보기" });
  await now(page).locator("button.stage").first().click();
  await expect(box).toContainText("2 / 3");
  await expect.poll(() => drawn(page, "dialog img")).toBe(1);
  await page.keyboard.press("ArrowLeft");
  await expect(box).toContainText("1 / 3");
  await expect.poll(() => box.locator("video").evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  await box.getByRole("button", { name: "닫기" }).click();
  await expect(box).toBeHidden();

  await list(page).filter({ hasText: "답장 메일 문구" }).click();
  await expect.poll(() => drawn(page, "#now .oimg img")).toBe(2);
  await now(page).getByRole("button", { name: "보내 주신 내용을 잘 받았습니다 크게 보기" }).click();
  await expect(box).toContainText("2 / 2");
  await expect.poll(() => drawn(page, "dialog img")).toBe(1);
  // 세로로 긴 그림도 화면 안에 다 들어온다.
  const [img, frame] = [(await box.locator("img").boundingBox())!, (await box.locator(".big-body").boundingBox())!];
  expect(img.height).toBeLessThanOrEqual(frame.height + 1);
  await box.getByRole("button", { name: "원래 크기" }).click();
  await expect(box.locator(".big-body.real")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  expect(await saved("kc-mail")).toBeNull(); // 그림을 누른 것은 고른 것이 아니다
});

test("자세히: 바로 보이는 한 줄 말고 나머지가 모두 있다", async ({ page }) => {
  await open(page, { ...ITEMS, "dg-first": { ...ITEMS["dg-first"], howToCheck: ["앱을 연다"], whatToJudge: ["글자가 읽히나"], ctoNote: "직접 봤습니다", result: "만들었습니다", links: [{ url: "https://example.com/a", label: "바깥 글" }] } });
  await expect(now(page).getByText("어림잡아 사흘입니다.")).toBeHidden();
  await now(page).getByText("자세히").click();
  await expect(now(page).getByText("어림잡아 사흘입니다.")).toBeVisible();
  for (const t of ["처음 온 사람에게 공 고르는 법을", "어림잡아 사흘입니다.", "앱을 연다", "글자가 읽히나", "직접 봤습니다", "만들었습니다"]) await expect(now(page)).toContainText(t);
  await expect(now(page).getByRole("link", { name: "바깥 글" })).toHaveAttribute("href", "https://example.com/a");
});

test("자료 HTML 은 펼칠 때 받아 그린다: 같은 폴더 그림이 뜨고, 스크립트는 돌지 않고, 스타일은 밖으로 번지지 않는다", async ({ page }) => {
  const html = `<html><head><title>x</title><style>:root{--c:rgb(1,2,3)} h1{color:var(--c)} p{display:none!important}</style><script>window.__ran=1</script></head>
    <body><h1>비교표</h1><img src="after.png" onload="window.__ran=1"><script>window.__ran=1</script></body></html>`;
  await uploadFile(target, "cto/dg-sample/report.html", Buffer.from(html), "text/html; charset=utf-8");
  await open(page, { ...ITEMS, "dg-first": { ...ITEMS["dg-first"], embeds: [{ path: "cto/dg-sample/report.html", label: "비교 자료 펼쳐 보기" }, { path: "dg-sample/none.html" }], links: [{ url: "dg-sample/after.png", label: "원본 그림" }] } });
  await now(page).getByText("자세히").click();
  await now(page).getByText("비교 자료").click();
  await expect(now(page).getByRole("heading", { name: "비교표" })).toHaveCSS("color", "rgb(1, 2, 3)");
  await expect.poll(() => drawn(page, "#now .embed img")).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  await expect(now(page).locator(".line")).toBeVisible(); // p{display:none} 이 번지지 않았다
  await now(page).getByText("자료", { exact: true }).click();
  await expect(now(page)).toContainText("저장소에 없는 파일입니다 · dg-sample/none.html");
  await expect(now(page).getByRole("link", { name: "원본 그림" })).toHaveAttribute("href", /cto%2Fdg-sample%2Fafter\.png/);
});

test("열려 있는 동안 새 답 · 새 항목이 와도 읽던 것과 적던 글이 그대로다", async ({ page }) => {
  await open(page);
  await say(page).fill("적는 중");
  await setDocument(target, "cto_items/urgent", { project: "peerclub", status: "waiting", rank: 0.5, ts: new Date().toISOString(), short: "급한 것", options: [{ key: "A", label: "가" }] });
  await expect(h1(page)).toHaveText("고를 것 4, 볼 것 3");
  await expect(list(page).first()).toContainText("급한 것");
  await expect(now(page).locator("h2")).toContainText("첫 판 안내");
  await expect(say(page)).toHaveValue("적는 중");
  await expect(say(page)).toBeFocused();
  // 보고 있던 항목이 통째로 지워져도 마찬가지다.
  await deleteDocument(target, "cto_items/dg-first");
  await expect(h1(page)).toHaveText("고를 것 3, 볼 것 3");
  await expect(now(page).locator("h2")).toContainText("첫 판 안내");
  await expect(say(page)).toHaveValue("적는 중");
});

test("볼 것이 없으면 프로젝트마다 한 줄. 지금 도는 일이 먼저, 멈춘 것은 접는다. 새 것이 오면 열린다", async ({ page }) => {
  await open(page, { ...NOTHING, "vf-old": { project: "verafable", status: "doing", ts: new Date(Date.now() - 9 * 864e5).toISOString(), title: "멈춘 일", options: [] } });
  await expect(h1(page)).toHaveText("지금은 안 보셔도 됩니다");
  await expect(now(page)).toHaveCount(0);
  await expect(page.locator("#pj .pjr", { hasText: "덕아웃" })).toContainText("타격음 두 가지 녹음");
  await expect(page.locator("#pj .pjr", { hasText: "칸코테크" })).toContainText("현황판 폰 확인");
  await expect(page.locator("#pj .pjr", { hasText: "워카" })).toContainText("5일 전");
  await page.getByRole("button", { name: "쉬는 프로젝트 1" }).click();
  await expect(page.locator("#pj .pjr", { hasText: "verafable" })).toContainText("멈춘 일");
  await expect(page.locator(".foot")).toContainText("마지막 확인");
  // 줄을 펼쳐 보고 계신 동안에는 목록에만 나타난다.
  await setDocument(target, "cto_items/ng-first", ITEMS["ng-first"]);
  await expect(h1(page)).toHaveText("볼 것 1");
  await expect(now(page)).toHaveCount(0);
  await expect(page.locator("#pj .pjr", { hasText: "verafable" })).toBeVisible();
  await deleteDocument(target, "cto_items/ng-first");
  await page.reload();
  await expect(h1(page)).toHaveText("지금은 안 보셔도 됩니다");
  await setDocument(target, "cto_items/ng-first", ITEMS["ng-first"]);
  await expect(now(page).locator("h2")).toContainText("첫 화면 영상");
});

test("항목 340개: 옛것은 볼 것이 아니다. 끝난 일은 20개씩, 프로젝트로 거르고, 옛 보고도 열린다. 넘침 · 오류 0", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await open(page, { ...ITEMS, ...MANY });
  await expect(h1(page)).toHaveText("고를 것 3, 볼 것 3");
  await page.getByRole("button", { name: "끝난 일 342" }).click();
  await expect(page.locator("#pj .ln")).toHaveCount(20);
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(page.locator("#pj .ln")).toHaveCount(40);
  await page.getByLabel("프로젝트로 거르기").selectOption({ label: "피어클럽" });
  await expect(page.locator("#pj .ln")).toHaveCount(20);
  await expect(page.locator("#pj .ln b").first()).toHaveText("피어클럽");
  await page.getByLabel("프로젝트로 거르기").selectOption({ label: "CTO" });
  await page.locator("#pj .ln", { hasText: "저녁 보고" }).click();
  await expect(now(page)).toContainText("새로 시작한 일은 없습니다.");
  for (const size of [PC, PHONE, { width: 320, height: 640 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size);
    expect(await sideScroll(page), `${size.width}`).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test("저장소에 없는 파일은 한 줄로 알린다", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^끝난 일/ }).click();
  await page.locator("#pj .ln", { hasText: "점수판 글자 키움" }).click();
  await now(page).getByText("저장소에 없는 파일 1개").click();
  await expect(now(page)).toContainText("dg-sample/lost.png");
  await expect.poll(() => drawn(page, "#now .stage img")).toBe(1);
  await expect(say(page)).toHaveCount(0); // 끝난 일에는 답 칸이 없다
});

test("펼친 채로도 가로로 넘치지 않는다(긴 주소 · 긴 선택지, 320 · 400 · 768 · 1440)", async ({ page }) => {
  const long = "https://example.com/" + "very-long-address-".repeat(12);
  await open(page, { ...ITEMS, "dg-first": { ...ITEMS["dg-first"], short: "", title: long, line: long, options: [{ key: "A", label: long, desc: long, recommended: true }, { key: "B", label: "가", desc: "" }] } });
  await now(page).getByText("자세히").click();
  await page.getByRole("button", { name: /^진행 중/ }).click();
  await page.getByRole("button", { name: /^끝난 일/ }).click();
  for (const width of [320, 400, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await sideScroll(page), `${width}`).toBeLessThanOrEqual(0);
  }
});

test("자판만으로 고른다: 목록 → 제목으로 초점 → 선택지 → 보냄. 누르는 것마다 이름이 있다", async ({ page }) => {
  await page.setViewportSize(PC);
  await open(page);
  await list(page).filter({ hasText: "밤 길이" }).focus();
  await page.keyboard.press("Enter");
  await expect(now(page).locator("h2")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(pick(page, "5분")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(told(page)).toContainText("보냈습니다");
  await expect(pick(page, "8분")).toBeFocused();
  expect(await saved("fw-night")).toMatchObject({ choice: "C" });
  await told(page).getByRole("button", { name: "바꾸기" }).press("Enter");
  await expect(pick(page, "5분")).toBeFocused();
  await expect(page.getByRole("group", { name: /밤 길이/ })).toBeVisible();
  await list(page).filter({ hasText: "첫 화면 영상" }).click();
  await expect(now(page).locator(".strip button")).toHaveCount(3);
  for (const role of ["button", "textbox", "link", "combobox"] as const)
    for (const el of await page.getByRole(role).all()) await expect(el).toHaveAccessibleName(/\S/);
});
