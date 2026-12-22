import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { readTarget } from "../scripts/emulator.ts";
import { publishDir } from "../scripts/publish.ts";
import { EXAMPLE_DIR } from "../scripts/seed.ts";

/** 글자 한 줄이 든 한 쪽짜리 PDF. */
export const PDF = Buffer.from(
  [
    "%PDF-1.4",
    "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
    "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>endobj",
    "4 0 obj<</Length 39>>stream\nBT /F 24 Tf 40 100 Td (CONTRACT) Tj ET \nendstream endobj",
    "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj",
    "trailer<</Root 1 0 R>>",
    "%%EOF",
  ].join("\n"),
);
/** 빈 zip(파일 하나 없는 것)에 머리만 붙인 것. 내려받은 바이트를 견주는 데만 쓴다. */
export const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(3000, 7)]);

export const PDF_NAME = "모퉁이빵집_개발용역계약서_최종.pdf";
export const ZIP_NAME = "화면 원본 모음(2026-11-20에 정리한 아주 긴 이름의 압축 파일).zip";

/** 예시 판에 상세 글과 첨부를 붙여 올린다. 예시 폴더는 고치지 않고 임시 폴더의 사본을 쓴다. */
export async function publishWithFiles(): Promise<void> {
  const dir = mkdtempSync(resolve(tmpdir(), "board-files-"));
  try {
    cpSync(EXAMPLE_DIR, dir, { recursive: true });
    const board = JSON.parse(readFileSync(resolve(dir, "board.json"), "utf8"));
    const item = (list: string, id: string) => board[list].find((it: { id: string }) => it.id === id);
    Object.assign(item("done", "done-design"), {
      body: "계약서와 화면 설계를 확정했습니다.\n바뀐 곳은 두 군데입니다.\n- 결제는 두 번에 나눕니다\n- 납품일은 그대로입니다",
      files: ["f-contract", "f-source"],
    });
    Object.assign(item("todo", "todo-pay"), { body: "카드와 간편결제를 붙입니다." });
    board.media["f-contract"] = { file: "contract.pdf", name: PDF_NAME };
    board.media["f-source"] = { file: "source.zip", name: ZIP_NAME };
    writeFileSync(resolve(dir, "board.json"), JSON.stringify(board));
    writeFileSync(resolve(dir, "media/contract.pdf"), PDF);
    writeFileSync(resolve(dir, "media/source.zip"), ZIP);
    await publishDir(readTarget(), dir);
  } finally {
    rmSync(dir, { recursive: true });
  }
}
