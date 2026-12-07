// 관리자 명단(boardAdmins)에 이메일을 넣고 뺀다. 지금은 에뮬레이터 전용이다(emulator.ts 의 잠금 장치).
// 누가 관리자인지는 코드가 아니라 이 명단이 정한다. 이메일은 실행할 때 인자로만 받는다.
// 화면 쪽에서는 관리자 자신도 이 명단을 쓰지 못한다(firestore.rules). 넣고 빼는 길은 이 스크립트뿐이다.
//
// 쓰는 법
//   yarn board:admin-add <이메일>       그 이메일로 가입하고 이메일 인증을 마친 계정이 관리자가 된다
//   yarn board:admin-remove <이메일>    다음 요청부터 관리자가 아니다
// 그 이메일로 가입했는지는 몰라도 된다. 명단에 먼저 넣어 두어도, 가입 · 인증을 마친 뒤부터만 관리자다.

import { pathToFileURL } from "node:url";
import { emailKey, isUsableEmailKey } from "../model.ts";
import {
  assertEmulatorsRunning,
  deleteDocument,
  getDocumentFields,
  readTarget,
  setDocument,
  type EmulatorTarget,
} from "./emulator.ts";

/** 인자로 받은 이메일을 명단의 문서 번호로 다듬는다. 이메일 모양이 아니면 예외. */
export function adminKey(email: string | undefined): string {
  const key = emailKey(email ?? "");
  if (!isUsableEmailKey(key)) throw new Error(`이메일 모양이 아닙니다: "${email ?? ""}"`);
  return key;
}

/** 관리자 명단에 넣는다. 이미 있으면 그대로 둔다. */
export async function addAdmin(target: EmulatorTarget, email: string | undefined): Promise<string> {
  await assertEmulatorsRunning(target);
  const key = adminKey(email);
  if (!(await getDocumentFields(target, `boardAdmins/${key}`))) {
    await setDocument(target, `boardAdmins/${key}`, { email: key, createdAt: new Date() });
  }
  return key;
}

/** 관리자 명단에서 뺀다. 명단에 없던 이메일이면 예외. */
export async function removeAdmin(target: EmulatorTarget, email: string | undefined): Promise<string> {
  await assertEmulatorsRunning(target);
  const key = adminKey(email);
  if (!(await getDocumentFields(target, `boardAdmins/${key}`))) throw new Error(`${key} 는 관리자 명단에 없습니다.`);
  await deleteDocument(target, `boardAdmins/${key}`);
  return key;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, email] = process.argv.slice(2);
  const target = readTarget();
  const work =
    command === "add"
      ? addAdmin(target, email).then(
          (key) => `${key} 를 관리자 명단에 넣었습니다. 이 이메일로 가입하고 이메일 인증을 마친 계정이 관리자입니다.`,
        )
      : command === "remove"
        ? removeAdmin(target, email).then((key) => `${key} 를 관리자 명단에서 뺐습니다.`)
        : Promise.reject(new Error("쓰는 법: yarn board:admin-add <이메일>  /  yarn board:admin-remove <이메일>"));
  work.then(
    (msg) => console.log(msg),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
