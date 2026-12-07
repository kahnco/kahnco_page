import { defineConfig } from "vitest/config";

// 규칙 시험 전용 설정. 에뮬레이터가 떠 있어야 돈다(yarn test:rules).
// 시험 파일들이 같은 에뮬레이터의 자료를 지우고 다시 넣으므로 한 번에 하나씩 돌린다.
export default defineConfig({
  test: {
    include: ["board/tests/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
