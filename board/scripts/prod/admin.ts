// 실제 프로젝트의 관리자 명단(boardAdmins)에 이메일을 넣고 뺀다. Admin SDK 로 쓴다(규칙을 거치지 않는다).
//
// 쓰는 법
//   yarn board:prod:admin-add <이메일> --project yourthoughts-5138d --i-understand-this-writes-to-production
//   yarn board:prod:admin-remove <이메일> --project yourthoughts-5138d --i-understand-this-writes-to-production
//
// 이메일은 실행할 때 인자로만 받는다. 화면에는 가려서 찍고(s******@example.com), 파일에는 적지 않는다.
// 명단에 넣어도 그 이메일로 가입하고 이메일 인증을 마친 계정만 관리자다(firestore.rules 의 isAdmin).
// 문서의 모양은 에뮬레이터용(../admin.ts)과 같다: boardAdmins/{이메일 소문자} = { email, createdAt }.

import { pathToFileURL } from "node:url";
import { Timestamp } from "firebase-admin/firestore";
import { COLLECTIONS, emailKey, isUsableEmailKey } from "../../model.ts";
import { connect, exitWith, type ProdConnection } from "./connect.ts";
import { assertProdTarget, maskEmail, parseArgs } from "./guard.ts";

/** 인자로 받은 이메일을 명단의 문서 번호로 다듬는다. 이메일 모양이 아니면 예외(받은 글자는 싣지 않는다). */
export function prodAdminKey(email: string | undefined): string {
  const key = emailKey(email ?? "");
  if (!isUsableEmailKey(key)) throw new Error("이메일 모양이 아닙니다. 이메일 하나를 인자로 적어 주세요.");
  return key;
}

/** 관리자 명단에 넣는다. 이미 있으면 그대로 둔다(createdAt 을 바꾸지 않는다). 새로 넣었으면 true. */
export async function addProdAdmin(conn: ProdConnection, email: string | undefined, now = new Date()): Promise<boolean> {
  const key = prodAdminKey(email);
  const ref = conn.db.collection(COLLECTIONS.admins).doc(key);
  if ((await ref.get()).exists) return false;
  // create 는 그 사이에 문서가 생겼으면 실패한다. 덮어쓰지 않는다.
  await ref.create({ email: key, createdAt: Timestamp.fromDate(now) });
  return true;
}

/** 관리자 명단에서 뺀다. 명단에 없던 이메일이면 예외. */
export async function removeProdAdmin(conn: ProdConnection, email: string | undefined): Promise<void> {
  const key = prodAdminKey(email);
  const ref = conn.db.collection(COLLECTIONS.admins).doc(key);
  if (!(await ref.get()).exists) throw new Error(`${maskEmail(key)} 는 관리자 명단에 없습니다.`);
  await ref.delete();
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<string> {
  const [command, ...rest] = argv;
  if (command !== "add" && command !== "remove") {
    throw new Error("쓰는 법: yarn board:prod:admin-add <이메일> --project <프로젝트> --i-understand-this-writes-to-production  (빼기는 board:prod:admin-remove)");
  }
  const args = parseArgs(rest);
  const target = assertProdTarget(args, env, { writes: true });
  if (args.positionals.length !== 1) throw new Error("이메일 하나를 인자로 적어 주세요.");
  const key = prodAdminKey(args.positionals[0]);
  console.log(`프로젝트 ${target.projectId} 의 관리자 명단(${COLLECTIONS.admins})을 고칩니다.`);
  const conn = connect(target);
  try {
    if (command === "add") {
      const added = await addProdAdmin(conn, key);
      return added
        ? `${maskEmail(key)} 를 관리자 명단에 넣었습니다. 이 이메일로 가입하고 이메일 인증을 마친 계정이 관리자입니다.`
        : `${maskEmail(key)} 는 이미 관리자 명단에 있습니다. 아무것도 바꾸지 않았습니다.`;
    }
    await removeProdAdmin(conn, key);
    return `${maskEmail(key)} 를 관리자 명단에서 뺐습니다. 다음 요청부터 관리자가 아닙니다.`;
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((msg) => console.log(msg), exitWith);
}
