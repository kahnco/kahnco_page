export type ProseBlock =
  | { kind: "text" | "list"; lines: string[] }
  /** 「자주 묻는 질문」의 한 질문을 가리키는 줄. line 은 적힌 그대로의 글(그런 질문이 없을 때 쓴다). */
  | { kind: "faq"; q: string; line: string };

/** 「자세한 내용은 아래 「자주 묻는 질문」의 「…」를 봐 주십시오.」 */
const SEE_FAQ = /^자세한 내용은 아래 「자주 묻는 질문」의 「(.+)」[을를] 봐 주십시오\.$/;

/** 글을 줄 단위로 나눠, 잇달아 나오는 「- 」 줄은 목록 하나로, 질문을 가리키는 줄은 링크로, 나머지는 문단 하나로 묶는다. */
export function proseBlocks(text: string): ProseBlock[] {
  const blocks: ProseBlock[] = [];
  for (const line of text.split("\n")) {
    const see = SEE_FAQ.exec(line);
    if (see) {
      blocks.push({ kind: "faq", q: see[1], line });
      continue;
    }
    const kind = line.startsWith("- ") ? "list" : "text";
    const t = kind === "list" ? line.slice(2) : line;
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind) last.lines.push(t);
    else blocks.push({ kind, lines: [t] });
  }
  return blocks;
}
