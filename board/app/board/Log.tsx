import { Fragment } from "react";
import { fileLabel, type LogLine } from "../log";
import { openPdf, saveFile } from "../media";
import { OpenFile } from "./OpenFile";
import { Prose } from "./Prose";
import type { Zoomed } from "./Shot";

/** 「끝난 일」의 줄들. 첨부와 화면은 줄 끝 괄호 안의 글자를 눌러 연다. */
export function Log({ lines, onZoom, onFile }: { lines: readonly LogLine[]; onZoom: (z: Zoomed) => void; onFile: () => void }) {
  if (lines.length === 0) return <p className="desc">아직 끝난 일이 없습니다.</p>;
  return (
    <ul className="log">
      {lines.map((l) => (
        <li key={l.id}>
          {l.when} {l.text}
          {l.screens.length > 0 && (
            <>
              {" "}
              (
              <button type="button" className="tbtn" aria-label={`${l.text} 화면 보기`} onClick={() => onZoom({ pics: l.screens, at: 0 })}>
                화면 보기
              </button>
              )
            </>
          )}
          {l.files.map((f) => (
            <Fragment key={f.id}>
              {" "}
              (<OpenFile label={fileLabel(f)} name={f.name} run={() => (f.type === "pdf" ? openPdf : saveFile)(f.path, f.name).then(onFile)} />)
            </Fragment>
          ))}
          {l.body && (
            <div className="log-b">
              <Prose text={l.body} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
