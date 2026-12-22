import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// CTO 보고판 전용 빌드. 소스 cto-board/app → 결과 cto-board/dist. 사이트 · 고객 현황판 빌드와 따로 돈다.
const ctoDir = dirname(fileURLToPath(import.meta.url));
const REQUIRED = ["VITE_CTO_FIREBASE_API_KEY", "VITE_CTO_FIREBASE_AUTH_DOMAIN", "VITE_CTO_FIREBASE_PROJECT_ID", "VITE_CTO_FIREBASE_STORAGE_BUCKET"];

export default defineConfig(({ mode, command }) => {
  const emulator = mode === "emulator";
  if (emulator && command === "build") throw new Error("CTO 보고판: 에뮬레이터 모드로는 빌드하지 않습니다. yarn build:cto 를 쓰세요.");
  let emu: unknown = false;
  if (emulator) {
    const p = JSON.parse(readFileSync(resolve(ctoDir, "firebase.json"), "utf8")).emulators;
    emu = {
      projectId: "demo-kahnco-cto",
      auth: `http://${p.auth.host}:${p.auth.port}`,
      firestore: { host: p.firestore.host, port: p.firestore.port },
      storage: { host: p.storage.host, port: p.storage.port },
    };
  } else if (command === "build") {
    const env = { ...loadEnv(mode, ctoDir, "VITE_CTO_"), ...process.env };
    const missing = REQUIRED.filter((k) => !env[k]);
    if (missing.length) throw new Error(`CTO 보고판: Firebase 웹 설정이 없습니다(${missing.join(", ")}). cto-board/.env.production.example 을 .env.production.local 로 베껴 채우세요.`);
    if (/^demo-/.test(String(env.VITE_CTO_FIREBASE_PROJECT_ID))) throw new Error("CTO 보고판: demo- 프로젝트로는 빌드하지 않습니다.");
  }
  return {
    root: resolve(ctoDir, "app"),
    envDir: ctoDir,
    envPrefix: "VITE_CTO_",
    base: "/",
    plugins: [react()],
    css: { postcss: { plugins: [] } },
    define: { __CTO_EMULATOR__: JSON.stringify(emu) },
    server: { host: "127.0.0.1", port: 5951, strictPort: true },
    preview: { host: "127.0.0.1", port: 5952, strictPort: true },
    build: { outDir: resolve(ctoDir, "dist"), emptyOutDir: true },
  };
});
