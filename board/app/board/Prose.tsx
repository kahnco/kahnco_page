import { proseBlocks } from "../prose";

/** 여러 줄로 적은 설명. 한 줄이 한 문단이고, 「- 」로 시작하는 줄은 작은 목록으로 그린다. */
export function Prose({ text }: { text: string }) {
  return (
    <>
      {proseBlocks(text).map((b, i) =>
        b.kind === "text" ? (
          b.lines.filter(Boolean).map((t, j) => <p key={`${i}-${j}`}>{t}</p>)
        ) : (
          <ul key={i}>
            {b.lines.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}
