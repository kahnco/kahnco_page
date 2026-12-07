import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// 현황판 전용 빌드. 사이트(루트 vite.config.ts)와 따로 돈다.
//   소스 board/app  →  결과 board/dist
// 사이트 빌드(yarn build)는 이 파일을 읽지 않으므로 사이트의 dist 는 달라지지 않는다.

const boardDir = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(boardDir, "app");
const repoRoot = resolve(boardDir, "..");

const REQUIRED = [
  "VITE_BOARD_FIREBASE_API_KEY",
  "VITE_BOARD_FIREBASE_AUTH_DOMAIN",
  "VITE_BOARD_FIREBASE_PROJECT_ID",
  // 그림 · 영상을 받아 오는 저장소 이름. 없으면 현황판의 그림이 전부 비어 보인다.
  "VITE_BOARD_FIREBASE_STORAGE_BUCKET",
] as const;

export default defineConfig(({ mode, command }) => {
  const emulator = mode === "emulator";

  // 에뮬레이터 연결은 개발 서버에서만. 에뮬레이터에 붙는 묶음은 만들 수 없게 막는다.
  if (emulator && command === "build") {
    throw new Error("현황판: 에뮬레이터 모드로는 빌드하지 않습니다. yarn build:board 를 쓰세요.");
  }

  let emulatorConfig:
    | false
    | {
        projectId: string;
        auth: string;
        firestore: { host: string; port: number };
        storage: { host: string; port: number };
      } = false;

  if (emulator) {
    const ports = JSON.parse(readFileSync(resolve(boardDir, "firebase.json"), "utf8")).emulators;
    emulatorConfig = {
      projectId: "demo-kahnco-board",
      auth: `http://${ports.auth.host}:${ports.auth.port}`,
      firestore: { host: ports.firestore.host, port: ports.firestore.port },
      storage: { host: ports.storage.host, port: ports.storage.port },
    };
  } else {
    // 웹 설정값은 board/.env.production.local 에서 읽는다(커밋되지 않는다). 셸의 환경 변수가 있으면 그것이 이긴다.
    const env = loadEnv(mode, boardDir, "VITE_BOARD_");
    const missing = REQUIRED.filter((k) => !env[k]);
    if (missing.length) {
      throw new Error(
        `현황판: Firebase 웹 설정이 없습니다(${missing.join(", ")}). ` +
          "board/.env.production.example 을 board/.env.production.local 로 베껴 값을 채우세요(board/README.md 의 「빌드」). " +
          "에뮬레이터로 띄우려면 yarn dev:board.",
      );
    }
    if (/^demo-/.test(env.VITE_BOARD_FIREBASE_PROJECT_ID)) {
      throw new Error("현황판: demo- 프로젝트 이름으로는 빌드하지 않습니다.");
    }
  }

  return {
    root: appDir,
    envDir: boardDir,
    envPrefix: "VITE_BOARD_",
    base: "/",
    plugins: [react()],
    // 루트의 PostCSS(Tailwind) 설정을 끌어오지 않는다. 현황판은 Tailwind 를 쓰지 않는다.
    css: { postcss: { plugins: [] } },
    define: {
      // 빌드에서는 false 로 박혀, 에뮬레이터 연결 코드가 묶음에서 통째로 빠진다.
      __BOARD_EMULATOR__: JSON.stringify(emulatorConfig),
    },
    server: {
      host: "127.0.0.1",
      port: 5941,
      strictPort: true,
      // shared/design/tokens.css 를 읽으려면 앱 폴더 밖을 허용해야 한다.
      fs: { allow: [repoRoot] },
    },
    preview: { host: "127.0.0.1", port: 5942, strictPort: true },
    build: {
      outDir: resolve(boardDir, "dist"),
      emptyOutDir: true,
    },
  };
});
