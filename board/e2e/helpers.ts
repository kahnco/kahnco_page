import { expect, type Page } from "@playwright/test";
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

/** 화면이 주고받은 것을 전부 모은다. 응답 본문 · 요청 주소와 본문 · 콘솔 오류. */
export function watch(page: Page) {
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

const target = readTarget();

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

export async function expectNoSideScroll(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over, "가로로 넘치는 폭(px)").toBeLessThanOrEqual(0);
}
