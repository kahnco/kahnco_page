import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { GuideStep } from "../../model";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { dueLabel, isReady, nextRow, partState, rowState, splitRows, type Got, type Part, type Row } from "../tasks";
import { AskForm } from "./AskForm";
import { FileSend, type SendFile } from "./FileSend";
import { OutLink } from "./OutLink";
import { Prose } from "./Prose";
import { ReviewPane } from "./ReviewPane";
import type { Zoomed } from "./Shot";
import { TextSend, type SendSubmit } from "./TextSend";
import { useNarrow } from "./useNarrow";

interface TodoProps {
  rows: readonly Row[];
  items: readonly ItemView[];
  guide: readonly GuideStep[];
  media: Record<string, MediaView>;
  got: Got;
  /** 목록 맨 아래의 한 줄. */
  note?: string;
  /** 「2026-12-24」. */
  today: string;
  /** 고객이 보낼 수 있는가. false 면 관리자 미리보기 — 칸이 같은 자리에 보이지만 누를 수 없다. */
  canSend: boolean;
  myEmail: string;
  onAnswer: (draft: AnswerDraft) => Promise<void>;
  onUpload: SendFile;
  onSubmit: SendSubmit;
  onZoom: (z: Zoomed) => void;
}

/**
 * 「보내 주실 것」 — 왼쪽에 줄 목록, 오른쪽에 열린 줄 하나. 휴대폰에서는 열린 줄이 그 줄 바로 아래에 펼쳐진다.
 * 문서에서는 언제나 「줄 → 그 줄의 내용」 순서이고(읽는 순서 · 탭 순서가 같다), 넓은 화면에서만 CSS 가 내용을 오른쪽 칸에 놓는다.
 * 닫힌 줄의 내용도 그대로 두고 감추기만 한다: 다른 줄을 보고 와도 적던 것과 올리던 파일이 남는다.
 * 휴대폰에서는 열린 줄을 다시 누르면 접힌다. 넓은 화면은 오른쪽 칸이 비지 않게 늘 하나가 열려 있다.
 * 제목 줄의 단추 둘로 「보내 주실 것 N」과 「보내신 것 M」을 나눠 본다. 처음은 늘 「보내 주실 것」이고, 숫자는 목록의 줄 수와 같다.
 * 다 보낸 줄은 바로 「보내신 것」으로 옮기고 다음에 보낼 줄이 열린다. 그 밖에는 줄의 순서가 바뀌지 않는다.
 * 다른 쪽의 줄도 감추기만 한다(같은 목록에 보내신 것이 뒤로 놓인다). 옮겨도 다시 그리지 않아 올리던 파일이 이어진다.
 */
export function Todo({ rows, items, guide, media, got, note, today, canSend, myEmail, onAnswer, onUpload, onSubmit, onZoom }: TodoProps) {
  const ready = rows.map((r) => isReady(r, items, guide, got));
  const states = rows.map((r, i) => rowState(r, ready[i], got));
  const [tab, setTab] = useState<"todo" | "sent">("todo");
  // 「보내 주실 것」에서 열린 줄. 여는 것은 늘 아직 다 보내지 않은 줄이다.
  const [cur, setCur] = useState(() => nextRow(states));
  // 휴대폰에서 열린 줄을 다시 눌러 접었는가. cur 는 그대로 두어, 넓은 화면이 되면 그 줄이 열려 있다.
  const [folded, setFolded] = useState(false);
  // 「보내신 것」에서 열린 줄. 그쪽을 열 때마다 첫 줄이고, 휴대폰에서는 접혀 있다.
  const [past, setPast] = useState({ row: -1, folded: true });
  const narrow = useNarrow();
  // 열어 둔 줄은 「잘 받았습니다」로 넘어갈 때까지 옮기지 않는다: 파일 여럿 가운데 일부가 안 올라갔으면 그 까닭을 여기서 읽는다.
  const { todo, sent: gone } = splitRows(states, tab === "todo" ? cur : -1);
  const list = tab === "todo" ? todo : gone;
  const at = tab === "todo" ? { row: cur, folded } : past;
  const shown = narrow && at.folded ? -1 : at.row;
  // 방금 받은 것의 이름. 새로 열린 줄 맨 위에 「… 잘 받았습니다.」로 보인다.
  const [thanks, setThanks] = useState("");
  const [sent, setSent] = useState<{ row: number }>();
  const said = useRef<HTMLParagraphElement>(null);

  // 받아진 것이 got 에 들어온 뒤에 다음 줄을 정한다. 한 줄에 보낼 것이 더 있으면 그 줄에 머문다.
  useEffect(() => {
    if (!sent) return;
    setCur(states[sent.row] === "open" ? sent.row : nextRow(states, sent.row));
    setFolded(false);
    setTab("todo");
    setThanks(rows[sent.row].title);
    // 보낸 순간의 상태로 한 번만 정한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sent]);
  useEffect(() => {
    // 누른 단추가 사라졌으므로 초점을 「잘 받았습니다」로 옮겨 읽히게 한다. 휴대폰에서는 새로 열린 줄이 보이게 된다.
    if (thanks) said.current?.focus();
  }, [thanks, sent]);

  const press = (i: number) => {
    setThanks("");
    const fold = narrow && i === shown;
    if (tab === "sent") return setPast({ row: i, folded: fold });
    setFolded(fold);
    setCur(fold && states[i] === "sent" ? nextRow(states, i) : i);
  };

  const turn = (to: typeof tab) => {
    if (to === tab) return;
    setThanks("");
    setTab(to);
    if (to === "sent") setPast({ row: states.indexOf("sent"), folded: true });
    else if (states[cur] === "sent") setCur(nextRow(states, cur));
  };

  const thanked = thanks && (
    <p className="note" tabIndex={-1} ref={said}>
      {thanks} 잘 받았습니다.
    </p>
  );

  const part = (p: Part, row: Row, i: number, desc: string) => {
    const onDone = () => setSent({ row: i });
    if (p.kind === "ask") {
      const { review } = p.ask;
      const about = review ? desc : desc || p.ask.why || p.ask.title;
      const form = <AskForm q={p.ask} media={media} onZoom={onZoom} current={got.answers[p.ask.id]} canSend={canSend} myEmail={myEmail} onSend={onAnswer} onDone={onDone} />;
      return (
        <>
          {about && (
            <div className="desc">
              <Prose text={about} />
            </div>
          )}
          {review ? (
            <ReviewPane review={review} media={media} open={i === shown} onZoom={onZoom}>
              {form}
            </ReviewPane>
          ) : (
            form
          )}
        </>
      );
    }
    const { step } = p;
    const quiet = step.submit?.find((f) => f.kind === "done" && f.key === row.link?.done);
    return (
      <>
        <div className="desc">
          <Prose text={[desc || step.body, step.list && [step.list.title, ...step.list.items.map((t) => `- ${t}`)].join("\n")].filter(Boolean).join("\n")} />
        </div>
        {step.submit?.map((f) => {
          if (f === quiet) return null;
          if (f.kind === "file") return <FileSend key={f.key} field={f} files={got.uploads[f.key] ?? []} canSend={canSend} myEmail={myEmail} onSend={onUpload} onDone={onDone} />;
          return <TextSend key={f.key} field={f} got={got.submissions[f.key] ?? []} canSend={canSend} myEmail={myEmail} onSend={onSubmit} onDone={onDone} />;
        })}
        {row.link && (
          <OutLink
            link={row.link}
            field={quiet?.kind === "done" ? quiet : undefined}
            state={partState(p, got)}
            canSend={canSend}
            media={media}
            onSend={onSubmit}
            onDone={onDone}
            onZoom={onZoom}
          />
        )}
      </>
    );
  };

  const inside = (row: Row, i: number) => {
    if (states[i] === "locked") {
      return (
        <div className="desc">
          <Prose text={row.body ?? ""} />
        </div>
      );
    }
    const many = row.parts.length > 1;
    // 묶은 줄은 차례대로: 앞의 것을 보내야 다음 것이 나온다. 보낸 것은 다시 보낼 수 있게 남는다.
    const upTo = many ? row.parts.findIndex((p) => partState(p, got) !== "sent") : 0;
    const shown = upTo < 0 ? row.parts : row.parts.slice(0, upTo + 1);
    // 앞 단계를 기다리는 동안의 설명은, 받은 뒤에는 맞지 않는다. 그때는 단계마다의 설명을 쓴다.
    const desc = row.after || many ? "" : (row.body ?? "");
    return shown.map((p) => (
      <div className="part" key={p.key}>
        {many && <h3>{p.kind === "ask" ? p.ask.title : p.step.title}</h3>}
        {part(p, row, i, desc)}
      </div>
    ));
  };

  const right = (i: number) => {
    const { due, after } = rows[i];
    if (states[i] === "sent") return null;
    if (states[i] === "waiting") return <span className="due">기다리는 중</span>;
    if (states[i] === "locked") return <span className="due">{after?.label}</span>;
    const d = dueLabel(due, today);
    return d.text && <span className={d.hot ? "today" : "due"}>{d.text}</span>;
  };

  return (
    <section className="todo" aria-label="보내 주실 것" style={{ "--n": Math.max(1, list.length) } as CSSProperties}>
      {gone.length > 0 ? (
        <h2 className="todo-h tabs">
          <button type="button" aria-pressed={tab === "todo"} onClick={() => turn("todo")}>
            보내 주실 것{todo.length > 0 && ` ${todo.length}`}
          </button>
          <button type="button" aria-pressed={tab === "sent"} onClick={() => turn("sent")}>
            보내신 것 {gone.length}
          </button>
        </h2>
      ) : (
        <h2 className="todo-h">보내 주실 것</h2>
      )}
      <div className="card">
        {rows.length > 0 && (
          <ul hidden={list.length === 0}>
            {[...todo, ...gone].map((i) => [rows[i], i] as const).map(([r, i]) => (
              <li key={r.id} data-row={r.id} hidden={!list.includes(i)}>
                <button
                  type="button"
                  className={gone.includes(i) ? "row sent" : "row"}
                  aria-expanded={i === shown}
                  aria-controls={`pane-${r.id}`}
                  onClick={() => press(i)}
                >
                  <span>{r.title}</span>
                  {right(i)}
                </button>
                <div className="pane" id={`pane-${r.id}`} hidden={i !== shown}>
                  {tab === "todo" && i === cur && thanked}
                  <h2>{r.title}</h2>
                  {!canSend && states[i] !== "locked" && states[i] !== "info" && (
                    <p className="note">고객 화면에서는 여기서 제출합니다. 관리자는 보낼 수 없습니다.</p>
                  )}
                  {inside(r, i)}
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.length === 0 && (
          <div className="pane rest">
            {thanked}
            <p className="desc">지금 보내 주실 것이 없습니다. 감사합니다.</p>
          </div>
        )}
        {note && tab === "todo" && <p className="contact">{note}</p>}
      </div>
    </section>
  );
}
