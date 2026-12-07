// 고객의 이메일을 현황판에 등록한다. 지금은 에뮬레이터 전용이다(emulator.ts 의 잠금 장치).
// 그 사람이 가입했는지는 몰라도 된다. 등록해 두면, 그 이메일로 가입하고 이메일 인증을 마친 사람이
// 적어 준 프로젝트를 보게 된다.
//
// 쓰는 법
//   yarn board:register <이메일> <이름> <고객사 번호> <프로젝트 번호> [프로젝트 번호 …]
//   yarn board:register --off <이메일>        그 사람의 접근을 바로 끊는다(active: false)
// 예
//   yarn board:register new@motungi.example.com 새사람 client-motungi pjMotungiOrderApp001

import { pathToFileURL } from "node:url";
import { emailKey, isUsableEmailKey } from "../model.ts";
import {
  assertEmulatorsRunning,
  getDocumentFields,
  patchDocument,
  readTarget,
  setDocument,
  type EmulatorTarget,
} from "./emulator.ts";

type Str = { stringValue?: string };

function str(fields: Record<string, unknown>, name: string): string {
  return (fields[name] as Str | undefined)?.stringValue ?? "";
}

export interface Registration {
  email: string;
  name: string;
  clientId: string;
  projectIds: string[];
}

/**
 * 사람 문서(boardPeople/{이메일})를 만들고, 프로젝트의 memberEmails 에 그 이메일을 넣는다.
 * 고객사가 없거나, 프로젝트가 없거나, 프로젝트의 고객사가 다르면 아무것도 쓰지 않고 멈춘다.
 */
export async function register(target: EmulatorTarget, input: Registration): Promise<string> {
  await assertEmulatorsRunning(target);
  const key = emailKey(input.email);
  if (!isUsableEmailKey(key)) throw new Error(`이메일 모양이 아닙니다: "${input.email}"`);
  if (!input.name.trim()) throw new Error("이름이 비어 있습니다.");
  if (input.projectIds.length === 0) throw new Error("프로젝트 번호가 하나는 있어야 합니다.");

  const client = await getDocumentFields(target, `boardClients/${input.clientId}`);
  if (!client) throw new Error(`고객사 "${input.clientId}" 가 없습니다.`);

  const existing = await getDocumentFields(target, `boardPeople/${key}`);
  if (existing && str(existing, "clientId") !== input.clientId) {
    throw new Error(
      `${key} 는 이미 다른 고객사(${str(existing, "clientId")})에 등록되어 있습니다. 한 사람은 한 고객사에만 속합니다.`,
    );
  }

  // 먼저 전부 확인하고, 문제가 없을 때만 쓴다.
  const members = new Map<string, string[]>();
  for (const pid of input.projectIds) {
    const pj = await getDocumentFields(target, `boardProjects/${pid}`);
    if (!pj) throw new Error(`프로젝트 "${pid}" 가 없습니다.`);
    if (str(pj, "clientId") !== input.clientId) {
      throw new Error(`프로젝트 "${pid}" 는 고객사 "${input.clientId}" 의 것이 아닙니다.`);
    }
    const values =
      (pj.memberEmails as { arrayValue?: { values?: Str[] } } | undefined)?.arrayValue?.values ?? [];
    members.set(
      pid,
      values.map((v) => v.stringValue ?? "").filter(Boolean),
    );
  }

  await setDocument(target, `boardPeople/${key}`, {
    email: key,
    name: input.name.trim(),
    clientId: input.clientId,
    clientName: str(client, "name") || undefined,
    active: true,
    createdAt: new Date(),
  });
  for (const [pid, list] of members) {
    if (!list.includes(key)) await patchDocument(target, `boardProjects/${pid}`, { memberEmails: [...list, key] });
  }
  return key;
}

/** 그 사람의 접근을 바로 끊는다. 프로젝트의 목록에는 남겨 둔다(규칙이 active 를 본다). */
export async function deactivate(target: EmulatorTarget, email: string): Promise<string> {
  await assertEmulatorsRunning(target);
  const key = emailKey(email);
  if (!(await getDocumentFields(target, `boardPeople/${key}`))) throw new Error(`${key} 는 등록되어 있지 않습니다.`);
  await patchDocument(target, `boardPeople/${key}`, { active: false });
  return key;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const target = readTarget();
  const work =
    args[0] === "--off"
      ? deactivate(target, args[1] ?? "").then((key) => `${key} 의 접근을 껐습니다.`)
      : args.length >= 4
        ? register(target, { email: args[0], name: args[1], clientId: args[2], projectIds: args.slice(3) }).then(
            (key) => `${key} 를 등록했습니다. 이 이메일로 가입하고 이메일 인증을 마치면 프로젝트가 보입니다.`,
          )
        : Promise.reject(
            new Error("쓰는 법: yarn board:register <이메일> <이름> <고객사 번호> <프로젝트 번호> [프로젝트 번호 …]"),
          );
  work.then(
    (msg) => console.log(msg),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
