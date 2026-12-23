// 고객이 절차 단계에서 보낸 것 전부(파일 + 글 + 다 했습니다)를 시각순으로 한 번에 — 실제 프로젝트용. 읽기만 한다.
//
// 쓰는 법
//   yarn -s board:prod:submissions --project yourthoughts-5138d                              보낸 것 전부
//   yarn -s board:prod:submissions --project yourthoughts-5138d --since 2026-12-24             그 시각 뒤에 온 것만
//
// 파일은 board:prod:uploads 와 같은 목록이다(저장소 기준, 정보 없이 파일만 있는 것도 보인다). 내려받기는 board:prod:uploads --out.
// 글 · 다 했습니다는 Firestore submissions. 「다 했습니다」를 받아도 판의 단계는 자동으로 끝나지 않는다 — 확인한 뒤 판 파일의 done 을 적고 다시 올린다.
// 보낸 사람의 이메일은 가려서 찍는다. 보낸 글(D-U-N-S 번호 · 회사 메일 같은 것)은 그대로 찍는다.

import { pathToFileURL } from "node:url";
import { Timestamp } from "firebase-admin/firestore";
import { COLLECTIONS, isDeletedProject, projectPath, SUBCOLLECTIONS, UPLOAD_KEY } from "../../model.ts";
import { bucketNameFrom, connect, exitWith, type ProdConnection } from "./connect.ts";
import { assertBucket, assertProdTarget, maskEmail, parseArgs } from "./guard.ts";
import { listUploads } from "./uploads.ts";

export interface SubmissionRow {
  projectId: string;
  title: string;
  stepKey: string;
  kind: "file" | "text" | "done";
  /** file: 원래 이름과 크기, text: 보낸 글, done: 메모(없으면 빈 글자). */
  what: string;
  at: number;
  /** 「이름(가린 이메일)」. 모르면 빈 글자. */
  by: string;
  /** 파일의 짝이 맞지 않을 때의 표시(정보 없음 · 파일 없음). */
  flag: string;
}

const msOf = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : 0);
const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 글 · 다 했습니다 전부. since 를 주면 그 뒤(같은 시각 포함)만. 지운 프로젝트는 보지 않는다. */
export async function listNotes(conn: ProdConnection, since?: Date): Promise<SubmissionRow[]> {
  const rows: SubmissionRow[] = [];
  for (const p of (await conn.db.collection(COLLECTIONS.projects).get()).docs) {
    if (isDeletedProject(p.data())) continue;
    const title = typeof p.get("title") === "string" ? (p.get("title") as string) : "";
    let q = conn.db.collection(`${projectPath(p.id)}/${SUBCOLLECTIONS.submissions}`).orderBy("at");
    if (since) q = q.where("at", ">=", Timestamp.fromDate(since));
    for (const d of (await q.get()).docs) {
      const stepKey = d.get("stepKey");
      const kind = d.get("kind");
      if (typeof stepKey !== "string" || !UPLOAD_KEY.test(stepKey) || (kind !== "text" && kind !== "done")) continue;
      const email = typeof d.get("byEmail") === "string" ? (d.get("byEmail") as string) : "";
      rows.push({
        projectId: p.id,
        title,
        stepKey,
        kind,
        what: String((kind === "text" ? d.get("value") : d.get("note")) ?? ""),
        at: msOf(d.get("at")),
        by: `${String(d.get("byName") ?? "")}${email ? `(${maskEmail(email)})` : ""}`,
        flag: "",
      });
    }
  }
  return rows;
}

/** 파일 + 글 + 다 했습니다를 한 목록으로. 프로젝트마다, 그 안에서 오래된 것부터. */
export async function listSubmissions(conn: ProdConnection, since?: Date): Promise<SubmissionRow[]> {
  const files: SubmissionRow[] = (await listUploads(conn, since)).map((u) => ({
    projectId: u.projectId,
    title: u.title,
    stepKey: u.stepKey,
    kind: "file",
    what: `${u.name} ${sizeText(u.size)}`,
    at: u.at,
    by: u.by,
    flag: [!u.hasInfo && "정보 없음(화면 목록에 안 보임)", !u.hasFile && "파일 없음"].filter(Boolean).join(" · "),
  }));
  const all = [...files, ...(await listNotes(conn, since))];
  return all.sort((a, b) => a.projectId.localeCompare(b.projectId) || a.at - b.at || a.stepKey.localeCompare(b.stepKey));
}

const seoul = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const KIND = { file: "파일", text: "글", done: "다 했습니다" } as const;

/** 사람이 읽는 줄. */
export function submissionLines(rows: readonly SubmissionRow[]): string[] {
  const lines: string[] = [];
  let group = "";
  for (const r of rows) {
    const g = `${r.title || "(제목 없음)"} (${r.projectId})`;
    if (g !== group) lines.push("", (group = g));
    const what = r.what ? `  ${r.what}` : "";
    lines.push(`  ${r.at ? seoul.format(new Date(r.at)) : "시각 모름"}  [${r.stepKey}] ${KIND[r.kind]}${what}${r.by ? `  ${r.by}` : ""}${r.flag ? `  [${r.flag}]` : ""}`);
  }
  const count = (k: SubmissionRow["kind"]) => rows.filter((r) => r.kind === k).length;
  lines.push(
    "",
    rows.length === 0
      ? "보낸 것이 없습니다."
      : `모두 ${rows.length}건 · 파일 ${count("file")} · 글 ${count("text")} · 다 했습니다 ${count("done")}${count("file") > 0 ? " · 파일을 내려받으려면 board:prod:uploads --out <폴더>" : ""}`,
  );
  return lines;
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<string[]> {
  const args = parseArgs(argv, ["--bucket", "--since"]);
  const target = assertProdTarget(args, env, { writes: false });
  if (args.positionals.length > 0) throw new Error("쓰는 법: yarn -s board:prod:submissions --project <프로젝트> [--since <ISO 시각>]");
  const sinceText = args.values.get("--since");
  const since = sinceText === undefined ? undefined : new Date(sinceText);
  if (since && Number.isNaN(since.getTime())) throw new Error("거절: --since 는 2026-12-20 또는 2026-12-20T09:00:00+09:00 같은 시각입니다.");
  const bucket = assertBucket(target, bucketNameFrom(args, env));
  console.log(`프로젝트 ${target.projectId} 에 고객이 보낸 것(파일 · 글 · 다 했습니다)${since ? ` — ${since.toISOString()} 부터` : ""} — 읽기만 합니다`);
  const conn = connect(target, bucket);
  try {
    return submissionLines(await listSubmissions(conn, since));
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((lines) => {
    for (const line of lines) console.log(line);
  }, exitWith);
}
