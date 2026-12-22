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

it("「자주 묻는 질문」을 가리키는 줄은 따로 떼어 질문의 글을 뽑는다. 문장 가운데 섞인 것은 그대로 글이다", () => {
  const line = "자세한 내용은 아래 「자주 묻는 질문」의 「어떤 카드로 결제하나요?」를 봐 주십시오.";
  expect(proseBlocks(`- 가\n${line}\n나`)).toEqual([
    { kind: "list", lines: ["가"] },
    { kind: "faq", q: "어떤 카드로 결제하나요?", line },
    { kind: "text", lines: ["나"] },
  ]);
  expect(proseBlocks(`참고: ${line}`)[0].kind).toBe("text");
});
