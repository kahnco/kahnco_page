import { useId, useState, type ReactNode } from "react";
import { briefOf, isAnswered, isQuestion, isStale, projectName, when, groupName, type Answer, type Clip, type Entry, type Item } from "../items.ts";
import { AnswerBox } from "./AnswerBox.tsx";
import { Detail, EntryDetail } from "./Detail.tsx";

type Zoom = (clips: Clip[], at: number, name: string) => void;

/** 한 줄: 제목 · 짧은 결과 · 작은 글자. 누르면 바로 아래에 펼쳐진다. 접힌 동안 안의 그림은 받지 않는다. */
function Line({ title, brief, meta, mark, children }: { title: string; brief: string; meta: string; mark?: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="it">
      <button type="button" className="ln" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <span className="t">{title}</span>
        {brief && !open && <span className="s">{brief}</span>}
        <small className="tnum">{mark && <><span className="mark">{mark}</span> · </>}{meta}</small>
      </button>
      {open && <div id={id}>{children}</div>}
    </div>
  );
}

interface ItemRowProps { item: Item; answer?: Answer; now: number; all: boolean; onSend: (id: string, choice: string, note: string) => Promise<void>; onZoom: Zoom }

export function ItemRow({ item, answer, now, all, onSend, onZoom }: ItemRowProps) {
  const done = item.status === "done";
  const answered = isQuestion(item) && isAnswered(answer);
  const state = done ? "" : answered ? (answer!.seenByCto ? "답하신 대로 처리 중" : "답 보냄, CTO 확인 전") : "";
  const meta = [all && projectName(item.project), when(done ? item.doneAt : item.ts), state].filter(Boolean).join(" · ");
  return (
    <Line title={item.name} brief={briefOf(item, answer)} meta={meta} mark={isStale(item, now) ? "3일 넘게 그대로" : undefined}>
      <Detail item={item} onZoom={onZoom}>
        {answered && <AnswerBox item={item} answer={answer} locked={done} onSend={onSend} />}
      </Detail>
    </Line>
  );
}

export function EntryRow({ entry, tab, fresh, onZoom }: { entry: Entry; tab: string; fresh: boolean; onZoom: Zoom }) {
  const meta = ["보고", ...(tab === "all" ? entry.groups.map(groupName) : []), when(entry.ts)].filter(Boolean).join(" · ");
  return (
    <Line title={entry.title} brief={entry.summary} meta={meta} mark={fresh ? "새 보고" : undefined}>
      <EntryDetail entry={entry} tab={tab} onZoom={onZoom} />
    </Line>
  );
}
