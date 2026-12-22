// 에뮬레이터를 비우고 예시 자료를 넣는다(yarn cto:emulators 가 떠 있을 때).  node cto-board/e2e/seed.ts
import { clearAll } from "../../board/scripts/emulator.ts";
import { PASSWORD, target } from "./helpers.ts";
import { READER, seedSample } from "./sample.ts";

await clearAll(target);
await seedSample();
console.log(`yarn dev:cto → ${READER} / ${PASSWORD}`);
