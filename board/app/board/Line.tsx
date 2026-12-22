import { useId, useState } from "react";
import { itemFiles, type ItemView, type MediaView } from "../data";
import { Attachment } from "./Attachment";
import { Clip } from "./Clip";
import { Prose } from "./Prose";
import { Shot, type Zoomed } from "./Shot";

export interface LineProps {
  item: ItemView;
  /** 앞 칸의 글자(「지금」, 「다음 · 1~3일차」, 「12월 22일」). */
  when: string;
  media: Record<string, MediaView>;
  onZoom: (z: Zoomed) => void;
  /** 첨부를 미리 보거나 내려받았을 때(열람 기록). */
  onFile: () => void;
}

/**
 * 「칸코테크 작업 현황」의 한 줄(언제 · 무엇). 상세 글이나 첨부가 있으면 줄 전체가 버튼이고, 누르면 바로 아래에 펼쳐진다.
 * 둘 다 없으면 화살표 없는 글자 줄이다. 접힌 동안 안의 그림은 받지 않는다.
 */
export function Line({ item, when, media, onZoom, onFile }: LineProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const files = itemFiles(item, media);
  const screens = files.filter((m) => m.type === "image" || m.type === "video");
  const attached = files.filter((m) => m.type === "pdf" || m.type === "file");
  const row = (
    <>
      <span className="when tnum">{when}</span>
      <span className="t">{item.title}</span>
    </>
  );
  if (!item.body && files.length === 0) return <div className="ln">{row}</div>;
  return (
    <>
      <button type="button" className="ln" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {row}
      </button>
      {open && (
        <div className="dt" id={id}>
          {item.body && (
            <div className="tx">
              <Prose text={item.body} />
            </div>
          )}
          {screens.length > 0 && (
            <div className="past">
              {screens.map((m) => {
                const label = m.caption || item.title;
                return (
                  <figure className={m.w > m.h ? "shot flowfig" : "shot"} key={m.id}>
                    {m.type === "video" ? <Clip media={m} label={label} /> : <Shot media={m} label={label} onZoom={onZoom} />}
                    <figcaption>{label}</figcaption>
                  </figure>
                );
              })}
            </div>
          )}
          {attached.length > 0 && (
            <ul className="files">
              {attached.map((m) => (
                <Attachment key={m.id} file={m} onFile={onFile} />
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
