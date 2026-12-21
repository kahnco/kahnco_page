// 고객 현황판 규칙(board/*.rules)에 CTO 보고판 조각(cto-board/rules/*.rules)을 끼워 넣어
// 이 프로젝트(yourthoughts-5138d) 하나에 올릴 규칙 파일을 만든다.
//   node cto-board/scripts/merge-rules.ts          → cto-board/firestore.rules, cto-board/storage.rules 를 새로 쓴다
//   node cto-board/scripts/merge-rules.ts --check  → 지금 파일이 새로 만든 것과 같은지만 본다(다르면 1로 끝난다)
//
// 끼워 넣는 자리: 원본의 맨 끝 「  }\n}\n」(가장 바깥 match 를 닫는 줄) 바로 앞. 원본의 다른 글자는 한 자도 바꾸지 않는다.
// 그래서 합친 파일에서 조각을 빼면 원본과 바이트 단위로 같다(cto-board/tests/merge.test.ts 가 확인).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ctoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const boardDir = resolve(ctoDir, "../board");
const TAIL = "  }\n}\n";

export const PAIRS = [
  { board: resolve(boardDir, "firestore.rules"), part: resolve(ctoDir, "rules/cto.firestore.rules"), out: resolve(ctoDir, "firestore.rules") },
  { board: resolve(boardDir, "storage.rules"), part: resolve(ctoDir, "rules/cto.storage.rules"), out: resolve(ctoDir, "storage.rules") },
];

export const HEADER =
  "// 이 파일은 만든 파일입니다. 고치지 마세요 — board/*.rules(고객 현황판)와 cto-board/rules/*.rules(CTO 보고판)를 고친 뒤\n" +
  "// node cto-board/scripts/merge-rules.ts 를 돌립니다. 이 프로젝트의 규칙은 이 파일 하나로 올립니다(cto-board/README.md).\n";

export function merge(board: string, part: string): string {
  if (!board.endsWith(TAIL)) throw new Error("원본 규칙의 끝이 예상과 다릅니다(  }\\n}\\n). 끼워 넣을 자리를 찾지 못했습니다.");
  if (!part.endsWith("\n")) throw new Error("조각은 줄바꿈으로 끝나야 합니다.");
  const head = board.slice(0, -TAIL.length);
  const first = board.indexOf("\n") + 1; // rules_version 줄 다음에 머리말
  return head.slice(0, first) + HEADER + head.slice(first) + "\n" + part + TAIL;
}

export function unmerge(merged: string, part: string): string {
  return merged.replace(HEADER, "").replace("\n" + part, "");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const p of PAIRS) {
    const want = merge(readFileSync(p.board, "utf8"), readFileSync(p.part, "utf8"));
    let have = "";
    try { have = readFileSync(p.out, "utf8"); } catch { /* 없음 */ }
    if (have === want) { console.log(`같음  ${p.out}`); continue; }
    if (check) { console.error(`다름  ${p.out} — node cto-board/scripts/merge-rules.ts 를 돌리세요`); stale++; continue; }
    writeFileSync(p.out, want);
    console.log(`씀    ${p.out}`);
  }
  process.exit(stale ? 1 : 0);
}
