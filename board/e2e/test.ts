import { test as base, type BrowserContext } from "@playwright/test";

// 화면 시험이 쓰는 test. @playwright/test 의 것에 한 가지를 더했다: 바깥 글꼴 서버(cdn.jsdelivr.net)를 시험이 대신 받아 준다.
//
// 화면은 Pretendard 글꼴을 jsdelivr 에서 받는다. 그 요청 하나가 답 없이 매달리면 「요청이 다 끝날 때까지」 기다리는
// 시험(page.waitForLoadState("networkidle"))이 30초를 다 쓰고 실패한다. 화면의 잘못이 아니라 바깥 연결의 일이다.
// 그래서 글꼴 요청은 시험이 한 번만 받아(5초 안에) 그 뒤로는 받아 둔 것을 바로 내어 준다.
// 받지 못했으면 그 주소는 바로 끊는다(화면은 기기의 글꼴로 그려진다. 실제로도 그렇게 된다).

export * from "@playwright/test";

type Kept = { status: number; headers: Record<string, string>; body: Buffer } | null;
const kept = new Map<string, Promise<Kept>>();
const routed = new WeakSet<BrowserContext>();

/** 그 브라우저 맥락의 글꼴 요청을 받아 둔 것으로 답한다. 여러 번 불러도 한 번만 건다. */
export async function keepFonts(context: BrowserContext): Promise<void> {
  if (routed.has(context)) return;
  routed.add(context);
  await context.route("https://cdn.jsdelivr.net/**", async (route) => {
    const url = route.request().url();
    if (!kept.has(url)) {
      kept.set(
        url,
        route.fetch({ timeout: 5_000 }).then(
          // 받는 도중에 그 맥락이 닫히면 본문을 읽지 못한다. 그 한 번만 버리고 다음 맥락에서 다시 받는다.
          async (res) => {
            try {
              return { status: res.status(), headers: res.headers(), body: await res.body() };
            } catch {
              kept.delete(url);
              return null;
            }
          },
          () => null,
        ),
      );
    }
    const hit = await kept.get(url)!;
    await (hit ? route.fulfill(hit) : route.abort()).catch(() => undefined);
  });
}

export const test = base.extend<object, { boardBrowser: void }>({
  // 시험이 browser.newContext() 로 직접 만드는 맥락(다른 사람 · 다른 기기)에도 같은 것을 건다.
  boardBrowser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await keepFonts(context);
        return context;
      };
      await use();
      browser.newContext = newContext;
    },
    { scope: "worker", auto: true },
  ],
  context: async ({ context }, use) => {
    await keepFonts(context);
    await use(context);
  },
});
