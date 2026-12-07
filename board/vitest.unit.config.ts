import { defineConfig } from "vitest/config";

// 현황판 화면 코드와 스크립트의 단위 시험. 에뮬레이터 없이 돈다(yarn test:board).
export default defineConfig({
  test: {
    include: ["board/app/**/*.test.ts", "board/scripts/**/*.test.ts"],
    environment: "node",
  },
});
