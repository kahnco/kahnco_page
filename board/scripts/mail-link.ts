// 개발용. 에뮬레이터가 「보낸 것으로 친」 메일(이메일 인증 · 비밀번호 재설정) 속 링크의 주소를 찍는다.
// 쓰는 법: 화면에서 회원가입을 하거나 「비밀번호 찾기」로 메일을 요청한 뒤
//   yarn board:mail-link sora@motungi.example.com
// 그 이메일 앞으로 간 가장 나중 메일의 링크가 나온다. 에뮬레이터는 실제로 메일을 보내지 않는다.
// 찍는 주소는 코드를 이 앱에서 처리하는 /reset 화면의 것이다(남겨 둔 화면). 실제 메일의 링크는 Firebase 의 기본 화면으로 간다.
// 메일에 실린 「돌아올 주소」도 함께 찍는다.
// 화면 코드가 아니라 스크립트라서 배포되는 묶음에는 들어가지 않는다.

import { actionUrl, assertEmulatorsRunning, continueUrlOf, latestMail, readTarget } from "./emulator.ts";

const email = process.argv[2];
const origin = process.argv[3] ?? "http://127.0.0.1:5941";

async function main() {
  if (!email) throw new Error("쓰는 법: yarn board:mail-link <이메일> [화면 주소]");
  const target = readTarget();
  await assertEmulatorsRunning(target);
  const mail = await latestMail(target, email);
  if (!mail) throw new Error(`${email} 앞으로 나간 메일이 없습니다.`);
  console.log(mail.kind === "VERIFY_EMAIL" ? "이메일 인증 메일의 링크" : "비밀번호 재설정 메일의 링크");
  console.log(actionUrl(origin, mail.kind, mail.code));
  console.log(`돌아올 주소: ${continueUrlOf(mail.link) ?? "(없음)"}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
