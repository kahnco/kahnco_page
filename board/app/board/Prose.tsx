import { proseBlocks } from "../prose";

/** 여러 줄로 적은 설명. 「- 」로 시작하는 줄은 작은 목록으로, 나머지는 줄바꿈을 살린 문단으로 그린다. */
export function Prose({ text }: { text: string }) {
  return (
    <>
      {proseBlocks(text).map((b, i) =>
        b.kind === "list" ? (
          <ul key={i}>
            {b.lines.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{b.lines.join("\n")}</p>
        ),
      )}
    </>
  );
}
