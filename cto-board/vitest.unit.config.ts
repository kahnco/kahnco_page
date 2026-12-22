import { defineConfig } from "vitest/config";

// 보고판 화면 코드의 단위 시험. 에뮬레이터 없이 돈다(yarn test:cto:unit).
export default defineConfig({ test: { include: ["cto-board/app/**/*.test.ts"], environment: "node" } });
