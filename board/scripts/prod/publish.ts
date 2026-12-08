// 판 올리기 — 실제 프로젝트용. 프로젝트 폴더(board.json + media/)를 Admin SDK 로 올린다.
//
// 쓰는 법
//   yarn board:prod:publish <프로젝트 폴더> --dry-run --project yourthoughts-5138d      무엇이 바뀌는지만(읽기만 한다)
//   yarn board:prod:publish <프로젝트 폴더> --project yourthoughts-5138d --i-understand-this-writes-to-production
//
// 에뮬레이터용(../publish.ts)과 같은 코드를 쓴다: 판 파일 확인(board-file.ts), 파일 확인과 부가 정보 지우기(media-file.ts),
// 무엇을 쓰고 지울지 정하는 계획(planPublish), 쓰는 순서(applyPlan). 다른 것은 저장소(PublishStore) 구현 하나뿐이다.
// 절대 건드리지 않는 것도 같다: 답(answers), 열람 기록(events), 볼 수 있는 사람(memberEmails), 고객사 · 이름 · 상태.
// 파일은 내려받기 토큰 없이 올린다(firebaseStorageDownloadTokens 메타데이터를 붙이지 않는다).

import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { FieldValue } from "firebase-admin/firestore";
import { projectPath, SUBCOLLECTIONS } from "../../model.ts";
import { publishBoard, PublishProblems, readProjectDir, summaryLines, type PublishPlan, type PublishStore } from "../publish.ts";
import { bucketNameFrom, connect, exitWith, type ProdConnection } from "./connect.ts";
import { assertBucket, assertProdTarget, parseArgs } from "./guard.ts";

/** Admin SDK 에 붙는 저장소. 에뮬레이터용 emulatorStore 와 같은 일을 한다. */
export function adminStore(conn: ProdConnection): PublishStore {
  const { db } = conn;
  const sub = (pid: string, name: string) => db.collection(`${projectPath(pid)}/${name}`);
  const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return {
    async projectTitle(pid) {
      const snap = await db.doc(projectPath(pid)).get();
      // 지운 프로젝트(지움 표시가 붙은 것)는 없는 것으로 친다. 지운 프로젝트에는 올리지 않는다.
      return snap.exists && snap.get("deletedAt") === undefined ? (text(snap.get("title")) ?? "") : null;
    },
    async itemIds(pid) {
      return (await sub(pid, SUBCOLLECTIONS.items).select().get()).docs.map((d) => d.id);
    },
    async mediaDocs(pid) {
      return (await sub(pid, SUBCOLLECTIONS.media).select("path", "poster").get()).docs.map((d) => ({
        id: d.id,
        paths: [text(d.get("path")), text(d.get("poster"))].filter((p): p is string => Boolean(p)),
      }));
    },
    async answeredItemIds(pid) {
      // 답은 읽기만 한다.
      const ids = (await sub(pid, SUBCOLLECTIONS.answers).select("itemId").get()).docs.map((d) => text(d.get("itemId")));
      return [...new Set(ids.filter((id): id is string => Boolean(id)))];
    },
    async patchProject(pid, data) {
      // 적어 준 필드만 고친다. 값이 없는 필드는 지운다. 문서가 없으면 실패한다(프로젝트를 만들지 않는다).
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) patch[k] = v === undefined ? FieldValue.delete() : v;
      await db.doc(projectPath(pid)).update(patch);
    },
    async setDoc(path, data) {
      await db.doc(path).set(data);
    },
    async deleteDoc(path) {
      await db.doc(path).delete();
    },
    async upload(path, bytes, contentType) {
      const file = conn.bucket().file(path);
      const [exists] = await file.exists();
      if (exists) {
        const [meta] = await file.getMetadata();
        const md5 = createHash("md5").update(bytes).digest("base64");
        if (meta.md5Hash === md5 && meta.contentType === contentType) return false;
      }
      // 메타데이터는 종류 하나만 적는다. 내려받기 토큰을 붙이지 않는다.
      await file.save(Buffer.from(bytes), { resumable: false, contentType, metadata: { contentType } });
      return true;
    },
    async deleteFile(path) {
      await conn.bucket().file(path).delete({ ignoreNotFound: true });
    },
  };
}

/** 프로젝트 폴더 하나를 올린다. 폴더 확인은 붙기 전에 한다(틀린 판이면 요청을 하나도 보내지 않는다). */
export async function publishDirProd(
  conn: ProdConnection,
  dir: string,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<{ title: string; plan: PublishPlan; uploaded: number }> {
  const { board, files } = readProjectDir(dir);
  return publishBoard(adminStore(conn), board, files, options);
}

export async function main(argv: readonly string[], env: Record<string, string | undefined> = process.env): Promise<string[]> {
  const args = parseArgs(argv, ["--bucket"]);
  const dryRun = args.flags.has("--dry-run");
  const target = assertProdTarget(args, env, { writes: !dryRun, knownFlags: ["--dry-run"] });
  if (args.positionals.length !== 1) {
    throw new Error("쓰는 법: yarn board:prod:publish <프로젝트 폴더> [--dry-run] --project <프로젝트> [--i-understand-this-writes-to-production]");
  }
  const bucket = assertBucket(target, bucketNameFrom(args, env));
  // 폴더가 틀렸으면 붙기 전에 멈춘다.
  readProjectDir(args.positionals[0]);
  console.log(`프로젝트 ${target.projectId} (저장소 ${bucket}) ${dryRun ? "— 읽기만 합니다" : "에 올립니다"}`);
  const conn = connect(target, bucket);
  try {
    const { title, plan, uploaded } = await publishDirProd(conn, args.positionals[0], { dryRun });
    return summaryLines(title, plan, dryRun, uploaded);
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (lines) => {
      for (const line of lines) console.log(line);
    },
    (err: unknown) => {
      if (err instanceof PublishProblems) {
        console.error(`올리지 않았습니다. 고칠 곳 ${err.problems.length}군데:`);
        for (const p of err.problems) console.error(`  - ${p}`);
        process.exit(1);
      }
      exitWith(err);
    },
  );
}
