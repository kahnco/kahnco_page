// 지운 프로젝트 정리 — 관리 화면에서 지운(「지움」 표시가 붙은) 프로젝트를 실제로 지운다. Admin SDK 로 쓴다(규칙을 거치지 않는다).
//
// 쓰는 법
//   yarn board:prod:purge --dry-run --project yourthoughts-5138d      무엇을 지우게 되는지만(읽기만 한다)
//   yarn board:prod:purge --project yourthoughts-5138d --i-understand-this-writes-to-production
//   yarn board:prod:purge <프로젝트 번호> [번호 …] --project …         적어 준 번호만
//
// 관리 화면의 「프로젝트 지우기」는 프로젝트 문서에 deletedAt(서버 시각)을 적고 명단(memberEmails)을 비울 뿐이다.
// 그 순간부터 어느 고객에게도 보이지 않지만(규칙), 문서 · 항목 · 그림 정보 · 답 · 열람 기록 · 그림 파일은 서버에 남아 있다.
// 이 스크립트가 그것을 지운다: 파일 → 프로젝트 아래의 문서 → 프로젝트 문서 순서(중간에 멈춰도 다음에 다시 찾을 수 있게 문서를 맨 나중에).
//
// 지우는 조건(둘 다 맞아야 한다. 지우기 직전에 문서를 다시 읽어 확인한다)
//   1) 프로젝트 문서에 deletedAt 필드가 있다.   — 살아 있는 프로젝트는 번호를 적어 줘도 지우지 않는다.
//   2) memberEmails 가 비어 있다.               — 표시는 있는데 명단이 남아 있으면 누군가 손으로 고친 것이다. 건너뛰고 알린다.
// 정리하기 전이라면 되살릴 수 있다: 콘솔에서 그 문서의 deletedAt 필드를 지우고, 관리 화면에서 사람을 다시 배정한다.
// 정리한 뒤에는 되살릴 수 없다.
//
// 덧붙여 「어긋난 것」을 알려 준다(읽기만 하고 고치지 않는다): 사람 문서가 없거나 고객사가 다른 이메일이 명단에 남은 프로젝트,
// 고객사 문서가 없는 사람 · 프로젝트. 규칙은 목록을 훑지 못하므로 이것은 관리 화면이 지켜 주는 것이고, 여기서 한 번 더 본다.
// 이메일은 가려서 찍는다.

import { pathToFileURL } from "node:url";
import { COLLECTIONS, projectPath, SUBCOLLECTIONS } from "../../model.ts";
import { bucketNameFrom, connect, exitWith, type ProdConnection } from "./connect.ts";
import { assertBucket, assertProdTarget, maskEmail, parseArgs, type ProdTarget } from "./guard.ts";

export interface PurgeCandidate {
  id: string;
  title: string;
  clientId: string;
  /** 지운 시각(ISO). 시각이 아닌 값이 적혀 있으면 빈 글자. */
  deletedAt: string;
  /** 프로젝트 아래 문서의 수(컬렉션 이름 → 수). */
  docs: Record<string, number>;
  files: number;
  /** 지우지 않는 까닭. 없으면 지운다. */
  skip?: string;
}

export interface PurgeResult {
  candidates: PurgeCandidate[];
  /** 실제로 지운 프로젝트의 번호. dry-run 이면 비어 있다. */
  purged: string[];
  /** 지운 뒤에도 남아 있는 것(문서 · 파일)의 수. 0 이어야 한다. */
  leftovers: number;
}

/** 그 프로젝트의 파일이 놓이는 폴더. 끝의 빗금까지 견주므로 번호가 비슷한 다른 프로젝트의 파일은 걸리지 않는다. */
const filePrefix = (projectId: string) => `${projectPath(projectId)}/`;

function isoOf(value: unknown): string {
  return value && typeof (value as { toDate?: unknown }).toDate === "function" ? (value as { toDate: () => Date }).toDate().toISOString() : "";
}

async function describeProject(conn: ProdConnection, id: string): Promise<PurgeCandidate | null> {
  const ref = conn.db.doc(projectPath(id));
  const snap = await ref.get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  const docs: Record<string, number> = {};
  for (const col of await ref.listCollections()) docs[col.id] = (await col.count().get()).data().count;
  const [files] = await conn.bucket().getFiles({ prefix: filePrefix(id) });
  const members = Array.isArray(data.memberEmails) ? data.memberEmails.length : 0;
  const skip = !("deletedAt" in data)
    ? "지움 표시가 없는(살아 있는) 프로젝트입니다. 지우지 않습니다."
    : members > 0
      ? `지움 표시는 있지만 명단에 ${members}명이 남아 있습니다. 손으로 고친 흔적이라 지우지 않습니다. 콘솔에서 확인하세요.`
      : undefined;
  return { id, title: String(data.title ?? ""), clientId: String(data.clientId ?? ""), deletedAt: isoOf(data.deletedAt), docs, files: files.length, skip };
}

/**
 * 지움 표시가 붙은 프로젝트를 찾는다. only 를 주면 그 번호들만 본다(살아 있는 프로젝트를 적어도 skip 으로 돌아올 뿐 지워지지 않는다).
 * deletedAt 으로 줄을 세우는 질의는 그 필드가 있는 문서만 돌려준다.
 */
export async function findDeleted(conn: ProdConnection, only?: readonly string[]): Promise<PurgeCandidate[]> {
  const ids = only && only.length > 0 ? [...new Set(only)] : (await conn.db.collection(COLLECTIONS.projects).orderBy("deletedAt").select().get()).docs.map((d) => d.id);
  const out: PurgeCandidate[] = [];
  for (const id of ids.sort()) {
    const found = await describeProject(conn, id);
    if (found) out.push(found);
    else out.push({ id, title: "", clientId: "", deletedAt: "", docs: {}, files: 0, skip: "그런 번호의 프로젝트 문서가 없습니다." });
  }
  return out;
}

/** 프로젝트 하나를 실제로 지운다. 지우기 직전에 다시 읽어 조건을 확인한다. 지웠으면 true. */
async function purgeOne(conn: ProdConnection, id: string): Promise<boolean> {
  const now = await describeProject(conn, id);
  if (!now || now.skip) return false;
  const ref = conn.db.doc(projectPath(id));
  for (const file of (await conn.bucket().getFiles({ prefix: filePrefix(id) }))[0]) await file.delete({ ignoreNotFound: true });
  for (const col of await ref.listCollections()) await conn.db.recursiveDelete(col);
  await ref.delete();
  return true;
}

/** 지운 프로젝트 하나에 남은 것(문서 · 파일)의 수. */
async function remaining(conn: ProdConnection, id: string): Promise<number> {
  const ref = conn.db.doc(projectPath(id));
  let n = (await ref.get()).exists ? 1 : 0;
  // 프로젝트 문서가 없어도 아래 컬렉션은 남아 있을 수 있다. 아는 이름 넷과, 그 밖에 있는 것을 모두 센다.
  const names = new Set<string>([...Object.values(SUBCOLLECTIONS), ...(await ref.listCollections()).map((c) => c.id)]);
  for (const name of names) n += (await ref.collection(name).count().get()).data().count;
  n += (await conn.bucket().getFiles({ prefix: filePrefix(id) }))[0].length;
  return n;
}

/** 찾고, (dry-run 이 아니면) 지우고, 남은 것을 센다. */
export async function runPurge(conn: ProdConnection, options: { dryRun?: boolean; only?: readonly string[] } = {}): Promise<PurgeResult> {
  const candidates = await findDeleted(conn, options.only);
  const purged: string[] = [];
  let leftovers = 0;
  if (!options.dryRun) {
    for (const c of candidates) {
      if (c.skip) continue;
      if (await purgeOne(conn, c.id)) {
        purged.push(c.id);
        leftovers += await remaining(conn, c.id);
      }
    }
  }
  return { candidates, purged, leftovers };
}

/**
 * 어긋난 것을 찾아 한국어 줄로 돌려준다. 읽기만 한다. 없으면 빈 목록.
 * 관리 화면만 썼다면 생기지 않는 것들이다(스크립트 · 콘솔로 고쳤거나, 화면을 거치지 않고 지운 경우).
 */
export async function audit(conn: ProdConnection): Promise<string[]> {
  const { db } = conn;
  const [clients, people, projects] = await Promise.all([
    db.collection(COLLECTIONS.clients).select().get(),
    db.collection(COLLECTIONS.people).select("clientId").get(),
    db.collection(COLLECTIONS.projects).select("clientId", "memberEmails", "deletedAt").get(),
  ]);
  const clientIds = new Set(clients.docs.map((d) => d.id));
  const personClient = new Map(people.docs.map((d) => [d.id, String(d.get("clientId") ?? "")]));
  const lines: string[] = [];
  for (const [email, clientId] of personClient) {
    if (!clientIds.has(clientId)) lines.push(`사람 ${maskEmail(email)}: 고객사 문서(${clientId})가 없습니다.`);
  }
  for (const p of projects.docs) {
    if (p.get("deletedAt") !== undefined) continue;
    const clientId = String(p.get("clientId") ?? "");
    if (!clientIds.has(clientId)) lines.push(`프로젝트 ${p.id}: 고객사 문서(${clientId})가 없습니다. 관리 화면의 목록에 나오지 않습니다.`);
    const members: unknown = p.get("memberEmails");
    for (const email of Array.isArray(members) ? members.map(String) : []) {
      const of = personClient.get(email);
      if (of === undefined) lines.push(`프로젝트 ${p.id}: 명단의 ${maskEmail(email)} 는 사람 문서가 없습니다(볼 수 없는 상태). 같은 이메일을 다시 등록하면 이 배정이 되살아납니다.`);
      else if (of !== clientId) lines.push(`프로젝트 ${p.id}: 명단의 ${maskEmail(email)} 는 다른 고객사의 사람입니다(규칙이 막아 볼 수 없는 상태).`);
    }
  }
  return lines;
}

/** 결과를 한국어 줄로. */
export function purgeLines(target: ProdTarget, result: PurgeResult, auditLines: readonly string[], dryRun: boolean): string[] {
  const lines = [`지운 프로젝트 정리 — 프로젝트 ${target.projectId}${dryRun ? " (읽기만 했습니다)" : ""}`, ""];
  if (result.candidates.length === 0) lines.push("지움 표시가 붙은 프로젝트가 없습니다. 정리할 것이 없습니다.");
  for (const c of result.candidates) {
    const docs = Object.entries(c.docs)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, n]) => `${name} ${n}`)
      .join(" · ");
    const what = `${c.id} 「${c.title}」 지운 시각 ${c.deletedAt || "알 수 없음"} — 문서: ${docs || "없음"} · 파일 ${c.files}개`;
    if (c.skip) lines.push(`건너뜀  ${c.id} — ${c.skip}`);
    else lines.push(`${dryRun ? "지울 것" : result.purged.includes(c.id) ? "지움   " : "못 지움"}  ${what}`);
  }
  const skipped = result.candidates.filter((c) => c.skip).length;
  lines.push(
    "",
    dryRun
      ? `지울 프로젝트 ${result.candidates.length - skipped}개 · 건너뛸 것 ${skipped}개. 실제로 지우려면 --dry-run 을 빼고 쓰기 옵션을 붙이세요. 지운 뒤에는 되살릴 수 없습니다.`
      : `지운 프로젝트 ${result.purged.length}개 · 건너뛴 것 ${skipped}개 · 지운 뒤 남은 문서 · 파일 ${result.leftovers}개`,
    "",
    auditLines.length === 0 ? "어긋난 것 점검: 없음" : `어긋난 것 점검: ${auditLines.length}건 (알리기만 합니다. 고치지 않았습니다)`,
    ...auditLines.map((l) => `  - ${l}`),
  );
  return lines;
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<{ lines: string[]; ok: boolean }> {
  const args = parseArgs(argv, ["--bucket"]);
  const dryRun = args.flags.has("--dry-run");
  const target = assertProdTarget(args, env, { writes: !dryRun, knownFlags: ["--dry-run"] });
  for (const id of args.positionals) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("거절: 프로젝트 번호의 모양이 아닙니다. 관리 화면 주소(/admin/p/ 뒤)의 번호를 적어 주세요.");
  }
  const bucket = assertBucket(target, bucketNameFrom(args, env));
  console.log(`프로젝트 ${target.projectId} (저장소 ${bucket}) 의 지운 프로젝트를 ${dryRun ? "찾아봅니다 — 읽기만 합니다" : "실제로 지웁니다"}`);
  const conn = connect(target, bucket);
  try {
    const result = await runPurge(conn, { dryRun, only: args.positionals });
    return { lines: purgeLines(target, result, await audit(conn), dryRun), ok: result.leftovers === 0 };
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(({ lines, ok }) => {
    for (const line of lines) console.log(line);
    process.exit(ok ? 0 : 1);
  }, exitWith);
}
