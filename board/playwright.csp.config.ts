import { defineConfig, devices } from "@playwright/test";

// 빌드한 묶음을 올라갈 응답 머리(CSP 등) 아래에서 돌려 보는 시험. yarn test:board:csp 가 빌드하고 띄운다.
// 개발 서버가 아니라 board/dist-smoke 를 board/firebase.json 의 호스팅 설정대로 내어 준다(scripts/serve-dist.ts).
export const CSP_ORIGIN = "http://127.0.0.1:5942";

export default defineConfig({
  testDir: "./e2e-csp",
  outputDir: "./test-results",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    baseURL: CSP_ORIGIN,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } }],
  webServer: {
    command: "node board/scripts/serve-dist.ts board/dist-smoke 5942",
    cwd: "..",
    url: CSP_ORIGIN,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
