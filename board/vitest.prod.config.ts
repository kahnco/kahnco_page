import { defineConfig } from "vitest/config";

// 실제 프로젝트용 스크립트(scripts/prod)를 에뮬레이터에 대고 돌리는 시험. 에뮬레이터가 떠 있어야 돈다(yarn test:board:prod).
// 실제 프로젝트에는 닿지 않는다: 시험 대상은 guard.ts 의 emulatorTestTarget 이 만들고, demo- 이름과 내 컴퓨터 주소만 받는다.
export default defineConfig({
  test: {
    include: ["board/tests-prod/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
