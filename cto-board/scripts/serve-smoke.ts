// 지어낸 웹 설정값으로 실제처럼 빌드해(cto-board/dist-smoke) cto-board/firebase.json 의 호스팅 설정(CSP 등 응답 머리)대로 내어 준다.
// 화면 시험(e2e/csp.spec.ts)용이다. 올리는 폴더(cto-board/dist)는 건드리지 않는다.
//   node cto-board/scripts/serve-smoke.ts <포트>
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { serveDist } from "../../board/scripts/serve-dist.ts";

const ctoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(ctoDir, "dist-smoke");
const port = Number(process.argv[2]);
if (!port) throw new Error("쓰는 법: node cto-board/scripts/serve-smoke.ts <포트>");

// 전부 지어낸 값이다(어느 프로젝트의 것도 아니다). 프로젝트 이름은 에뮬레이터의 demo-kahnco-cto 와 글자 수가 같아야 한다 —
// 시험이 응답 안의 이름을 바꿔 넣는데, Firestore 의 응답은 조각마다 길이가 적혀 있다.
// 셸 환경 변수는 .env.production.local 보다 앞선다.
Object.assign(process.env, {
  VITE_CTO_FIREBASE_API_KEY: "cto-smoke-key",
  VITE_CTO_FIREBASE_AUTH_DOMAIN: "real-kahnco-cto.firebaseapp.com",
  VITE_CTO_FIREBASE_PROJECT_ID: "real-kahnco-cto",
  VITE_CTO_FIREBASE_STORAGE_BUCKET: "real-kahnco-cto.firebasestorage.app",
});
await build({ configFile: resolve(ctoDir, "vite.config.ts"), logLevel: "warn", build: { outDir: out, emptyOutDir: true } });
serveDist(out, port, JSON.parse(readFileSync(resolve(ctoDir, "firebase.json"), "utf8")).hosting[0]);
