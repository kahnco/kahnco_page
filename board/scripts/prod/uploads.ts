// 고객이 올린 파일 보기 · 내려받기 — 실제 프로젝트용. 읽기만 한다(프로젝트의 문서 · 파일을 고치거나 지우지 않는다).
//
// 쓰는 법
//   yarn -s board:prod:uploads --project yourthoughts-5138d                                  올라온 파일 전부의 목록
//   yarn -s board:prod:uploads --project yourthoughts-5138d --since 2026-12-20T00:00:00+09:00  그 시각 뒤에 올라온 것만
//   yarn -s board:prod:uploads --project yourthoughts-5138d --since 2026-12-20 --out ~/Downloads/board-uploads
//                                                                                            목록 + 이 컴퓨터의 폴더로 내려받기
//
// 저장소(Storage)를 기준으로 본다: 파일은 있는데 정보(Firestore uploads)가 없는 것(고객 화면이 파일을 올린 뒤 정보를 남기다 끊긴 것)도 보인다.
// 내려받는 자리는 <--out>/<프로젝트 번호>/<단계>/<올린 시각>-<원래 이름>. 이미 있는 파일은 덮어쓰지 않고 건너뛴다.
// 고객 이메일은 가려서 찍는다. 저장소 이름은 --bucket → 환경 변수 → board/.env.production.local 에서 찾는다.

import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Timestamp } from "firebase-admin/firestore";
import { cleanUploadName as cleanName, COLLECTIONS, isDeletedProject, projectPath, SUBCOLLECTIONS, UPLOAD_FILE_NAME, UPLOAD_KEY, uploadFilePath } from "../../model.ts";
import { bucketNameFrom, connect, exitWith, type ProdConnection } from "./connect.ts";
import { assertBucket, assertProdTarget, maskEmail, parseArgs } from "./guard.ts";

export interface UploadRow {
  projectId: string;
  title: string;
  stepKey: string;
  /** 저장소 경로. */
  path: string;
  /** 원래 이름(정보가 없으면 저장소 메타데이터의 이름, 그것도 없으면 저장소 파일 이름). */
  name: string;
  size: number;
  /** 올린 시각(밀리초). */
  at: number;
  /** 올린 사람 「이름(가린 이메일)」. 모르면 빈 글자. */
  by: string;
  /** Firestore 에 정보가 있는가. false 면 파일만 있다(화면의 목록에는 보이지 않는다). */
  hasInfo: boolean;
  /** 저장소에 파일이 있는가. false 면 정보만 있다(받을 수 없다). */
  hasFile: boolean;
}

const msOf = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : 0);

/** 올라온 파일 목록. since 를 주면 그 뒤(같은 시각 포함)에 올라온 것만. 오래된 것부터. 지운 프로젝트는 보지 않는다. */
export async function listUploads(conn: ProdConnection, since?: Date): Promise<UploadRow[]> {
  const rows: UploadRow[] = [];
  const projects = await conn.db.collection(COLLECTIONS.projects).get();
  for (const p of projects.docs) {
    if (isDeletedProject(p.data())) continue;
    const title = typeof p.get("title") === "string" ? (p.get("title") as string) : "";
    // 정보는 since 와 상관없이 다 읽는다(파일과 짝을 맞춰야 「정보 없이 파일만」을 가려낸다). 거르기는 맨 끝에서 한다.
    const q = conn.db.collection(`${projectPath(p.id)}/${SUBCOLLECTIONS.uploads}`).orderBy("at");
    const infos = new Map<string, UploadRow>();
    for (const d of (await q.get()).docs) {
      const stepKey = d.get("stepKey");
      const file = d.get("file");
      if (typeof stepKey !== "string" || !UPLOAD_KEY.test(stepKey) || typeof file !== "string" || !UPLOAD_FILE_NAME.test(file)) continue;
      const path = uploadFilePath(p.id, stepKey, file);
      const email = typeof d.get("byEmail") === "string" ? (d.get("byEmail") as string) : "";
      infos.set(path, {
        projectId: p.id,
        title,
        stepKey,
        path,
        name: cleanName(String(d.get("name") ?? file)),
        size: Number(d.get("size")) || 0,
        at: msOf(d.get("at")),
        by: `${String(d.get("byName") ?? "")}${email ? `(${maskEmail(email)})` : ""}`,
        hasInfo: true,
        hasFile: false,
      });
    }
    const prefix = `${projectPath(p.id)}/uploads/`;
    const [files] = await conn.bucket().getFiles({ prefix });
    for (const f of files) {
      const hit = infos.get(f.name);
      if (hit) {
        hit.hasFile = true;
        continue;
      }
      const at = Date.parse(String(f.metadata.timeCreated ?? "")) || 0;
      const [stepKey = "", file = ""] = f.name.slice(prefix.length).split("/");
      const custom = (f.metadata.metadata ?? {}) as Record<string, unknown>;
      rows.push({
        projectId: p.id,
        title,
        stepKey,
        path: f.name,
        name: cleanName(typeof custom.name === "string" ? custom.name : file),
        size: Number(f.metadata.size) || 0,
        at,
        by: "",
        hasInfo: false,
        hasFile: true,
      });
    }
    rows.push(...infos.values());
  }
  return rows.filter((r) => !since || r.at >= since.getTime()).sort((a, b) => a.at - b.at || a.path.localeCompare(b.path));
}

/** 내려받을 자리. 원래 이름의 위험한 글자(폴더 구분 등)는 이미 빠져 있다. */
export function localPath(outDir: string, row: UploadRow): string {
  const stamp = row.path.slice(row.path.lastIndexOf("/") + 1).split("-")[0];
  return resolve(outDir, row.projectId, row.stepKey, `${stamp}-${row.name}`);
}

/** 파일이 있는 것을 폴더로 내려받는다. 이미 있는 자리는 건너뛴다. 줄마다 결과("받음" | "있음") 를 돌려준다. */
export async function downloadUploads(conn: ProdConnection, rows: readonly UploadRow[], outDir: string): Promise<Map<string, "받음" | "있음">> {
  const out = new Map<string, "받음" | "있음">();
  for (const row of rows) {
    if (!row.hasFile) continue;
    const dest = localPath(outDir, row);
    if (!dest.startsWith(resolve(outDir))) throw new Error("거절: 내려받는 자리가 폴더 밖입니다.");
    if (existsSync(dest)) {
      out.set(row.path, "있음");
      continue;
    }
    mkdirSync(resolve(dest, ".."), { recursive: true });
    await conn.bucket().file(row.path).download({ destination: dest });
    out.set(row.path, "받음");
  }
  return out;
}

const seoul = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 사람이 읽는 줄. */
export function uploadLines(rows: readonly UploadRow[], saved?: Map<string, "받음" | "있음">, outDir?: string): string[] {
  const lines: string[] = [];
  let group = "";
  for (const r of rows) {
    const g = `${r.title || "(제목 없음)"} (${r.projectId}) · 단계 ${r.stepKey}`;
    if (g !== group) lines.push("", (group = g));
    const flags = [!r.hasInfo && "정보 없음(화면 목록에 안 보임)", !r.hasFile && "파일 없음", saved?.get(r.path)].filter(Boolean).join(" · ");
    lines.push(`  ${r.at ? seoul.format(new Date(r.at)) : "시각 모름"}  ${r.name}  ${sizeText(r.size)}${r.by ? `  ${r.by}` : ""}${flags ? `  [${flags}]` : ""}`);
  }
  const got = saved ? [...saved.values()].filter((v) => v === "받음").length : 0;
  lines.push(
    "",
    rows.length === 0
      ? "올라온 파일이 없습니다."
      : `모두 ${rows.length}개${saved ? ` · 새로 받은 것 ${got}개 · 이미 있던 것 ${saved.size - got}개 (폴더 ${outDir})` : " · 내려받으려면 --out <폴더> 를 붙이세요"}`,
  );
  return lines;
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<string[]> {
  const args = parseArgs(argv, ["--bucket", "--since", "--out"]);
  const target = assertProdTarget(args, env, { writes: false });
  if (args.positionals.length > 0) throw new Error("쓰는 법: yarn -s board:prod:uploads --project <프로젝트> [--since <ISO 시각>] [--out <폴더>]");
  const sinceText = args.values.get("--since");
  const since = sinceText === undefined ? undefined : new Date(sinceText);
  if (since && Number.isNaN(since.getTime())) throw new Error("거절: --since 는 2026-12-20 또는 2026-12-20T09:00:00+09:00 같은 시각입니다.");
  const outText = args.values.get("--out");
  const outDir = outText ? resolve(outText.replace(/^~(?=\/|$)/, env.HOME ?? "~")) : undefined;
  const bucket = assertBucket(target, bucketNameFrom(args, env));
  console.log(`프로젝트 ${target.projectId} (저장소 ${bucket}) 에 고객이 올린 파일${since ? ` — ${since.toISOString()} 부터` : ""} — 프로젝트는 읽기만 합니다`);
  const conn = connect(target, bucket);
  try {
    const rows = await listUploads(conn, since);
    const saved = outDir ? await downloadUploads(conn, rows, outDir) : undefined;
    return uploadLines(rows, saved, outDir);
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((lines) => {
    for (const line of lines) console.log(line);
  }, exitWith);
}
