import { expect, test, type Page, type Request } from "./test.ts";
import {
  baseUrl,
  bucketOf,
  deleteDocument,
  deleteFile,
  getDocumentFields,
  listDocuments,
  patchDocument,
  readTarget,
  setDocument,
  stringOf,
} from "../scripts/emulator.ts";
import { FAQ } from "../app/faq.ts";
import { proseBlocks } from "../app/prose.ts";
import { ADMIN, CLIENT_B_MARKERS, PAST_ANSWERS, PEOPLE, PROJECT_A1, PROJECT_A2, PROJECT_B1 } from "../scripts/fixtures.ts";
import { publishDir } from "../scripts/publish.ts";
import { EXAMPLE_DIR, seed } from "../scripts/seed.ts";
import { expectNoSideScroll, readStatus, signIn, slideReel, tokenFor, trackRequests, waitForQuiet, watch, unfoldBoard } from "./helpers.ts";

// 현황판의 내용: 그림 · 영상, 크게 보기, 답 보내기, 정한 것 기록, 열람 기록, 관리자의 읽기 전용 화면.
// 시험마다 씨앗을 다시 넣는다(답이 쌓이면 다음 시험의 건수가 달라지므로).

const target = readTarget();
const STORAGE = baseUrl(target.storage!);
const A1 = `boardProjects/${PROJECT_A1}`;
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
/** 「결정해 주실 사항」 옆의 알약(아직 답이 없는 질문 수). 모두 답하면 없다. */
const left = (page: Page) => page.locator("#ask .blkh .pill");
const question = (page: Page, id: string) => page.locator(`[data-item="${id}"]`);
const records = (page: Page) => page.locator("#log .log > li");
/** 「답한 질문 N개 보기」 · 「답한 질문 접기」 한 줄. 다시 열면 답한 질문은 여기에 접혀 있다. */
const asked = (page: Page) => page.locator("#ask .asked");

test.beforeEach(async ({ context }) => {
  trackRequests(context);
  await seed();
});
test.afterEach(async ({ context }) => {
  // 받고 있는 그림이 끝난 뒤에 다음 시험의 씨앗을 넣는다. 씨앗은 Firestore 를 비우고 다시 채우는데,
  // 그 사이에 그림 요청이 판정되면 Storage 규칙이 프로젝트 · 사람 문서를 찾지 못해 거절하고
  // 에뮬레이터가 「storage.rules … Null value error」를 찍는다(거절되는 것이 맞지만, 시험과 상관없는 소음이다).
  // waitForLoadState("networkidle") 은 처음 한 번만 기다리므로, 요청을 직접 세어 기다린다.
  await waitForQuiet(context, 5_000);
});
test.afterAll(async () => {
  await seed();
});

/** 그 프로젝트의 현황판을 연다. 프로젝트가 여럿인 사람도 주소로 바로 간다. */
async function openBoard(page: Page, who: { email: string; password: string }, projectId = PROJECT_A1) {
  await signIn(page, who, `/p/${projectId}`);
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
}

/** 파일의 주소(Storage REST). 화면이 SDK 로 받는 주소와 같은 꼴이다. */
const fileUrl = (path: string) => `${STORAGE}/v0/b/${bucketOf(target)}/o/${encodeURIComponent(path)}?alt=media`;

/** 그 로그인 표로(없으면 로그인 없이) 파일을 달라고 했을 때의 응답. */
async function fetchFile(path: string, idToken?: string) {
  const res = await fetch(fileUrl(path), idToken ? { headers: { Authorization: `Firebase ${idToken}` } } : {});
  return { status: res.status, bytes: new Uint8Array(await res.arrayBuffer()) };
}

/** 화면이 저장소(Storage)에 보낸 요청들. */
function storageRequests(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith(STORAGE)) seen.push(r);
  });
  return seen;
}

/** 화면이 보낸 쓰기 요청(본문 포함). */
const writes = (net: { requests: string[] }) => net.requests.filter((r) => r.includes(":commit") || r.includes(":batchWrite"));

async function answersOf(projectId = PROJECT_A1) {
  const past = new Set<string>(PAST_ANSWERS.map((a) => a.id));
  return (await listDocuments(target, `boardProjects/${projectId}/answers`)).filter((d) => !past.has(d.id));
}

/** 화면 어디에도 토큰이 붙은 주소가 없다: 그림 · 영상의 src 는 이 탭 안의 주소(blob:)뿐이고, 요청 주소에 token= 이 없다. */
async function expectNoTokenUrls(page: Page, requests: Request[]) {
  const srcs = await page.locator("img, video, source").evaluateAll((els) => els.map((e) => e.getAttribute("src") ?? ""));
  expect(srcs.length).toBeGreaterThan(0);
  for (const src of srcs) expect(src, "그림 · 영상의 주소").toMatch(/^blob:/);
  expect(await page.content()).not.toContain("token=");
  for (const r of requests) {
    expect(r.url(), "저장소 요청 주소").not.toMatch(/token=|X-Goog-Signature|downloadTokens/i);
    expect(r.headers().authorization ?? "", "로그인 표는 요청 머리에 실린다").toMatch(/^Firebase \S+/);
  }
}

test("(고) 멤버는 실제 그림을 보고, 키보드로 크게 보고 닫는다. 그림 주소에 토큰이 없다", async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const net = watch(page);
  const storage = storageRequests(page);
  await openBoard(page, PEOPLE.dohyun);

  // 맨 위 줄: 고치기 전 · 후 한 쌍, 그림 셋, 영상의 멈춘 그림 하나. 전부 실제로 그려졌다.
  const shots = page.locator(".reel img");
  await slideReel(page);
  await expect(shots).toHaveCount(6);
  for (const img of await shots.all()) {
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(400);
  }
  await expect(page.locator(".reel .cell.wide .ph")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "장바구니 수량 버튼 고치기 전 화면 크게 보기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "장바구니 수량 버튼 고친 뒤 화면 크게 보기" })).toBeVisible();
  // 영상 파일은 누르기 전에는 받지 않는다.
  expect(storage.some((r) => decodeURIComponent(r.url()).includes("m-time.webm"))).toBe(false);

  // 키보드로 크게 보기: 엔터로 열고, 초점은 창 안에 머물고, Esc 로 닫으면 눌렀던 그림으로 돌아온다.
  const trigger = page.getByRole("button", { name: "간편 로그인 화면 크게 보기" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const viewer = page.getByRole("dialog", { name: "화면 크게 보기" });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("img")).toHaveCount(1);
  await expect(viewer).toContainText("간편 로그인");
  await expect(viewer.getByRole("button", { name: "닫기" })).toBeFocused();
  const big = (await viewer.locator(".ph").boundingBox())!;
  const small = (await trigger.boundingBox())!;
  expect(big.width).toBeGreaterThan(small.width * 1.5);
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press(i % 2 ? "Shift+Tab" : "Tab");
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return !el || el === document.body ? "body" : el.closest("dialog") ? "dialog" : "outside";
    });
    expect(where, "초점이 창 밖의 화면으로 나가면 안 된다").not.toBe("outside");
  }
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(trigger).toBeFocused();

  // 눌러서 열고 「닫기」로 닫는다. 지난 화면(끝난 일 아래)의 가로 그림도 크게 볼 수 있다.
  await page.getByRole("button", { name: "화면 9장의 흐름 화면 크게 보기" }).click();
  await expect(viewer).toBeVisible();
  await expect(viewer.locator(".flow img")).toHaveCount(1);
  await viewer.getByRole("button", { name: "닫기" }).click();
  await expect(viewer).toBeHidden();
  // 새 창 · 새 탭은 열리지 않았고 주소도 그대로다.
  expect(context.pages()).toHaveLength(1);
  await expect(page).toHaveURL(`/p/${PROJECT_A1}`);

  await net.settle();
  await expectNoTokenUrls(page, storage);
  expect(storage.length).toBeGreaterThanOrEqual(6);
  // 같은 파일은 한 번만 받는다(크게 볼 때 다시 받지 않는다).
  expect(new Set(storage.map((r) => r.url())).size).toBe(storage.length);
  await net.expectNowhere(CLIENT_B_MARKERS);
  expect(net.errors).toEqual([]);
});

test("(노) 짧은 영상은 길이가 보이고, 누르면 그 자리에서 소리 없이 재생되고, 다시 누르면 멈춘다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const net = watch(page);
  const storage = storageRequests(page);
  await openBoard(page, PEOPLE.dohyun);

  const clip = page.getByRole("button", { name: "시간 고르기 짧은 영상 재생, 12초" });
  await expect(clip.locator(".dur")).toHaveText("0:12");
  await expect(clip.locator(".play")).toBeVisible();
  await expect(clip.locator("video")).toHaveCount(0);

  await clip.click();
  const video = page.locator(".reel video");
  await expect(video).toHaveCount(1);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => [v.muted, v.videoWidth, v.videoHeight, Math.round(v.duration)])).toEqual([true, 400, 840, 12]);
  // 재생 중에도 길이는 보이고, 재생 표시는 사라진다.
  await expect(page.locator(".reel .clip .dur")).toHaveText("0:12");
  await expect(page.locator(".reel .clip .play")).toHaveCount(0);

  await page.getByRole("button", { name: "시간 고르기 짧은 영상 멈추기" }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect(page.locator(".reel .clip .play")).toBeVisible();

  await net.settle();
  expect(storage.filter((r) => decodeURIComponent(r.url()).includes("m-time.webm"))).toHaveLength(1);
  await expectNoTokenUrls(page, storage);
  expect(net.errors).toEqual([]);
});

test("(도) 첫 화면은 그림을 기다리지 않는다. 그림이 늦게 와도 문장 · 건수가 먼저 보이고, 그림이 온 뒤에도 화면이 밀리지 않는다", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  let held = 0;
  await page.route(`${STORAGE}/**`, async (route) => {
    held += 1;
    await gate;
    await route.continue();
  });
  await openBoard(page, PEOPLE.dohyun);

  // 그림은 아직 한 장도 오지 않았다.
  await expect(h1(page)).toHaveText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
  await expect(left(page)).toHaveText("2개 답 기다림");
  await expect(page.locator("#ask h4").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "정한 것 기록" })).toBeAttached();
  expect(held).toBeGreaterThan(0);
  await expect(page.locator("main img")).toHaveCount(0);
  const before = await page.locator("#ask, #log, .reel .cell").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + scrollY)));
  const frame = (await page.locator(".reel .ph").first().boundingBox())!;
  expect(Math.round((frame.height / frame.width) * 100)).toBeGreaterThan(190);

  release();
  await expect.poll(() => page.locator(".reel img").count()).toBeGreaterThanOrEqual(2);
  await page.waitForLoadState("networkidle");
  const after = await page.locator("#ask, #log, .reel .cell").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + scrollY)));
  expect(after).toEqual(before);
});

test("(도-2) 그림은 보일 때 받는다: 좁은 화면에서는 가려진 그림을 받지 않다가, 내려가면 받는다", async ({ page }) => {
  const storage = storageRequests(page);
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  // 접힌 「칸코테크 작업 현황」을 펼치기만 한다(질문까지 펼치면 아래로 내려가면서 지난 화면을 받는다).
  await page.locator("#progress > .more > summary").click();
  await expect.poll(() => page.locator(".reel img").count()).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  const names = () => storage.map((r) => decodeURIComponent(r.url()).split("/media/")[1].split("?")[0]);
  // 맨 위 줄의 첫 두 장(고치기 전 · 후)은 받았고, 맨 아래 지난 화면은 아직이다.
  expect(names()).toEqual(expect.arrayContaining(["m-cart-before.png", "m-cart-after.png"]));
  expect(names()).not.toContain("m-flow.png");
  expect(names()).not.toContain("m-detail.png");

  await page.locator(".past").scrollIntoViewIfNeeded();
  await expect.poll(names).toEqual(expect.arrayContaining(["m-flow.png", "m-menu.png", "m-detail.png"]));
});

test("(로) 받지 못한 그림은 조용한 빈 자리가 된다. 나머지는 그대로 보이고, 요청을 되풀이하지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const gone = `${A1}/media/m-login.png`;
  await deleteFile(target, gone);
  const net = watch(page);
  const storage = storageRequests(page);
  await openBoard(page, PEOPLE.dohyun);

  const spot = page.getByRole("img", { name: "간편 로그인 화면을 불러오지 못했습니다" });
  await expect(spot).toBeVisible();
  await expect(spot).toContainText("불러오지 못했습니다");
  // 빈 자리도 다른 그림과 같은 크기다.
  const missing = (await spot.boundingBox())!;
  const ok = (await page.getByRole("button", { name: "주문 내역 화면 크게 보기" }).boundingBox())!;
  expect([Math.round(missing.width), Math.round(missing.height)]).toEqual([Math.round(ok.width), Math.round(ok.height)]);
  await slideReel(page);
  await expect(page.locator(".reel img")).toHaveCount(5);
  await expect(page.getByRole("button", { name: "간편 로그인 화면 크게 보기" })).toHaveCount(0);

  // 그림 정보가 가리키는 파일이 통째로 없는 경우(영상)도 같다.
  await deleteFile(target, `${A1}/media/m-time.webm`);
  await page.getByRole("button", { name: /시간 고르기 짧은 영상 재생/ }).click();
  await expect(page.locator(".reel .clip .miss")).toHaveText("불러오지 못했습니다");

  await page.waitForTimeout(1500);
  await net.settle();
  // 없는 파일 하나에 요청은 한 번. 브라우저가 스스로 찍는 줄 말고는 오류가 없다.
  for (const name of ["m-login.png", "m-time.webm"]) {
    expect(storage.filter((r) => decodeURIComponent(r.url()).includes(name)), name).toHaveLength(1);
  }
  const loud = net.errors.filter((e) => !e.startsWith("Failed to load resource"));
  expect(loud).toEqual([]);
  expect(net.errors.length).toBeLessThanOrEqual(2);
  await expect(h1(page)).toHaveText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
});

test("(모) 선택지를 골라 답한다: 추천은 표시만 있고 미리 골라져 있지 않다. 보내면 그 자리에서 확인하고, 건수가 줄고, 기록 맨 위에 남는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  await expect(left(page)).toHaveText("2개 답 기다림");
  await expect(records(page)).toHaveCount(3);

  const q = question(page, "ask-slot");
  // 고르기 전에는 글 칸이 없고 「보내기」를 누를 수 없다.
  await expect(q.getByRole("textbox")).toHaveCount(0);
  await expect(q.getByRole("button", { name: "보내기" })).toBeDisabled();
  await expect(q.getByRole("radio")).toHaveCount(3);
  for (const r of await q.getByRole("radio").all()) await expect(r).not.toBeChecked();
  await expect(q.locator(".opt").nth(0)).toContainText("30분 간격추천");
  await expect(q.locator(".opt").last()).toHaveText("다른 의견");
  await expect(q.locator(".rec")).toHaveCount(1);
  // 선택지 옆의 작은 그림도 보일 때 받는다.
  await q.locator(".opts").scrollIntoViewIfNeeded();
  await expect(q.locator(".opt img")).toHaveCount(2);
  await expect(q.getByText("11월 24일(화)까지 답을 주시면 일정은 그대로입니다.")).toBeVisible();

  await q.getByRole("radio", { name: /30분 간격/ }).check();
  await expect(q.getByRole("textbox")).toHaveAttribute("placeholder", "예: 주말에는 1시간 간격이 좋겠어요");
  await q.getByRole("button", { name: "보내기" }).click();

  const sent = q.locator(".sent");
  await expect(sent).toBeVisible();
  await expect(sent).toBeFocused();
  await expect(sent.locator(".sent-h")).toHaveText("보냈습니다");
  await expect(sent.locator(".sent-b")).toHaveText("30분 간격");
  await expect(sent).toContainText("이 답대로 작업하고, 아래 「정한 것 기록」에 남겼습니다.");
  await expect(q.locator("form")).toHaveCount(0);
  // 건수가 준다.
  await expect(left(page)).toHaveText("1개 답 기다림");
  // 기록 맨 위에 방금 보낸 답.
  await expect(records(page)).toHaveCount(4);
  await expect(records(page).first()).toHaveClass("new");
  await expect(records(page).first()).toHaveText("방금 · 윤서진받으러 오는 시간 간격30분 간격");

  // 서버에 남은 것: 문서 하나, 필드는 규칙이 받는 7개 그대로, 시각은 서버가 적었다.
  await net.settle();
  const docs = await answersOf();
  expect(docs).toHaveLength(1);
  const f = docs[0].fields;
  expect(Object.keys(f).sort()).toEqual(["at", "byEmail", "byName", "byUid", "choice", "itemId", "memo"]);
  expect([stringOf(f.itemId), stringOf(f.choice), stringOf(f.memo), stringOf(f.byUid), stringOf(f.byEmail), stringOf(f.byName)]).toEqual([
    "ask-slot",
    "30분 간격",
    "",
    PEOPLE.seojin.uid,
    PEOPLE.seojin.email,
    PEOPLE.seojin.name,
  ]);
  const at = Date.parse((f.at as { timestampValue: string }).timestampValue);
  expect(Math.abs(Date.now() - at)).toBeLessThan(60_000);
  const answerWrites = writes(net).filter((r) => r.includes("/answers/"));
  expect(answerWrites).toHaveLength(1);
  expect(answerWrites[0]).toContain("REQUEST_TIME");
  expect(net.errors).toEqual([]);
});

test("(보) 「다른 의견」을 고르면 글 칸이 열리고, 적은 글이 답이 된다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  const q = question(page, "ask-soldout");
  await expect(q.getByRole("textbox")).toHaveCount(0);
  await q.getByRole("radio", { name: "다른 의견" }).check();
  await expect(q.getByRole("textbox", { name: "직접 적어 주세요" })).toBeVisible();
  await q.getByRole("textbox").fill("  품절이어도 내일 나오는 시간은 보였으면 해요  ");
  await q.getByRole("button", { name: "보내기" }).click();

  await expect(q.locator(".sent-b")).toHaveText("다른 의견품절이어도 내일 나오는 시간은 보였으면 해요");
  await expect(records(page).first()).toHaveText("방금 · 윤서진다 팔린 빵 표시다른 의견: 품절이어도 내일 나오는 시간은 보였으면 해요");
  await expect(left(page)).toHaveText("1개 답 기다림");

  await net.settle();
  const docs = await answersOf();
  expect(docs).toHaveLength(1);
  expect([stringOf(docs[0].fields.itemId), stringOf(docs[0].fields.choice), stringOf(docs[0].fields.memo)]).toEqual([
    "ask-soldout",
    "다른 의견",
    "품절이어도 내일 나오는 시간은 보였으면 해요",
  ]);
  expect(net.errors).toEqual([]);
});

test("(소) 「다른 의견」을 고르고 글을 비운 채 보내면 그 자리에서 안내하고, 서버에는 아무것도 가지 않는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  const q = question(page, "ask-slot");
  const alert = q.getByRole("alert");
  await q.getByRole("radio", { name: "다른 의견" }).check();
  await expect(alert).toHaveText("");

  await q.getByRole("button", { name: "보내기" }).click();
  await expect(alert).toHaveText("내용을 적어 주세요.");
  await expect(q.getByRole("textbox")).toBeFocused();
  // 빈칸만 적은 글도 빈 것이다.
  await q.getByRole("textbox").fill("   ");
  await expect(alert).toHaveText("");
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(alert).toHaveText("내용을 적어 주세요.");
  await expect(q.locator("form")).toBeVisible();
  await expect(left(page)).toHaveText("2개 답 기다림");

  // 다른 선택지로 바꾸면 안내가 사라지고, 글은 안 써도 되는 메모가 된다.
  await q.getByRole("radio", { name: /1시간 간격/ }).check();
  await expect(alert).toHaveText("");
  await expect(q.getByRole("textbox")).toHaveAccessibleName(/메모 \(안 쓰셔도 됩니다\)/);

  await net.settle();
  expect(writes(net).filter((r) => r.includes("/answers/"))).toEqual([]);
  expect(await answersOf()).toHaveLength(0);
});

test("(오) 「다시 고르기」는 새 답을 하나 더 만든다. 지금의 답이 바뀌고, 예전 답은 기록에 남는다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  const q = question(page, "ask-slot");
  await q.getByRole("radio", { name: /30분 간격/ }).check();
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.locator(".sent-b")).toHaveText("30분 간격");

  await q.getByRole("button", { name: "다시 고르기" }).click();
  await expect(q.locator("form")).toBeVisible();
  // 다시 고르는 동안에도 건수는 그대로다(이미 답이 있는 질문이다).
  await expect(left(page)).toHaveText("1개 답 기다림");
  for (const r of await q.getByRole("radio").all()) await expect(r).not.toBeChecked();
  await q.getByRole("radio", { name: /1시간 간격/ }).check();
  await q.getByRole("textbox").fill("주말만 30분으로");
  await q.getByRole("button", { name: "보내기" }).click();

  await expect(q.locator(".sent-b")).toHaveText("1시간 간격메모: 주말만 30분으로");
  await expect(left(page)).toHaveText("1개 답 기다림");
  await expect(records(page)).toHaveCount(5);
  await expect(records(page).nth(0)).toHaveText("방금 · 윤서진받으러 오는 시간 간격1시간 간격 · 메모: 주말만 30분으로");
  await expect(records(page).nth(1)).toHaveText("방금 · 윤서진받으러 오는 시간 간격30분 간격");

  // 서버에는 답이 둘이다. 첫 답은 고쳐지지 않았다.
  await net.settle();
  const docs = await answersOf();
  expect(docs.map((d) => stringOf(d.fields.choice)).sort()).toEqual(["1시간 간격", "30분 간격"]);
  expect(writes(net).filter((r) => r.includes("/answers/"))).toHaveLength(2);
  for (const w of writes(net)) expect(w).not.toMatch(/"delete"|updateMask/);

  // 새로 고쳐도 나중 답이 지금의 답이고, 기록의 순서도 같다.
  await page.reload();
  await unfoldBoard(page);
  await asked(page).click();
  await expect(question(page, "ask-slot").locator(".sent-b")).toHaveText("1시간 간격메모: 주말만 30분으로");
  await expect(records(page)).toHaveCount(5);
  await expect(records(page).nth(0)).toContainText("1시간 간격 · 메모: 주말만 30분으로");
  await expect(records(page).nth(1)).toContainText("30분 간격");
  await expect(records(page).nth(0)).not.toHaveClass("new");
  expect(net.errors).toEqual([]);
});

test("(조) 모두 답하면 건수에서 빠진다. 같은 고객사의 다른 사람은 다시 열면 그 답을 본다", async ({ page, browser }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  await question(page, "ask-slot").getByRole("radio", { name: /30분 간격/ }).check();
  await question(page, "ask-slot").getByRole("button", { name: "보내기" }).click();
  await expect(left(page)).toHaveText("1개 답 기다림");
  await question(page, "ask-soldout").getByRole("radio", { name: /목록에서 숨기기/ }).check();
  await question(page, "ask-soldout").getByRole("button", { name: "보내기" }).click();

  await expect(left(page)).toHaveCount(0);
  await expect(page.locator("#ask .sent")).toHaveCount(2);
  await expect(records(page)).toHaveCount(5);
  await net.settle();
  expect(net.errors).toEqual([]);

  // 한도현(같은 고객사, 같은 프로젝트)
  const other = await browser.newContext();
  const p2 = await other.newPage();
  const net2 = watch(p2);
  await openBoard(p2, PEOPLE.dohyun);
  await expect(left(p2)).toHaveCount(0);
  // 다시 열면 답한 질문은 한 줄로 접혀 있다.
  await expect(p2.locator("#ask .sent")).toHaveCount(0);
  await expect(asked(p2)).toHaveText("답한 질문 2개 보기");
  await asked(p2).click();
  await unfoldBoard(p2);
  await expect(p2.locator("#ask .sent")).toHaveCount(2);
  const q = question(p2, "ask-slot");
  await expect(q.locator(".sent-h")).toHaveText("윤서진 님이 보냈습니다");
  await expect(q.locator(".sent-b")).toHaveText("30분 간격");
  await expect(records(p2)).toHaveCount(5);
  await expect(records(p2).nth(0)).toContainText("윤서진");
  await expect(records(p2).nth(0)).toContainText("다 팔린 빵 표시");
  await expect(records(p2).nth(0)).toContainText("목록에서 숨기기");
  await expect(records(p2).nth(1)).toContainText("30분 간격");
  // 이 사람이 다시 고르면 그 사람의 이름으로 새 답이 쌓인다.
  await q.getByRole("button", { name: "다시 고르기" }).click();
  await q.getByRole("radio", { name: "다른 의견" }).check();
  await q.getByRole("textbox").fill("15분 간격");
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.locator(".sent-h")).toHaveText("보냈습니다");
  await expect(records(p2).first()).toHaveText("방금 · 한도현받으러 오는 시간 간격다른 의견: 15분 간격");
  await net2.settle();
  expect(net2.errors).toEqual([]);
  await other.close();

  const docs = await answersOf();
  expect(docs).toHaveLength(3);
  expect(docs.map((d) => stringOf(d.fields.byName)).sort()).toEqual(["윤서진", "윤서진", "한도현"]);
});

test("(초) 「보내기」를 잇달아 눌러도 답은 하나만 간다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  // 쓰기 응답을 늦춰, 누르는 동안 요청이 끝나지 않게 한다.
  await page.route("**/*:commit*", async (route) => {
    await new Promise((ok) => setTimeout(ok, 700));
    await route.continue();
  });
  const q = question(page, "ask-slot");
  await q.getByRole("radio", { name: /30분 간격/ }).check();
  const button = q.getByRole("button", { name: "보내기" });
  await button.dblclick();
  await expect(button).toBeDisabled();
  await button.click({ force: true }).catch(() => undefined);
  await q.locator("form").evaluate((f: HTMLFormElement) => f.requestSubmit());

  await expect(q.locator(".sent-b")).toHaveText("30분 간격");
  await net.settle();
  expect(await answersOf()).toHaveLength(1);
  await expect(records(page)).toHaveCount(4);
});

test("(코) 연결이 끊겼거나 서버가 거절하면 다시 보내 달라고 알리고, 고른 것과 메모는 그대로 남는다", async ({ page, context }) => {
  await openBoard(page, PEOPLE.seojin);
  const q = question(page, "ask-slot");
  const memo = q.getByRole("textbox");
  await q.getByRole("radio", { name: /1시간 간격/ }).check();
  await memo.fill("주말에는 30분 간격이 좋겠어요");

  // 1) 연결이 끊김
  await context.setOffline(true);
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.getByRole("alert")).toHaveText("보내지 못했습니다. 잠시 후 다시 보내 주세요. 적으신 내용은 그대로 있습니다.");
  await expect(memo).toHaveValue("주말에는 30분 간격이 좋겠어요");
  await expect(q.getByRole("radio", { name: /1시간 간격/ })).toBeChecked();
  await expect(q.getByRole("button", { name: "보내기" })).toBeEnabled();
  await expect(left(page)).toHaveText("2개 답 기다림");
  await expect(records(page)).toHaveCount(3);
  expect(await answersOf()).toHaveLength(0);
  await context.setOffline(false);

  // 2) 서버가 거절함(그 사이에 접근이 끊긴 사람)
  await patchDocument(target, `boardPeople/${PEOPLE.seojin.email}`, { active: false });
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.getByRole("alert")).toHaveText("보내지 못했습니다. 잠시 후 다시 보내 주세요. 적으신 내용은 그대로 있습니다.");
  await expect(memo).toHaveValue("주말에는 30분 간격이 좋겠어요");
  expect(await answersOf()).toHaveLength(0);

  // 3) 다시 되면 같은 내용으로 그대로 보낸다.
  await patchDocument(target, `boardPeople/${PEOPLE.seojin.email}`, { active: true });
  await q.getByRole("button", { name: "보내기" }).click();
  await expect(q.locator(".sent-b")).toHaveText("1시간 간격메모: 주말에는 30분 간격이 좋겠어요");
  const docs = await answersOf();
  expect(docs).toHaveLength(1);
  expect(stringOf(docs[0].fields.memo)).toBe("주말에는 30분 간격이 좋겠어요");
});

test("(토) 열람 기록은 탭마다 프로젝트당 한 번만 남는다. 남기지 못해도 화면은 그대로다", async ({ page, browser }) => {
  const events = async (pid = PROJECT_A1) => listDocuments(target, `boardProjects/${pid}/events`);
  const net = watch(page);
  await openBoard(page, PEOPLE.seojin);
  await expect.poll(async () => (await events()).length).toBe(1);
  const [first] = await events();
  expect(Object.keys(first.fields).sort()).toEqual(["at", "byUid", "type"]);
  expect([stringOf(first.fields.type), stringOf(first.fields.byUid)]).toEqual(["view", PEOPLE.seojin.uid]);

  // 새로 고침, 목록에 다녀오기: 같은 탭이면 다시 남기지 않는다.
  await page.reload();
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await page.getByRole("link", { name: "내 프로젝트 목록으로" }).click();
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await net.settle();
  expect(await events()).toHaveLength(1);
  // 다른 프로젝트는 따로 한 번.
  await page.goto(`/p/${PROJECT_A2}`);
  await expect(h1(page)).toHaveText("끝난 프로젝트입니다");
  await expect.poll(async () => (await events(PROJECT_A2)).length).toBe(1);
  expect(net.errors).toEqual([]);

  // 새 탭(새 세션)에서는 한 번 더. 이번에는 기록을 남기는 요청이 실패하게 한다.
  const other = await browser.newContext();
  trackRequests(other);
  const p2 = await other.newPage();
  let blocked = 0;
  await p2.route("**/*:commit*", async (route) => {
    if ((route.request().postData() ?? "").includes("/events/")) {
      blocked += 1;
      await route.abort();
    } else await route.continue();
  });
  const pageErrors: string[] = [];
  p2.on("pageerror", (e) => pageErrors.push(String(e)));
  await openBoard(p2, PEOPLE.seojin);
  await expect(left(p2)).toHaveText("2개 답 기다림");
  await expect.poll(() => blocked).toBe(1);
  await p2.waitForTimeout(600);
  expect(blocked).toBe(1);
  expect(pageErrors).toEqual([]);
  expect(await events()).toHaveLength(1);
  await p2.waitForLoadState("networkidle");
  await waitForQuiet(other, 5_000);
  await other.close();
});

test("(포) 다른 고객의 사람은 그림 한 바이트도, 항목 · 답 한 줄도 받지 못한다. 로그인 없이 그림을 달라고 하면 거절된다", async ({ page }) => {
  const net = watch(page);
  const storage = storageRequests(page);
  // 고객 A 의 답 하나를 미리 넣어 둔다(B 가 받으면 안 되는 것).
  await setDocument(target, `${A1}/answers/secret-answer`, {
    itemId: "ask-slot",
    choice: "30분 간격",
    memo: "A만 아는 메모",
    byUid: PEOPLE.seojin.uid,
    byEmail: PEOPLE.seojin.email,
    byName: PEOPLE.seojin.name,
    at: new Date(),
  });

  // 고객 B 의 서마루는 자기 현황판과 자기 그림을 본다.
  await signIn(page, PEOPLE.maru);
  await expect(page).toHaveURL(`/p/${PROJECT_B1}`);
  await unfoldBoard(page);
  await expect(page.locator(".reel img")).toHaveCount(2);
  await net.settle();
  await net.expectNowhere([PROJECT_A1, PROJECT_A2, "모퉁이빵집", PEOPLE.seojin.email, "예약 시간을 고르는", "받으러 오는 시간", "A만 아는 메모", "m-cart-before"]);
  for (const r of storage) expect(decodeURIComponent(r.url())).toContain(`boardProjects/${PROJECT_B1}/media/`);
  await expectNoTokenUrls(page, storage);

  // A 의 주소를 직접 열어도 그림 요청까지 가지 못한다(프로젝트 문서에서 거절).
  const before = storage.length;
  await page.goto(`/p/${PROJECT_A1}`);
  await expect(h1(page)).toHaveText("프로젝트를 찾을 수 없습니다");
  await net.settle();
  expect(storage.length).toBe(before);
  await net.expectNowhere(["모퉁이빵집", "예약 시간을 고르는", "받으러 오는 시간", "A만 아는 메모", "30분 간격"]);

  // 화면을 거치지 않고 서버에 직접: B 의 로그인 표로 A 의 그림 · 영상 · 항목 · 답 · 그림 정보를 달라고 한다.
  const maru = await tokenFor(PEOPLE.maru.email, PEOPLE.maru.password);
  const seojin = await tokenFor(PEOPLE.seojin.email, PEOPLE.seojin.password);
  for (const name of ["m-login.png", "m-cart-after.png", "m-time.webm", "m-time.poster.png", "m-opt-30min.png"]) {
    const path = `${A1}/media/${name}`;
    const denied = await fetchFile(path, maru);
    expect(denied.status, `B → ${name}`).toBe(403);
    expect(Buffer.from(denied.bytes).toString("latin1")).not.toMatch(/PNG|webm/);
    // 로그인 없이도 거절된다.
    expect((await fetchFile(path)).status, `로그인 없이 → ${name}`).toBe(403);
    // 같은 요청을 A 의 멤버가 하면 파일이 온다(주소가 틀려서 거절된 것이 아니다).
    const allowed = await fetchFile(path, seojin);
    expect(allowed.status, `A → ${name}`).toBe(200);
    expect(allowed.bytes.length).toBeGreaterThan(500);
  }
  expect(Buffer.from((await fetchFile(`${A1}/media/m-login.png`, seojin)).bytes.subarray(1, 4)).toString("latin1")).toBe("PNG");
  for (const path of [A1, `${A1}/items/ask-slot`, `${A1}/items/done-login`, `${A1}/answers/secret-answer`, `${A1}/answers/past-login`, `${A1}/media/m-login`]) {
    expect(await readStatus(maru, path), `B → ${path}`).toBe(403);
    expect(await readStatus(seojin, path), `A → ${path}`).toBe(200);
  }
  // 반대쪽도 같다: A 의 사람은 B 의 그림을 받지 못한다.
  expect((await fetchFile(`boardProjects/${PROJECT_B1}/media/m-shelf.png`, seojin)).status).toBe(403);
  expect((await fetchFile(`boardProjects/${PROJECT_B1}/media/m-shelf.png`, maru)).status).toBe(200);
  // 꺼 둔 사람(명단에는 남아 있음)도 받지 못한다.
  const former = await tokenFor(PEOPLE.former.email, PEOPLE.former.password);
  expect((await fetchFile(`${A1}/media/m-login.png`, former)).status).toBe(403);
  expect(net.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
});

test("(호) 관리자의 「고객 화면 보기」는 읽기만 한다: 답하는 칸 대신 한 줄, 쓰기 요청 0건", async ({ page }) => {
  // 고객이 답 하나를 보내 둔 상태.
  await setDocument(target, `${A1}/answers/by-customer`, {
    itemId: "ask-soldout",
    choice: "목록에서 숨기기",
    memo: "",
    byUid: PEOPLE.seojin.uid,
    byEmail: PEOPLE.seojin.email,
    byName: PEOPLE.seojin.name,
    at: new Date(),
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  const net = watch(page);
  const storage = storageRequests(page);
  await signIn(page, ADMIN, `/p/${PROJECT_A1}`);
  await unfoldBoard(page);
  await expect(page.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();

  // 고객이 보는 것과 같은 내용.
  await expect(h1(page)).toHaveText("지금은 예약 시간을 고르는 화면을 만들고 있습니다");
  await expect(left(page)).toHaveText("1개 답 기다림");
  await slideReel(page);
  await expect(page.locator(".reel img")).toHaveCount(6);
  // 답한 질문은 접혀 있다(고객이 보는 것과 같다). 펼치면 둘 다 보인다.
  await expect(page.locator("#ask h4")).toHaveText(["받으러 오는 시간을 몇 분 간격으로 고르게 할까요?"]);
  await asked(page).click();
  await expect(page.locator("#ask h4")).toHaveText([
    "받으러 오는 시간을 몇 분 간격으로 고르게 할까요?",
    "다 팔린 빵은 목록에서 어떻게 보여 드릴까요?",
  ]);
  await expect(records(page)).toHaveCount(4);
  await expect(page.getByText("관리자로 보고 있습니다. 고객에게 보이는 화면과 같습니다.")).toBeVisible();

  // 답하는 칸이 없다. 질문마다 조용한 한 줄.
  await expect(page.getByText("관리자는 답을 보낼 수 없습니다", { exact: true })).toHaveCount(2);
  await expect(page.locator("#ask form, #ask input, #ask textarea, #ask .btn")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "보내기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "다시 고르기" })).toHaveCount(0);
  // 선택지는 읽을 수 있고, 고객이 보낸 답도 보인다.
  await expect(question(page, "ask-slot")).toContainText("30분 간격추천");
  // 질문의 이유와 선택지의 설명은 화면에 없다(자료에는 있다).
  await expect(page.locator("#ask")).not.toContainText("「받으러 올 시간 고르기」 화면을 만들고 있어서");
  await expect(question(page, "ask-soldout").locator(".sent-h")).toHaveText("윤서진 님이 보냈습니다");
  await expect(question(page, "ask-soldout").locator(".sent-b")).toHaveText("목록에서 숨기기");

  // 크게 보기는 된다(읽기).
  await page.getByRole("button", { name: "주문 내역 화면 크게 보기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await net.settle();
  // 쓰기 요청이 하나도 없다: 답도, 열람 기록도.
  expect(writes(net)).toEqual([]);
  expect(net.requests.filter((r) => !/^(GET|OPTIONS) /.test(r) && r.includes(`:${target.storage!.port}/`))).toEqual([]);
  expect(await listDocuments(target, `${A1}/events`)).toHaveLength(0);
  expect(await answersOf()).toHaveLength(1);
  await expectNoTokenUrls(page, storage);
  expect(net.errors).toEqual([]);

  // 화면을 거치지 않고 관리자의 로그인 표로 답을 만들려 해도 규칙이 거절한다.
  const token = await tokenFor(ADMIN.email, ADMIN.password);
  const res = await fetch(
    `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents/${A1}/answers`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { itemId: { stringValue: "ask-slot" }, choice: { stringValue: "30분 간격" }, memo: { stringValue: "" } } }),
    },
  );
  expect(res.status).toBe(403);
});

test("(교) 판을 다시 올려도 답은 그대로다. 목록의 「확인해 주실 것」 건수는 올릴 때 답을 세어 맞춘다", async ({ page }) => {
  await openBoard(page, PEOPLE.seojin);
  await question(page, "ask-slot").getByRole("radio", { name: /30분 간격/ }).check();
  await question(page, "ask-slot").getByRole("button", { name: "보내기" }).click();
  await expect(left(page)).toHaveText("1개 답 기다림");
  const before = JSON.stringify(await listDocuments(target, `${A1}/answers`));
  const members = JSON.stringify((await getDocumentFields(target, A1))!.memberEmails);
  const events = JSON.stringify(await listDocuments(target, `${A1}/events`));

  await page.waitForLoadState("networkidle");
  const { plan, uploaded } = await publishDir(target, EXAMPLE_DIR);
  // 바뀐 파일이 없으므로 다시 올린 파일도 없다.
  expect(uploaded).toBe(0);
  expect(plan.summary).toMatchObject({ items: 17, itemsNew: 0, itemsRemoved: 0, media: 13, mediaRemoved: 0, askOpen: 1 });
  await publishDir(target, EXAMPLE_DIR);

  expect(JSON.stringify(await listDocuments(target, `${A1}/answers`))).toBe(before);
  expect(JSON.stringify((await getDocumentFields(target, A1))!.memberEmails)).toBe(members);
  expect(JSON.stringify(await listDocuments(target, `${A1}/events`))).toBe(events);

  await page.goto("/");
  await expect(page.locator("ol.list > li").first()).toContainText("확인해 주실 것 1건");
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await unfoldBoard(page);
  await expect(left(page)).toHaveText("1개 답 기다림");
  await expect(records(page)).toHaveCount(4);
  await expect(records(page).first()).toContainText("30분 간격");
  await expect(page.locator(".reel img").first()).toBeVisible();
});

test("(규) 답하면 목록의 건수도 바로 준다: 판을 다시 올리지 않아도, 새로 고쳐도. 다시 세는 것은 건수가 남은 진행 중 프로젝트뿐이다", async ({ page }) => {
  const net = watch(page);
  // 처음 목록: 판을 올릴 때의 값 그대로 2건.
  await signIn(page, PEOPLE.seojin);
  await expect(page.locator("ol.list > li").first()).toContainText("확인해 주실 것 2건");
  await net.settle();
  // 다시 세려고 읽은 것은 건수가 남은 진행 중 프로젝트(A1)의 질문과 답뿐이다. 끝난 프로젝트(A2)는 읽지 않는다.
  const recount = () => net.requests.filter((r) => r.includes(":runQuery") && (r.includes('"collectionId":"items"') || r.includes('"collectionId":"answers"')));
  expect(recount()).toHaveLength(2);
  for (const r of recount()) expect(r).toContain(PROJECT_A1);
  expect(recount().some((r) => r.includes('"collectionId":"items"') && r.includes('"stringValue":"ask"'))).toBe(true);
  expect(net.requests.filter((r) => r.includes(PROJECT_A2) && !r.includes(":runQuery"))).toEqual([]);

  // 현황판에서 하나 답하고 「내 프로젝트」로 돌아오면 바로 1건이다. 돌아올 때 서버에 더 묻지 않는다.
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await expect(left(page)).toHaveText("2개 답 기다림");
  await question(page, "ask-slot").getByRole("radio", { name: /30분 간격/ }).check();
  await question(page, "ask-slot").getByRole("button", { name: "보내기" }).click();
  await expect(left(page)).toHaveText("1개 답 기다림");
  await net.settle();
  const asked = net.requests.length;
  await page.getByRole("link", { name: "내 프로젝트" }).click();
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
  await expect(page.locator("ol.list > li").first()).toContainText("확인해 주실 것 1건");
  await expect(page.locator("ol.list > li").first()).not.toContainText("2건");
  expect(net.requests.slice(asked).filter((r) => r.includes(`:${target.firestore.port}/`))).toEqual([]);

  // 판을 다시 올리지 않았으므로 프로젝트 문서의 값은 아직 2다. 새로 고쳐도 목록은 답을 세어 1건을 보인다.
  expect((await getDocumentFields(target, A1))!.askOpen).toEqual({ integerValue: "2" });
  await page.goto("/");
  await expect(page.locator("ol.list > li").first()).toContainText("확인해 주실 것 1건");

  // 나머지 하나도 답하면 목록에서 건수가 사라진다(새로 고친 뒤에도).
  await page.getByRole("link", { name: /모퉁이빵집 예약 주문 앱/ }).click();
  await question(page, "ask-soldout").getByRole("radio").first().check();
  await question(page, "ask-soldout").getByRole("button", { name: "보내기" }).click();
  await expect(left(page)).toHaveCount(0);
  await page.getByRole("link", { name: "내 프로젝트" }).click();
  await expect(page.locator("ol.list > li").first()).not.toContainText("확인해 주실 것");
  await page.goto("/");
  await expect(h1(page)).toHaveText("맡기신 프로젝트입니다");
  await expect(page.locator("ol.list > li").first()).not.toContainText("확인해 주실 것");
  expect(net.errors).toEqual([]);
});

test("(구) 정할 것이 없는 판: 「고객님께서 해 주실 일」은 한 줄이다. 끝난 프로젝트에는 일정도 없다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.maru, PROJECT_B1);
  await expect(left(page)).toHaveCount(0);
  await expect(page.locator("#ask")).toHaveCount(0);
  // 답이 없으면 기록 칸도 없다. 주차만 있으면 일정에는 막대만 있다.
  await expect(page.locator("#log")).toHaveCount(0);
  await expect(page.locator("#when .weekbar > span")).toHaveCount(5);
  await expect(page.locator("#when .it")).toHaveCount(0);
  await expect(page.locator(".past")).toHaveCount(0);
  await net.settle();
  expect(net.errors).toEqual([]);

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(h1(page)).toHaveText("로그인");
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A2}`);
  await expect(h1(page)).toHaveText("끝난 프로젝트입니다");
  await expect(page.locator("#when, #ask, #log, #guide, .reel")).toHaveCount(0);
  await expect(page.locator(".rows h3")).toHaveText(["끝난 일"]);
  await expect(page.locator(".nx")).toHaveCount(0);
  await expect(page.locator("#progress > .more > summary .morel")).toHaveText(/^끝난 일 \d+개 보기/);
  await expect(page.locator("#you")).toHaveText("지금은 해 주실 일이 없습니다");
});

test("(두) 배정된 고객은 「진행해 주실 절차」를 순서대로 보고, 「자주 묻는 질문」은 눌러서(키보드로도) 답을 펼친다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.dohyun);

  await expect(page.locator("main h2")).toHaveText(["고객님께서 해 주실 일", "칸코테크 작업 현황", "정한 것 기록"]);
  await expect(page.locator("#progress h3")).toHaveText(["만드는 중", "이번에 만든 화면", "남은 일", "일정", "끝난 일"]);
  await expect(page.locator("#you h3")).toHaveText(["결정해 주실 사항 2개 답 기다림", "진행해 주실 절차 1 / 3"]);
  const steps = page.locator("#guide > ol > li");
  // 남은 단계는 모두 본문까지 보인다. 끝난 단계는 「끝난 단계 1개 보기」 한 줄에 접혀 있다.
  await expect(steps.locator("summary")).toHaveText(["2스토어 계정", "3가게 태블릿"]);
  await expect(page.locator("#guide .tx:visible")).toHaveCount(2);
  await expect(page.locator("#guide > .asked")).toHaveText("끝난 단계 1개 보기");
  await expect(steps.nth(0).locator("h5")).toHaveText("신청에 필요한 것");
  await expect(steps.nth(0).locator("ul li")).toHaveText(["가게 메일로 가입합니다.", "사업자등록증", "해외 결제가 되는 카드"]);

  await page.locator("#faq-all > summary").click();
  const entries = page.locator("#faq .fold");
  await expect(page.locator("#faq .faqg > h3")).toHaveText(FAQ.map((g) => g.title));
  await expect(page.locator("#faq .fold > summary")).toHaveText(FAQ.flatMap((g) => g.entries.map((e) => e.q)));
  await expect(page.locator("#faq .fold[open]")).toHaveCount(0);
  const answer = page.getByText(FAQ[0].entries[0].a);
  await expect(answer).toBeHidden();
  await entries.nth(0).locator("summary").click();
  await expect(answer).toBeVisible();
  await entries.nth(1).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(FAQ[0].entries[1].a)).toBeVisible();
  // 다른 질문을 열어도 앞의 답은 그대로 있고, 다시 누르면 접힌다.
  await expect(answer).toBeVisible();
  await entries.nth(0).locator("summary").click();
  await expect(answer).toBeHidden();

  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(루) 다른 고객사의 사람은 그 준비 목록을 화면에서도 응답에서도 받지 못한다. 넣지 않은 프로젝트에는 그 칸이 없다", async ({ page }) => {
  const net = watch(page);
  const markers = ["가게 태블릿", "신청에 필요한 것"];
  await signIn(page, PEOPLE.maru);
  await expect(page).toHaveURL(`/p/${PROJECT_B1}`);
  await expect(page.locator(".nx .now")).toBeVisible();
  await expect(page.locator("#guide")).toHaveCount(0);

  await page.goto(`/p/${PROJECT_A1}`);
  await expect(h1(page)).toHaveText("프로젝트를 찾을 수 없습니다");
  await expect(page.locator("#guide, #faq")).toHaveCount(0);
  await net.expectNowhere(markers);

  // 화면을 거치지 않고 직접 물어도 거절된다. 같은 요청을 배정된 사람이 하면 온다.
  expect(await readStatus(await tokenFor(PEOPLE.maru.email, PEOPLE.maru.password), A1)).toBe(403);
  expect(await readStatus(await tokenFor(PEOPLE.dohyun.email, PEOPLE.dohyun.password), A1)).toBe(200);
});

test("(무) 끝난 프로젝트에는 「진행해 주실 절차」가 없고 「자주 묻는 질문」은 남는다", async ({ page }) => {
  await patchDocument(target, `boardProjects/${PROJECT_A2}`, {
    guide: [{ title: "가게 사진", body: "보내 주십시오." }],
  });
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A2}`);
  await expect(h1(page)).toHaveText("끝난 프로젝트입니다");
  await expect(page.locator("#faq .fold")).toHaveCount(FAQ.flatMap((g) => g.entries).length);
  await expect(page.locator("#guide")).toHaveCount(0);
});

test("(부) 「자주 묻는 질문」은 공용: 두 고객사가 글자까지 같은 글을 본다. 예전 문서에 남은 faq 는 그리지 않는다. 서로의 판은 여전히 보지 못한다", async ({ browser }) => {
  // 예전 판 올리기가 남긴 값. 다시 올리기 전에도 화면에 나오면 안 된다.
  await patchDocument(target, A1, { faq: [{ q: "모퉁이빵집만의 질문인가요?", a: "모퉁이빵집만의 답입니다." }] });
  const wanted = FAQ.map((g) => ({ title: g.title, entries: g.entries.map((e) => ({ q: e.q, a: proseBlocks(e.a).flatMap((b) => (b.kind === "faq" ? [b.line] : b.kind === "list" ? b.lines : [b.lines.join("\n")])) })) }));

  for (const [who, mine, other] of [
    [PEOPLE.dohyun, PROJECT_A1, PROJECT_B1],
    [PEOPLE.maru, PROJECT_B1, PROJECT_A1],
  ] as const) {
    const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul" });
    trackRequests(ctx);
    const page = await ctx.newPage();
    await signIn(page, who, `/p/${mine}`);
    await expect(page.locator("#faq")).toBeVisible();
    const seen = await page.locator("#faq .faqg").evaluateAll((groups) =>
      groups.map((g) => ({
        title: g.querySelector("h3")!.textContent,
        entries: Array.from(g.querySelectorAll("details.fold")).map((d) => ({ q: d.querySelector("h4")!.textContent, a: Array.from(d.querySelectorAll("p, li")).map((x) => x.textContent) })),
      })),
    );
    expect(seen).toEqual(wanted);

    await page.goto(`/p/${other}`);
    await expect(h1(page)).toHaveText("프로젝트를 찾을 수 없습니다");
    await expect(page.locator("#faq")).toHaveCount(0);
    expect(await readStatus(await tokenFor(who.email, who.password), `boardProjects/${other}`)).toBe(403);
    await waitForQuiet(ctx, 5_000);
    await ctx.close();
  }
});

test("(수) 배치: 맨 위에 이름 · 상태 · 단계 줄, 그 아래 한 줄로 해 주실 일 → 작업 현황 → 기록 → 자주 묻는 질문. PC 와 폰이 같은 순서다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, PEOPLE.dohyun, `/p/${PROJECT_A1}`);
  await expect(page.locator(".hero .pjn")).toHaveText("모퉁이빵집 예약 주문 앱 · 모퉁이빵집");
  await expect(page.locator(".stages .nm")).toHaveText(["화면 설계", "화면 만들기", "결제 · 알림", "가게용 화면", "스토어 등록"]);
  await expect(page.locator('.stages [aria-current="step"]')).toHaveText("지금 단계: 화면 만들기2~3주차");
  await expect(page.locator(".stages .done .nm")).toHaveText(["화면 설계"]);
  await expect(page.locator(".stp")).toHaveText("2 / 5 단계 · 화면 만들기 · 다음은 결제 · 알림(4주차)");
  // 끝난 일은 최근 것이 위.
  await expect(page.locator(".rows.done .t").first()).toHaveText("간편 로그인");

  const boxes = async () => {
    const [prog, you, log, faq] = await Promise.all(["#progress", "#you", "#log", "#faq"].map(async (s) => (await page.locator(s).boundingBox())!));
    return { prog, you, log, faq };
  };
  const wide = await boxes();
  // 카드 넷과 제목이 같은 왼쪽 선 · 같은 폭(760)에 선다.
  for (const b of Object.values(wide)) expect([b.x, b.width]).toEqual([260, 760]);
  expect((await h1(page).boundingBox())!.x).toBe(260);
  expect((await page.locator(".stages").boundingBox())!.width).toBe(760);
  expect(wide.you.y).toBeLessThan(450);
  expect(wide.prog.y).toBe(wide.you.y + wide.you.height + 16);
  expect(wide.log.y).toBeGreaterThanOrEqual(wide.prog.y + wide.prog.height);
  expect(wide.faq.y).toBeGreaterThanOrEqual(wide.log.y + wide.log.height);
  // 연회색 바탕에 흰 카드 넷(기록이 있는 프로젝트). 둥근 모서리만 있고 테두리 · 그림자는 없다. 단계를 말하는 한 줄과 카드 사이는 40.
  const cards = () => page.locator(".card").evaluateAll((els) => els.map((el) => { const c = getComputedStyle(el); return [el.id, c.backgroundColor, c.borderTopWidth, c.boxShadow, c.borderTopLeftRadius]; }));
  expect(await cards()).toEqual(["you", "progress", "log", "faq"].map((id) => [id, "rgb(255, 255, 255)", "0px", "none", "18px"]));
  const back = () => page.locator(".board").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await back()).toBe("rgb(242, 242, 245)");
  expect(await page.locator(".gn").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
  const gap = async () => {
    const s = (await page.locator(".stp").boundingBox())!;
    return Math.round((await boxes()).you.y - s.y - s.height);
  };
  expect(await gap()).toBe(40);
  // 어두운 화면: 카드가 바탕보다 밝은 남색이고 여전히 테두리 · 그림자가 없다.
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await back()).toBe("rgb(11, 16, 34)");
  expect((await cards()).every((c) => c[1] === "rgb(18, 24, 52)" && c[2] === "0px" && c[3] === "none")).toBe(true);
  await page.emulateMedia({ colorScheme: "light" });

  await page.setViewportSize({ width: 400, height: 844 });
  const narrow = await boxes();
  await expect(page.locator(".stp")).toBeVisible();
  expect(narrow.prog.y).toBeGreaterThanOrEqual(narrow.you.y + narrow.you.height);
  expect([narrow.you.x, narrow.you.width]).toEqual([18, 364]);
  expect(await gap()).toBe(28);
  expect(narrow.faq.y).toBeGreaterThan(narrow.prog.y + narrow.prog.height);
  await expectNoSideScroll(page);
});

test("(므) 해 주실 일이 0개면 한 줄로 접히고 작업 현황이 맨 위로 온다. 보는 동안 마지막 답을 보내면 자리는 그대로고, 다시 열면 바뀐다", async ({ page }) => {
  const net = watch(page);
  const ids = () => page.locator(".card").evaluateAll((els) => els.map((el) => el.id));
  const step = (title: string, done: boolean) => ({ title, body: `${title} 설명입니다.`, done });
  // 질문은 남았고 절차는 다 끝남 → 아직 위.
  await patchDocument(target, A1, { guide: [step("가", true), step("나", true)] });
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  const [slot, soldout] = [question(page, "ask-slot"), question(page, "ask-soldout")];
  await expect(page.locator("#you > h2")).toHaveText("고객님께서 해 주실 일");
  expect(await ids()).toEqual(["you", "progress", "log", "faq"]);
  for (const q of [slot, soldout]) {
    await q.getByRole("radio").first().check();
    await q.getByRole("button", { name: "보내기" }).click();
    await expect(q.locator(".sent")).toBeFocused();
  }
  await expect(page.locator("#you .none")).toHaveText("해 주실 일을 모두 마치셨습니다");
  expect(await ids()).toEqual(["you", "progress", "log", "faq"]);

  await page.reload();
  const fold = page.locator("#you > .more > summary");
  await expect(fold).toHaveText("해 주실 일을 모두 마치셨습니다보낸 답 2개 보기접기");
  expect(await ids()).toEqual(["progress", "you", "log", "faq"]);
  await expect(page.locator("#ask")).toBeHidden();
  expect((await page.locator("#you").boundingBox())!.height).toBeLessThan(90);
  // 접힌 줄을 펼치면 보낸 답이 있고, 다시 골라 보내도 카드는 제자리다.
  await fold.focus();
  await page.keyboard.press("Enter");
  await slot.locator("summary").click();
  await slot.getByRole("button", { name: "다시 고르기" }).click();
  await slot.getByRole("radio").last().check();
  await slot.getByRole("textbox").fill("20분 간격");
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent-b")).toHaveText("다른 의견20분 간격");
  expect(await ids()).toEqual(["progress", "you", "log", "faq"]);

  // 안 끝난 절차가 하나라도 있으면 다시 위로. 끝낸 것이 0이면 막대는 비어 있다.
  await patchDocument(target, A1, { guide: [step("가", false), step("나", false)] });
  await page.reload();
  await expect(page.locator("#guide .cnt")).toHaveText("0 / 2");
  expect(await ids()).toEqual(["you", "progress", "log", "faq"]);
  expect(await page.locator("#guide .bar i").evaluate((el) => el.getBoundingClientRect().width)).toBe(0);
  await patchDocument(target, A1, { guide: [step("가", true), step("나", false)] });
  await page.reload();
  await expect(page.locator("#guide .cnt")).toHaveText("1 / 2");
  const half = await page.locator("#guide .bar").evaluate((el) => el.firstElementChild!.getBoundingClientRect().width / el.getBoundingClientRect().width);
  expect(half).toBeCloseTo(0.5, 2);
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(브) 질문은 회색 칸에 Q1 · Q2, 「보내기」는 처음부터 보이되 고르기 전에는 누를 수 없다. 파랑은 지금 할 절차에만", async ({ page }) => {
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  await expect(page.locator("#ask .qn")).toHaveText(["Q1", "Q2"]);
  const color = (sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  expect(await color("#ask .qn", "background-color")).toBe("rgb(236, 236, 240)");
  expect(await color("#ask .q", "background-color")).toBe("rgb(247, 247, 249)");
  expect(await color("#ask .pill", "color")).toBe("rgb(191, 72, 0)");
  expect(await color("#guide .cur .n", "background-color")).toBe("rgb(0, 113, 227)");
  await expect(page.locator("#guide .cur")).toHaveCount(1);
  expect(await color(".nx .now .when", "color")).toBe("rgb(110, 110, 115)");
  const slot = question(page, "ask-slot");
  const send = slot.getByRole("button", { name: "보내기" });
  await expect(send).toBeVisible();
  await expect(send).toBeDisabled();
  await slot.getByRole("radio").first().check();
  await expect(send).toBeEnabled();
});

test("(우) 준비 단계의 링크를 누르면 접혀 있던 「자주 묻는 질문」이 펼쳐지고 그 질문으로 내려가 펼쳐진다(키보드로도). 없는 질문을 가리키면 글 그대로다", async ({ page }) => {
  const net = watch(page);
  await openBoard(page, PEOPLE.dohyun);
  const q = "구글 개발자 계정은 어떻게 만드나요?";
  // 끝난 「가게 사진」은 접힌 줄 속에 있어 목록 맨 앞은 「스토어 계정」이다.
  const step = page.locator("#guide > ol > li").nth(0);
  await expect(page.locator("#faq-all")).not.toHaveAttribute("open", "");
  const link = step.getByRole("link", { name: `자주 묻는 질문 「${q}」 보기` });
  await expect(step).not.toContainText("자세한 내용은 아래");
  const entry = page.locator("#faq .fold", { hasText: q }).first();
  await expect(entry).not.toHaveAttribute("open", "");
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(entry).toHaveAttribute("open", "");
  await expect(entry.locator("summary")).toBeFocused();
  await expect(entry.locator("summary")).toBeInViewport();
  await expect.poll(() => entry.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(200);
  await expect(page.locator("#faq .fold[open]")).toHaveCount(1);
  // 다른 프로젝트로 가거나 새로 읽지 않는다.
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT_A1}#faq-\\d+$`));

  const line = "자세한 내용은 아래 「자주 묻는 질문」의 「없는 질문인가요?」를 봐 주십시오.";
  await patchDocument(target, A1, { guide: [{ title: "가게 사진", body: line }] });
  await page.reload();
  await expect(page.locator("#guide .tx")).toHaveText(line);
  await expect(page.locator("#guide .tx a")).toHaveCount(0);
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(추) 채운 버튼은 화면에 하나: 처음에는 없고, 가장 나중에 손댄 질문의 「보내기」만 채워진다. 먼저 고른 것은 그대로 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openBoard(page, PEOPLE.seojin);
  await expect(page.locator(".btn")).toHaveCount(0);
  const [slot, soldout] = [question(page, "ask-slot"), question(page, "ask-soldout")];
  await slot.getByRole("radio", { name: /30분 간격/ }).check();
  await slot.getByRole("textbox").fill("적던 메모");
  await expect(slot.locator(".btn")).toHaveCount(1);
  // 다른 질문을 손대도 누르던 자리가 밀리지 않는다.
  const spot = () => soldout.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await spot();
  await soldout.getByRole("radio").first().check();
  expect(await spot()).toBe(before);
  await expect(page.locator(".btn")).toHaveCount(1);
  await expect(soldout.locator(".btn")).toHaveText("보내기");
  await expect(slot.getByRole("radio", { name: /30분 간격/ })).toBeChecked();
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent-b")).toHaveText("30분 간격메모: 적던 메모");
  await expect(soldout.getByRole("radio").first()).toBeChecked();
  expect(await answersOf()).toHaveLength(1);
});

test("(그) 처음에는 지금 할 것만: 진행은 「지금」「다음」 두 줄, 질문은 첫 질문만, 준비는 남은 단계 모두(끝난 단계는 한 줄). 「보기」를 누르면 나머지가 펼쳐지고 다시 누르면 접힌다", async ({ page }) => {
  const step = (title: string, done = false) => ({ title, body: `${title} 설명입니다.`, ...(done ? { done } : {}) });
  await patchDocument(target, A1, { guide: [step("가", true), step("나"), step("다", true), step("라"), step("마"), step("바")] });
  const items = await listDocuments(target, `${A1}/items`);
  const many = (kind: string) => items.filter((d) => stringOf(d.fields.kind) === kind).length;
  const net = watch(page);
  const storage = storageRequests(page);
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);

  // 진행
  const prog = page.locator("#progress");
  await expect(prog.locator(".nx .when")).toHaveText(["지금", /^다음 · /]);
  await expect(prog.locator(".rows, .reel").first()).toBeHidden();
  const more = prog.locator("> .more > summary");
  await expect(more.locator(".shut")).toBeVisible();
  await expect(more).toHaveText(`전체 일정 · 끝난 일 ${many("done")}개 보기접기`);
  // 접혀 있는 그림은 받지 않는다.
  await net.settle();
  expect(storage.filter((r) => decodeURIComponent(r.url()).includes("m-cart-"))).toEqual([]);
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(prog.locator(".rows.done")).toBeVisible();
  await expect(more.locator(".open")).toBeVisible();
  await expect(prog.locator(".rows.todo .it")).toHaveCount(many("todo") - 1);
  await more.click();
  await expect(prog.locator(".rows.done")).toBeHidden();

  // 결정해 주실 사항
  const [slot, soldout] = [question(page, "ask-slot"), question(page, "ask-soldout")];
  await expect(slot.locator(".opts")).toBeVisible();
  await expect(soldout.locator("h4")).toBeVisible();
  await expect(soldout.locator(".opts")).toBeHidden();
  await soldout.locator("summary").click();
  await soldout.getByRole("radio").first().check();
  await soldout.getByRole("textbox").fill("적던 메모");
  // 접었다 펼쳐도 고른 것과 적은 글이 남는다.
  await soldout.locator("summary").click();
  await expect(soldout.locator(".opts")).toBeHidden();
  await soldout.locator("summary").click();
  await expect(soldout.getByRole("textbox")).toHaveValue("적던 메모");
  await soldout.locator("summary").click();
  // 답을 보낸 질문은 펼친 채 남는다. 손으로 접은 질문은 접힌 그대로다.
  await slot.getByRole("radio").first().check();
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent")).toBeVisible();
  await expect(soldout.locator(".opts")).toBeHidden();

  // 진행해 주실 절차
  const guide = page.locator("#guide");
  await expect(guide.locator(".cnt")).toHaveText("2 / 6");
  await expect(guide.locator("summary:visible")).toHaveText(["2나", "4라", "5마", "6바"]);
  await expect(guide.locator(".tx:visible")).toHaveText(["나 설명입니다.", "라 설명입니다.", "마 설명입니다.", "바 설명입니다."]);
  const rest = guide.locator("> .asked");
  await expect(rest).toHaveText("끝난 단계 2개 보기");
  await rest.click();
  await expect(guide.locator("summary:visible")).toHaveText(["2나", "4라", "5마", "6바", "✓가", "✓다"]);
  await expect(rest).toHaveText("끝난 단계 접기");
  await rest.click();
  await expect(guide.locator("summary:visible")).toHaveCount(4);

  // 자주 묻는 질문
  const faq = page.locator("#faq");
  await expect(faq.locator(".fold:visible")).toHaveCount(0);
  await expect(faq.locator("#faq-all > summary")).toHaveText(`자주 묻는 질문 ${FAQ.flatMap((g) => g.entries).length}개 보기접기`);
  await faq.locator("#faq-all > summary").click();
  await expect(faq.locator(".faqg h3:visible")).toHaveCount(3);
  await faq.locator("#faq-all > summary").click();
  await expect(faq.locator(".fold:visible")).toHaveCount(0);

  // 새로 고치면 답 안 한 첫 질문이 펼쳐지고, 답한 질문은 「답한 질문 1개 보기」 한 줄로 접힌다. 펼치면 ✓ 와 제목만.
  await page.reload();
  await expect(soldout.locator(".opts")).toBeVisible();
  await expect(slot).toHaveCount(0);
  await asked(page).click();
  await expect(slot.locator(".sent")).toBeHidden();
  await expect(slot.locator("summary")).toHaveText("✓받으러 오는 시간을 몇 분 간격으로 고르게 할까요?");
  // 마지막 질문까지 답하면 수가 사라진다.
  await soldout.getByRole("radio").first().check();
  await soldout.getByRole("button", { name: "보내기" }).click();
  await expect(left(page)).toHaveCount(0);
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(느) 답을 보내면 그다음 답 안 한 질문이 펼쳐진다", async ({ page }) => {
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  const [slot, soldout] = [question(page, "ask-slot"), question(page, "ask-soldout")];
  await expect(soldout.locator(".opts")).toBeHidden();
  await slot.getByRole("radio").first().check();
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent")).toBeFocused();
  await expect(soldout.locator(".opts")).toBeVisible();
});

test("(투) 빈 상태: 빈 프로젝트, 질문만 있는 프로젝트, 다 끝낸 준비 단계, 모두 답한 뒤, 끝난 프로젝트", async ({ page }) => {
  const nothing = "지금은 해 주실 일이 없습니다";
  const empty = "아직 올린 진행 내용이 없습니다. 작업을 시작하면 여기에 올려 드립니다.";
  const base = `boardProjects/${PROJECT_B1}`;
  const wipe = async () => {
    for (const d of await listDocuments(target, `${base}/items`)) await deleteDocument(target, `${base}/items/${d.id}`);
  };
  await wipe();
  await patchDocument(target, base, { headline: "프로젝트를 준비하고 있습니다", week: 0, weeksTotal: 0 });
  await signIn(page, PEOPLE.maru, `/p/${PROJECT_B1}`);
  await expect(page.locator("#progress")).toHaveText(`칸코테크 작업 현황${empty}`);
  await expect(page.locator("#you")).toHaveText(nothing);
  await expect(page.locator(".stages, .hero .say, #log")).toHaveCount(0);
  await expect(page.locator("#faq .fold")).toHaveCount(FAQ.flatMap((g) => g.entries).length);
  await expectNoSideScroll(page);

  // 질문만 있음(선택지 없는 질문은 메모 칸이 바로 열려 있다)
  await setDocument(target, `${base}/items/ask-only`, { kind: "ask", title: "가게 이름을 어떻게 적을까요?", when: "", order: 1, mediaIds: [], options: [] });
  await page.reload();
  await expect(page.locator("#progress")).toHaveText(`칸코테크 작업 현황${empty}`);
  await expect(left(page)).toHaveText("1개 답 기다림");
  const only = question(page, "ask-only");
  await expect(only.getByRole("radio")).toHaveCount(0);
  await only.getByRole("button", { name: "보내기" }).click();
  await expect(only.getByRole("alert")).toHaveText("내용을 적어 주세요.");
  await only.getByRole("textbox").fill("느루서점");
  await only.getByRole("button", { name: "보내기" }).click();
  // 모두 답하면 한 줄로 줄고, 보낸 답은 다시 고를 수 있게 남는다.
  await expect(page.locator("#you .none")).toHaveText("해 주실 일을 모두 마치셨습니다");
  await expect(only.locator(".sent")).toBeFocused();
  await expect(only.getByRole("button", { name: "다시 고르기" })).toBeVisible();

  // 다시 열면 한 줄로 접혀 있고, 펼치면 보낸 답을 다시 고를 수 있다.
  await page.reload();
  await expect(page.locator("#you > .more > summary")).toHaveText("해 주실 일을 모두 마치셨습니다보낸 답 1개 보기접기");
  await expect(only).toBeHidden();

  // 준비 단계가 전부 끝남
  await wipe();
  await patchDocument(target, base, { guide: [{ title: "가", body: "나", done: true }] });
  await page.reload();
  await expect(page.locator("#you")).toHaveText("해 주실 일을 모두 마치셨습니다");

  // 끝난 프로젝트: 단계는 전부 끝남, 할 일 없음
  await patchDocument(target, base, { state: "끝남", stages: [{ title: "설계", now: true }, { title: "제출" }], guide: [{ title: "가", body: "나" }] });
  await page.reload();
  await expect(h1(page)).toHaveText("끝난 프로젝트입니다");
  await expect(page.locator("#progress")).toHaveText("칸코테크 작업 현황남겨 둔 진행 내용이 없습니다.");
  await expect(page.locator("#you")).toHaveText(nothing);
  await expect(page.locator(".stages .done")).toHaveCount(2);
  await expect(page.locator(".stages .now")).toHaveCount(0);
});

for (const width of [400, 1280]) {
  test(`(주) 폭 ${width}px: 선택지는 한 줄에 하나씩 전체 폭으로 놓이고, 줄의 어디를 눌러도 골라진다. 「기타」 자리는 「다른 의견」이 맡는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await setDocument(readTarget(), `boardProjects/${PROJECT_A1}/items/ask-print`, {
      kind: "ask", title: "어디에 인쇄하나요?", when: "", order: 30, mediaIds: [],
      options: [{ label: "A4 프린터", desc: "", recommended: false }, { label: "영수증 프린터", desc: "폭 80mm", recommended: false }, { label: "기타", desc: "메모에 적어 주세요", recommended: false }],
    });
    await openBoard(page, PEOPLE.seojin);
    const q = question(page, "ask-print");
    const rows = q.locator(".opt");
    await expect(rows).toHaveText(["A4 프린터", "영수증 프린터", "다른 의견"]);
    await q.scrollIntoViewIfNeeded();
    const list = (await q.locator(".opts").boundingBox())!;
    let bottom = list.y - 1;
    for (const row of await rows.all()) {
      const b = (await row.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(b.width - list.width)).toBeLessThan(1);
      expect(b.y).toBeGreaterThan(bottom);
      bottom = b.y + b.height;
    }

    // 줄의 오른쪽 끝을 눌러도 골라진다. 고른 줄은 색만 바뀌고 크기 · 그림자는 그대로다.
    const look = (i: number) => rows.nth(i).evaluate((el) => {
      const s = getComputedStyle(el);
      return { border: s.borderColor, back: s.backgroundColor, shadow: s.boxShadow, h: el.getBoundingClientRect().height };
    });
    const before = await look(1);
    const second = (await rows.nth(1).boundingBox())!;
    await rows.nth(1).click({ position: { x: second.width - 6, y: 6 } });
    await expect(q.getByRole("radio").nth(1)).toBeChecked();
    const after = await look(1);
    expect(after.border).not.toBe(before.border);
    expect(after.back).not.toBe(before.back);
    expect([after.shadow, after.h]).toEqual(["none", before.h]);

    // 하나만 골라진다. 「다른 의견」의 글 칸은 그 줄 바로 아래에 열린다.
    await rows.last().click();
    await expect(q.getByRole("radio", { checked: true })).toHaveCount(1);
    const last = (await rows.last().boundingBox())!;
    const box = (await q.getByRole("textbox").boundingBox())!;
    expect(box.y).toBeGreaterThan(last.y + last.height);
    expect(box.y - last.y - last.height).toBeLessThan(60);
    await expectNoSideScroll(page);
  });
}

for (const width of [320, 400, 768, 1280]) {
  test(`(누) 폭 ${width}px: 현황판 전체가 가로로 넘치지 않는다(질문을 펼친 채, 답한 뒤, 크게 보기). 콘솔 오류 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const net = watch(page);
    await openBoard(page, PEOPLE.seojin);
    await expectNoSideScroll(page);
    await page.locator("#guide > .asked").click();
    await page.locator("#faq-all > summary").click();
    for (const d of await page.locator("#guide .fold, #faq .fold").all()) {
      if (!(await d.evaluate((el: HTMLDetailsElement) => el.open))) await d.locator("summary").click();
    }
    await page.getByRole("heading", { name: "정한 것 기록" }).scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    await expectNoSideScroll(page);

    // 긴 메모를 보낸 뒤
    const q = question(page, "ask-slot");
    await q.getByRole("radio", { name: "다른 의견" }).check();
    await q.getByRole("textbox").fill(`${"평일에는 30분 간격, 주말에는 1시간 간격으로 해 주세요. ".repeat(6)}https://a-very-long-address.example.com/with/a/long/path/that/does/not/wrap/easily`);
    await q.getByRole("button", { name: "보내기" }).click();
    await expect(q.locator(".sent")).toBeVisible();
    await expectNoSideScroll(page);
    await q.getByRole("button", { name: "다시 고르기" }).click();
    await q.getByRole("radio", { name: "다른 의견" }).check();
    await q.getByRole("button", { name: "보내기" }).click();
    await expect(q.getByRole("alert")).toHaveText("내용을 적어 주세요.");
    await expectNoSideScroll(page);

    // 크게 보기
    await page.getByRole("button", { name: "장바구니 수량 버튼 고친 뒤 화면 크게 보기" }).click();
    const viewer = page.getByRole("dialog");
    await expect(viewer.locator("img")).toBeVisible();
    await expectNoSideScroll(page);
    const box = (await viewer.locator(".lb-in").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

    await net.settle();
    expect(net.errors).toEqual([]);
  });
}

test("(스) 「결정해 주실 사항」과 「진행해 주실 절차」 사이에 나눔선: 답한 질문은 한 줄로 접히고, 절차의 수는 제목 줄 오른쪽 끝 회색 글자. 한쪽 묶음만 있으면 선이 없다", async ({ page }) => {
  const net = watch(page);
  const step = (title: string, done: boolean) => ({ title, body: `${title} 설명입니다.`, done });
  // 고객이 질문 하나에 답해 둔 상태.
  await setDocument(target, `${A1}/answers/by-customer`, {
    itemId: "ask-soldout",
    choice: "목록에서 숨기기",
    memo: "",
    byUid: PEOPLE.seojin.uid,
    byEmail: PEOPLE.seojin.email,
    byName: PEOPLE.seojin.name,
    at: new Date(),
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  const [slot, soldout] = [question(page, "ask-slot"), question(page, "ask-soldout")];

  // 답 안 한 질문은 위에 그대로, 답한 질문은 접힌 한 줄.
  await expect(left(page)).toHaveText("1개 답 기다림");
  await expect(slot).toBeVisible();
  await expect(soldout).toHaveCount(0);
  await expect(asked(page)).toHaveText("답한 질문 1개 보기");
  await expect(asked(page)).toHaveAttribute("aria-expanded", "false");
  // 누르면 펼쳐지고, 「답한 질문 접기」로 닫힌다. 펼친 줄을 누르면 보낸 답이 보인다.
  await asked(page).click();
  await expect(asked(page)).toHaveText("답한 질문 접기");
  await expect(asked(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#ask h4")).toHaveText(["받으러 오는 시간을 몇 분 간격으로 고르게 할까요?", "다 팔린 빵은 목록에서 어떻게 보여 드릴까요?"]);
  await soldout.locator("summary").click();
  await expect(soldout.locator(".sent-b")).toHaveText("목록에서 숨기기");
  await asked(page).click();
  await expect(soldout).toHaveCount(0);
  await expect(asked(page)).toHaveText("답한 질문 1개 보기");

  // 나눔선 하나. 위 약 40px · 아래 약 36px. 카드는 하나.
  const split = page.locator("#you .split");
  await expect(split).toHaveCount(1);
  await expect(page.locator("#you")).toHaveCount(1);
  const [ask, line, head] = await Promise.all(["#ask", "#you .split", "#guide > .blkh"].map((s) => page.locator(s).boundingBox()));
  expect(line!.y - (ask!.y + ask!.height)).toBeCloseTo(40, -1);
  expect(head!.y - (line!.y + line!.height)).toBeCloseTo(36, -1);

  // 절차의 수: 알약이 아니라 제목 줄 오른쪽 끝의 회색 글자. 「N개 답 기다림」 주황 알약은 그대로.
  await expect(page.locator("#guide .pill")).toHaveCount(0);
  const cnt = page.locator("#guide > .blkh .cnt");
  await expect(cnt).toHaveText("1 / 3");
  expect(await cnt.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain("tabular-nums");
  const [c, h] = await Promise.all([cnt.boundingBox(), page.locator("#guide > .blkh").boundingBox()]);
  expect(Math.abs(c!.x + c!.width - (h!.x + h!.width))).toBeLessThanOrEqual(1);

  // 보는 동안 답한 질문은 접힌 줄로 사라지지 않는다. 다시 열면 답 안 한 질문이 0개라 접힌 한 줄만 남는다.
  await slot.getByRole("radio").first().check();
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent")).toBeFocused();
  await expect(asked(page)).toHaveText("답한 질문 1개 보기");
  await page.reload();
  await expect(asked(page)).toHaveText("답한 질문 2개 보기");
  await expect(page.locator("#ask .q")).toHaveCount(0);
  await expect(left(page)).toHaveCount(0);
  await expect(split).toHaveCount(1);

  // 400 폭: 펼쳐도 가로로 넘치지 않는다.
  await page.setViewportSize({ width: 400, height: 900 });
  await asked(page).click();
  await expectNoSideScroll(page);

  // 절차가 모두 끝나 질문만 남으면 선이 없다.
  await deleteDocument(target, `${A1}/answers/by-customer`);
  await patchDocument(target, A1, { guide: [step("가", true)] });
  await page.reload();
  await expect(page.locator("#ask")).toBeVisible();
  await expect(page.locator("#guide")).toHaveCount(0);
  await expect(split).toHaveCount(0);

  // 질문이 없고 절차만 있으면 선이 없다.
  await patchDocument(target, A1, { guide: [step("가", false)] });
  for (const d of await listDocuments(target, `${A1}/items`)) {
    if (stringOf(d.fields.kind) === "ask") await deleteDocument(target, `${A1}/items/${d.id}`);
  }
  await page.reload();
  await expect(page.locator("#guide")).toBeVisible();
  await expect(page.locator("#ask")).toHaveCount(0);
  await expect(split).toHaveCount(0);
  await net.settle();
  expect(net.errors).toEqual([]);
});

test("(크) 「진행해 주실 절차」: 남은 단계는 처음부터 모두 본문까지 펼쳐 있고, 끝난 단계만 「끝난 단계 N개 보기」 한 줄로 접힌다. 끝난 단계가 0개면 줄이 없다. 관리자 미리보기 · 어두운 화면 · 400px 도 같다", async ({ page, browser }) => {
  const step = (title: string, done = false) => ({ title, body: `${title} 설명입니다.`, ...(done ? { done } : {}), ...(title === "라" ? { list: { title: "챙길 것", items: ["도장", "통장"] } } : {}) });
  await patchDocument(target, A1, { guide: [step("가", true), step("나"), step("다", true), step("라"), step("마")] });
  await page.setViewportSize({ width: 1280, height: 900 });
  const net = watch(page);
  await signIn(page, PEOPLE.seojin, `/p/${PROJECT_A1}`);
  const guide = page.locator("#guide");
  const fold = guide.locator("> .asked");
  const check = async (on: Page) => {
    const g = on.locator("#guide");
    const f = g.locator("> .asked");
    await expect(g.locator(".cnt")).toHaveText("2 / 5");
    // 남은 단계 셋은 본문 · 목록까지 다 보인다. 「지금」(파란 원)은 남은 첫 단계 하나.
    await expect(g.locator("summary:visible")).toHaveText(["2나", "4라", "5마"]);
    await expect(g.locator(".tx:visible")).toHaveCount(3);
    await expect(g.locator("h5:visible")).toHaveText("챙길 것");
    await expect(g.locator("ul li:visible")).toHaveText(["도장", "통장"]);
    await expect(g.locator(".cur")).toHaveCount(1);
    await expect(g.locator(".cur summary")).toHaveText("2나");
    // 끝난 단계는 한 줄. 「답한 질문 N개 보기」와 같은 모양이다.
    await expect(f).toHaveText("끝난 단계 2개 보기");
    await expect(f).toHaveAttribute("aria-expanded", "false");
  };
  await check(page);
  // 나머지 단계를 접던 줄은 없다.
  await expect(guide.locator(".morel")).toHaveCount(0);

  // 펼치면 남은 단계 아래에 원래 순서대로, 제목만. 누르면 본문이 보인다. 다시 누르면 접힌다.
  await fold.click();
  await expect(fold).toHaveText("끝난 단계 접기");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await expect(guide.locator("summary:visible")).toHaveText(["2나", "4라", "5마", "✓가", "✓다"]);
  await expect(guide.locator(".ok .tx:visible")).toHaveCount(0);
  await guide.locator(".ok summary").first().click();
  await expect(guide.locator(".ok .tx:visible")).toHaveText(["가 설명입니다."]);
  // 같은 모양: 글자 크기 · 색이 「답한 질문」 줄과 같다.
  const look = (sel: string) => page.locator(sel).evaluate((el) => { const c = getComputedStyle(el); return [c.fontSize, c.color, c.display]; });
  if (await asked(page).count()) expect(await look("#guide > .asked")).toEqual(await look("#ask .asked"));
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(guide.locator("summary:visible")).toHaveCount(3);

  // 400px · 어두운 화면에서 펼친 채로도 가로 스크롤이 없다.
  await page.setViewportSize({ width: 400, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await check(page);
  await fold.click();
  await expect(guide.locator("summary:visible")).toHaveCount(5);
  await expectNoSideScroll(page);
  await page.emulateMedia({ colorScheme: "light" });

  // 관리자의 「고객 화면 보기」도 같다.
  const other = await browser.newContext();
  const admin = await other.newPage();
  await admin.setViewportSize({ width: 1280, height: 900 });
  await signIn(admin, ADMIN, `/p/${PROJECT_A1}`);
  await check(admin);
  await other.close();

  // 끝난 단계가 0개면 줄이 없고, 남은 단계는 모두 펼쳐 있다.
  await patchDocument(target, A1, { guide: [step("나"), step("라")] });
  await page.reload();
  await expect(guide.locator(".cnt")).toHaveText("0 / 2");
  await expect(guide.locator(".tx:visible")).toHaveCount(2);
  await expect(fold).toHaveCount(0);
  // 남은 단계가 0개면 지금처럼 절차 칸이 없다.
  await patchDocument(target, A1, { guide: [step("나", true), step("라", true)] });
  await page.reload();
  await expect(page.locator("#ask")).toBeVisible();
  await expect(guide).toHaveCount(0);
  await net.settle();
  expect(net.errors).toEqual([]);
});
