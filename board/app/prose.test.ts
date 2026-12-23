import { expect, it } from "vitest";
import { proseBlocks } from "./prose";

it("「- 」 줄만 목록으로 묶고, 앞뒤 글은 순서대로 문단으로 둔다", () => {
  expect(proseBlocks("가\n나\n- 다\n- 라\n마")).toEqual([
    { kind: "text", lines: ["가", "나"] },
    { kind: "list", lines: ["다", "라"] },
    { kind: "text", lines: ["마"] },
  ]);
  // 붙임표가 든 글, 빈칸 없는 붙임표는 목록이 아니다.
  expect(proseBlocks("D-U-N-S - 번호\n-1도")).toEqual([{ kind: "text", lines: ["D-U-N-S - 번호", "-1도"] }]);
});
