import { defineConfig, devices } from "@playwright/test";

// CTO 보고판 화면 시험. yarn test:cto:e2e 가 에뮬레이터를 띄우고 끈다.
//   login.spec.ts  에뮬레이터 모드 개발 서버(5951)
//   csp.spec.ts    실제처럼 빌드한 묶음을 cto-board/firebase.json 의 응답 머리로 내어 준 것(5953)
export const APP_ORIGIN = "http://127.0.0.1:5951";
export const CSP_ORIGIN = "http://127.0.0.1:5953";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  workers: 1, // 한 에뮬레이터의 자료를 함께 쓴다
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: APP_ORIGIN,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
    viewport: { width: 390, height: 844 },
  },
  webServer: [
    { command: "yarn -s dev:cto", cwd: "..", url: APP_ORIGIN, reuseExistingServer: true, timeout: 60_000 },
    { command: "node cto-board/scripts/serve-smoke.ts 5953", cwd: "..", url: CSP_ORIGIN, reuseExistingServer: false, timeout: 60_000 },
  ],
});
