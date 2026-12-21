import { defineConfig } from "vitest/config";

// 고객 현황판 규칙 시험(board/tests) 전부를 합친 규칙(cto-board/*.rules)으로 돌린다. 고객 현황판 에뮬레이터 위에서.
//   yarn test:cto:board-rules
export default defineConfig({
  test: {
    include: ["board/tests/**/*.test.ts", "cto-board/tests/swap-check.test.ts"],
    setupFiles: ["cto-board/tests/use-merged-rules.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
