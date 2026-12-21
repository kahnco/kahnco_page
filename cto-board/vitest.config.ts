import { defineConfig } from "vitest/config";

// CTO 보고판 규칙 시험 + 합치기 시험. CTO 에뮬레이터 위에서(yarn test:cto:rules).
export default defineConfig({
  test: {
    include: ["cto-board/tests/rules.test.ts", "cto-board/tests/merge.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
