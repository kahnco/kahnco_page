import { defineConfig, devices } from "@playwright/test";

// 화면 시험. 에뮬레이터(auth, firestore)가 떠 있어야 한다 → yarn test:board:e2e 가 띄우고 끈다.
// 화면은 에뮬레이터 모드 개발 서버(yarn dev:board)로 띄운다.
export const APP_ORIGIN = "http://127.0.0.1:5941";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  globalSetup: "./e2e/global-setup.ts",
  // 한 에뮬레이터의 자료를 함께 쓰므로 한 번에 하나씩 돌린다.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: APP_ORIGIN,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
    viewport: { width: 390, height: 844 },
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } }],
  webServer: {
    command: "yarn -s dev:board",
    cwd: "..",
    url: APP_ORIGIN,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
