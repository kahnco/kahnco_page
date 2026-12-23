export interface ProseBlock {
  kind: "text" | "list";
  lines: string[];
}

/** 글을 줄 단위로 나눠, 잇달아 나오는 「- 」 줄은 목록 하나로, 나머지는 문단 하나로 묶는다. */
export function proseBlocks(text: string): ProseBlock[] {
  const blocks: ProseBlock[] = [];
  for (const line of text.split("\n")) {
    const kind = line.startsWith("- ") ? "list" : "text";
    const t = kind === "list" ? line.slice(2) : line;
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind) last.lines.push(t);
    else blocks.push({ kind, lines: [t] });
  }
  return blocks;
}
