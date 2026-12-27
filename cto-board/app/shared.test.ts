// 보고판은 고객 현황판(board/app)의 화면 파일에 기대지 않는다. 12-24 에 거기서 부품 하나를 지우자 보고판이 빌드되지 않았다.
// 함께 쓰는 것은 로그인의 말과 메일 보내기, 색 · 글꼴 토큰뿐이다. 늘리려면 여기를 고치기 전에 정말 공용인지 본다.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const app = dirname(fileURLToPath(import.meta.url));

it("앱 폴더 밖에서 가져오는 것은 정해진 셋뿐이다", () => {
  const outside = new Set<string>();
  for (const name of readdirSync(app, { recursive: true, encoding: "utf8" })) {
    if (!/\.(tsx?|css)$/.test(name)) continue;
    const file = resolve(app, name);
    for (const [, from] of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const to = resolve(dirname(file), from);
      if (!to.startsWith(`${app}/`)) outside.add(to.slice(resolve(app, "../..").length + 1));
    }
  }
  expect([...outside].sort()).toEqual(["board/app/authErrors.ts", "board/app/sendMail.ts", "shared/design/tokens.css"]);
});
