import { expect, type Page } from "@playwright/test";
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

export async function signIn(page: Page, who: { email: string; password: string }, path = "/") {
  await page.goto(path);
  await page.getByLabel("이메일").fill(who.email);
  await page.getByLabel("비밀번호").fill(who.password);
  await page.getByLabel("비밀번호").press("Enter");
}

/** 어느 고객의 것이든, 프로젝트 자료임을 알 수 있는 글자 전부. */
export const ALL_PROJECT_MARKERS = PROJECTS.flatMap((p) => [p.id, p.title, p.headline]);

export async function expectNoSideScroll(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over, "가로로 넘치는 폭(px)").toBeLessThanOrEqual(0);
}
