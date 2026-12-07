// 개발용. 에뮬레이터가 「보낸 것으로 친」 비밀번호 설정 메일의 주소를 찍는다.
// 쓰는 법: 화면에서 「비밀번호를 잊으셨나요」로 메일을 요청한 뒤
//   yarn board:reset-link seojin@motungi.example.com
// 화면 코드가 아니라 스크립트라서 배포되는 묶음에는 들어가지 않는다.

import { assertEmulatorsRunning, latestResetCode, readTarget, resetUrl } from "./emulator.ts";

const email = process.argv[2];
const origin = process.argv[3] ?? "http://127.0.0.1:5941";

async function main() {
  if (!email) throw new Error("쓰는 법: yarn board:reset-link <이메일> [화면 주소]");
  const target = readTarget();
  await assertEmulatorsRunning(target);
  const code = await latestResetCode(target, email);
  if (!code) throw new Error(`${email} 앞으로 나간 비밀번호 설정 메일이 없습니다.`);
  console.log(resetUrl(origin, code));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
