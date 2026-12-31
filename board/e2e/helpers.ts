import { expect, type BrowserContext, type Page, type Request } from "@playwright/test";
import { APP_ORIGIN } from "../playwright.config.ts";
import {
  baseUrl,
  latestResetCode,
  latestVerifyCode,
  readTarget,
  resetUrl,
  verifyUrl,
} from "../scripts/emulator.ts";
import { PROJECTS } from "../scripts/fixtures.ts";

// ---- 보내 놓고 아직 답을 받지 못한 요청 ----
// page.waitForLoadState("networkidle") 은 그 화면에서 처음 한 번만 기다린다. 한 번 조용해진 뒤에 나간 요청
// (내려가서 받기 시작한 그림, 눌러서 받는 영상, 답 보내기)은 기다려 주지 않는다. 그래서 요청을 직접 센다.

/** 요청 → 그 요청을 보낸 화면과, 보낼 때 그 화면이 몇 번째 문서였는지. */
const flying = new WeakMap<BrowserContext, Map<Request, { page: Page; doc: number }>>();
const docOf = new WeakMap<Page, number>();

const target = readTarget();
/** 에뮬레이터(Auth · Firestore · Storage)로 가는 요청인가. 글꼴처럼 바깥에서 받는 것은 세지 않는다(끝났다는 알림이 오지 않는 것이 있다). */
const EMULATOR_ORIGINS = [target.auth, target.firestore, ...(target.storage ? [target.storage] : [])].map((hp) => `${baseUrl(hp)}/`);
const toEmulator = (r: Request) => EMULATOR_ORIGINS.some((origin) => r.url().startsWith(origin));

/** 이 브라우저 맥락의 화면들이 에뮬레이터로 보낸 요청을 세기 시작한다. 여러 번 불러도 된다. */
export function trackRequests(context: BrowserContext): void {
  if (flying.has(context)) return;
  const map = new Map<Request, { page: Page; doc: number }>();
  flying.set(context, map);
  const forget = (page: Page, before: number) => {
    for (const [r, at] of map) if (at.page === page && at.doc < before) map.delete(r);
  };
  const attach = (page: Page) => {
    // 새 문서로 넘어가면(새로 고침 · 주소 직접 열기) 예전 문서가 보낸 요청은 브라우저가 버린다. 끝났다는 알림이 오지 않으므로 여기서 지운다.
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) forget(page, docOf.get(page) ?? 0);
    });
    page.on("close", () => forget(page, Infinity));
  };
  context.pages().forEach(attach);
  context.on("page", attach);
  context.on("request", (r) => {
    let page: Page;
    try {
      page = r.frame().page();
    } catch {
      return;
    }
    // 문서를 새로 받는 요청이면 그 화면의 문서 번호를 올린다. 화면 안에서 주소만 바뀌는 이동은 문서가 그대로다.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) docOf.set(page, (docOf.get(page) ?? 0) + 1);
    if (toEmulator(r)) map.set(r, { page, doc: docOf.get(page) ?? 0 });
  });
  context.on("requestfinished", (r) => map.delete(r));
  context.on("requestfailed", (r) => map.delete(r));
}

/**
 * 에뮬레이터의 답을 기다리는 요청이 하나도 없는 상태가 calm 밀리초 이어질 때까지 기다린다. 그렇게 됐으면 true.
 * timeout 안에 조용해지지 않으면 false(예외를 던지지 않는다. 붙들어 둔 요청이 있는 시험도 있다).
 */
export async function waitForQuiet(context: BrowserContext, timeout = 10_000, calm = 250): Promise<boolean> {
  const map = flying.get(context);
  if (!map) return true;
  const end = Date.now() + timeout;
  let since = Date.now();
  while (Date.now() < end) {
    if (map.size > 0) since = Date.now();
    else if (Date.now() - since >= calm) return true;
    await new Promise((ok) => setTimeout(ok, 25));
  }
  return false;
}

/** 화면이 주고받은 것을 전부 모은다. 응답 본문 · 요청 주소와 본문 · 콘솔 오류. */
export function watch(page: Page) {
  trackRequests(page.context());
  const responses: string[] = [];
  const requests: string[] = [];
  const errors: string[] = [];
  const pending: Promise<void>[] = [];

  page.on("request", (r) => {
    requests.push(`${r.method()} ${r.url()}\n${r.postData() ?? ""}`);
  });
  page.on("response", (r) => {
    pending.push(
      r
        .text()
        .then((t) => {
          responses.push(`${r.url()}\n${t}`);
        })
        .catch(() => {
          // 본문이 없는 응답(리다이렉트 등).
          responses.push(r.url());
        }),
    );
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));

  return {
    responses,
    requests,
    errors,
    /** 받고 있는 응답이 다 끝날 때까지 기다린다. */
    async settle() {
      await page.waitForLoadState("networkidle");
      // 처음 조용해진 뒤에 나간 요청(나중에 받는 그림 등)까지 끝나기를 기다린다.
      await waitForQuiet(page.context());
      await Promise.all(pending);
    },
    /** 화면 글자 · 주소 · 모든 응답 · 모든 요청 어디에도 그 글자들이 없어야 한다. */
    async expectNowhere(markers: readonly string[]) {
      await this.settle();
      const screen = `${page.url()}\n${await page.locator("html").innerText()}\n${await page.content()}`;
      // 주소 글자 속 한글은 %XX 로 실리므로 푼 것도 함께 본다.
      const decode = (s: string) => {
        try {
          return decodeURIComponent(s);
        } catch {
          return s;
        }
      };
      const all = [screen, ...responses, ...requests].flatMap((s) => [s, decode(s)]);
      for (const marker of markers) {
        const hit = all.find((s) => s.includes(marker));
        expect(hit === undefined, `「${marker}」가 나오면 안 되는데 나왔다: ${hit?.slice(0, 200)}`).toBe(true);
      }
    },
  };
}

/** 「비밀번호」 칸. 「비밀번호 확인」이나 「비밀번호 보기」 버튼과 섞이지 않게 정확한 이름으로 찾는다. */
export const passwordBox = (page: Page, label = "비밀번호") => page.getByLabel(label, { exact: true });

export async function signIn(page: Page, who: { email: string; password: string }, path = "/login") {
  await page.goto(path);
  await page.getByLabel("이메일").fill(who.email);
  await passwordBox(page).fill(who.password);
  await passwordBox(page).press("Enter");
}

/** 회원가입 화면에서 가입한다. 끝나면 「이메일 인증」 안내가 보인다. */
export async function signUp(page: Page, who: { email: string; password: string }) {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("회원가입");
  await page.getByLabel("이메일").fill(who.email);
  await passwordBox(page).fill(who.password);
  await passwordBox(page, "비밀번호 확인").fill(who.password);
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이메일 인증");
}

/** 그 이메일 앞으로 간 인증 메일 속 링크의 주소. 메일이 만들어질 때까지 기다린다. */
export async function verifyLinkFor(email: string): Promise<string> {
  await expect.poll(() => latestVerifyCode(target, email)).not.toBeNull();
  return verifyUrl(APP_ORIGIN, (await latestVerifyCode(target, email))!);
}

/** 그 이메일 앞으로 간 비밀번호 재설정 메일 속 링크의 주소. */
export async function resetLinkFor(email: string): Promise<string> {
  await expect.poll(() => latestResetCode(target, email)).not.toBeNull();
  return resetUrl(APP_ORIGIN, (await latestResetCode(target, email))!);
}

// ---- 화면을 거치지 않고 서버(에뮬레이터)에 직접 묻는다. 화면이 막아 주는 것이 아니라 규칙이 막는지 본다. ----

const AUTH = `${baseUrl(target.auth)}/identitytoolkit.googleapis.com/v1`;
const DOCS = `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents`;

export async function authApi(method: string, body: unknown): Promise<Record<string, any>> {
  const res = await fetch(`${AUTH}/${method}?key=demo-api-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as Record<string, any>;
}

/** 이메일 · 비밀번호로 로그인해 로그인 표를 받는다. */
export async function tokenFor(email: string, password: string): Promise<string> {
  const res = await authApi("accounts:signInWithPassword", { email, password, returnSecureToken: true });
  expect(res.idToken, JSON.stringify(res.error ?? {})).toBeTruthy();
  return res.idToken as string;
}

export function claimsOf(idToken: string): { email?: string; email_verified?: boolean; user_id?: string } {
  return JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
}

/** 그 로그인 표로 문서 하나를 달라고 했을 때의 응답 상태(200 · 403 · 404). */
export async function readStatus(idToken: string, path: string): Promise<number> {
  const res = await fetch(`${DOCS}/${path}`, { headers: { Authorization: `Bearer ${idToken}` } });
  return res.status;
}

/** 그 로그인 표로 「내 프로젝트」 목록 질의를 보낸다. 통과하면 프로젝트 번호들, 거절되면 null. */
export async function listProjects(idToken: string, email: string, clientId: string): Promise<string[] | null> {
  const filter = (field: string, op: string, value: string) => ({
    fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } },
  });
  const res = await fetch(`${DOCS}:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "boardProjects" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [filter("memberEmails", "ARRAY_CONTAINS", email), filter("clientId", "EQUAL", clientId)],
          },
        },
      },
    }),
  });
  const text = await res.text();
  if (!res.ok || text.includes("PERMISSION_DENIED")) return null;
  return (JSON.parse(text) as { document?: { name: string } }[])
    .filter((r) => r.document)
    .map((r) => r.document!.name.split("/").pop()!)
    .sort();
}

/** 이 로그인 표로는 사람 문서도, 어느 프로젝트도, 목록도 얻지 못한다. */
export async function expectTokenGetsNothing(idToken: string, askAs: { email: string; clientId: string }) {
  expect(await readStatus(idToken, `boardPeople/${askAs.email}`)).toBe(403);
  for (const p of PROJECTS) {
    expect(await readStatus(idToken, `boardProjects/${p.id}`)).toBe(403);
    expect(await readStatus(idToken, `boardProjects/${p.id}/items/${p.items[0].id}`)).toBe(403);
  }
  expect(await listProjects(idToken, askAs.email, askAs.clientId)).toBeNull();
}

/**
 * 그 로그인 표로 프로젝트의 memberEmails 를 통째로 바꿔 달라고 서버에 직접 요청한다. 응답 상태(200 · 403).
 * 화면을 거치지 않으므로, 막는 것이 화면이 아니라 규칙인지 볼 수 있다.
 */
export async function writeMembers(idToken: string, projectId: string, emails: string[]): Promise<number> {
  const res = await fetch(`${DOCS}/boardProjects/${projectId}?updateMask.fieldPaths=memberEmails&currentDocument.exists=true`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: { memberEmails: { arrayValue: { values: emails.map((e) => ({ stringValue: e })) } } },
    }),
  });
  return res.status;
}

/** 화면이 관리 자료를 물은 요청들: 고객사, 사람 목록, 조건 하나짜리 프로젝트 목록, 남의 관리자 자리. */
export function adminDataRequests(net: { requests: string[] }, ownEmail: string): string[] {
  return firestoreRequests(net).filter((r) => {
    if (r.includes("boardClients")) return true;
    if (r.includes("boardAdmins") && !r.includes(`boardAdmins/${ownEmail}`)) return true;
    if (r.includes(":runQuery") && r.includes('"collectionId":"boardPeople"')) return true;
    if (r.includes(":runQuery") && r.includes('"collectionId":"boardProjects"') && !r.includes("ARRAY_CONTAINS")) return true;
    return false;
  });
}

/** 화면이 Firestore 에 보낸 요청들. */
export function firestoreRequests(net: { requests: string[] }): string[] {
  return net.requests.filter((r) => r.includes(`:${target.firestore.port}/`));
}

/** 어느 고객의 것이든, 프로젝트 자료임을 알 수 있는 글자 전부. */
export const ALL_PROJECT_MARKERS = PROJECTS.flatMap((p) => [p.id, p.title, p.headline]);

// ---- 현황판 화면 ----

/** 「보내 주실 것」의 줄 하나(제목으로). 누르면 그 줄이 열린다. */
export const rowOf = (page: Page, title: string) => page.locator(".row", { hasText: title });
/** 제목 줄의 단추. 「보내신 것」은 하나라도 다 보낸 뒤에만 있다. */
export const tabOf = (page: Page, name: "보내 주실 것" | "보내신 것") => page.locator(".tabs button", { hasText: name });
/** 그 줄을 연다. 다른 쪽(보내신 것 · 보내 주실 것)에 있으면 그쪽을 먼저 연다. 이미 열려 있으면 그대로 둔다(휴대폰에서는 다시 누르면 접힌다). */
export async function openRow(page: Page, title: string) {
  const row = rowOf(page, title);
  await expect(row).toBeAttached();
  if (!(await row.isVisible())) await page.locator('.tabs button[aria-pressed="false"]').click();
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
}
/** 지금 열려 있는 줄의 내용. 하나이거나, 휴대폰에서 모두 접었으면 없다. */
export const paneOf = (page: Page) => page.locator(".pane:visible");

/** 현황판이 다 그려질 때까지 기다린다(보내 주실 것 카드, 끝난 프로젝트는 끝난 일 카드). */
export async function boardReady(page: Page) {
  await expect(page.locator(".todo")).toBeVisible();
}

/** 맨 아래 「끝난 일」을 눌러 연 창. */
export async function openLog(page: Page) {
  await page.getByRole("button", { name: "끝난 일", exact: true }).click();
  const log = page.getByRole("dialog", { name: "끝난 일" });
  await expect(log).toBeVisible();
  return log;
}

export async function expectNoSideScroll(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over, "가로로 넘치는 폭(px)").toBeLessThanOrEqual(0);
}
