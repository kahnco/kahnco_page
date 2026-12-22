import { isAnswered, projectName, when, type Answer, type Clip, type Item } from "../items.ts";
import { AnswerBox } from "./AnswerBox.tsx";
import { Detail } from "./Detail.tsx";

interface QuestionProps {
  item: Item; no: number; answer?: Answer;
  /** 「전체」 보기인가. 그러면 어느 프로젝트의 것인지 적는다. */
  all: boolean;
  open: boolean; onOpen: (open: boolean) => void;
  onSend: (id: string, choice: string, note: string) => Promise<void>;
  onZoom: (clips: Clip[], at: number, name: string) => void;
}

/** 정해 주실 것 하나. 펼치면 설명 · 그림 · 선택지 · 보내기. 접힌 동안 안의 그림은 받지 않는다. */
export function Question({ item, no, answer, all, open, onOpen, onSend, onZoom }: QuestionProps) {
  const ok = isAnswered(answer);
  return (
    <details className={ok ? "fold q ok" : "fold q"} data-item={item.id} open={open} onToggle={(e) => e.currentTarget.open !== open && onOpen(e.currentTarget.open)}>
      <summary>
        {ok ? <span className="qn" role="img" aria-label="답함">✓</span> : <span className="qn tnum">Q{no}</span>}
        <div className="qh">
          <h4>{item.name}</h4>
          <small className="tnum">{[all && projectName(item.project), when(item.ts)].filter(Boolean).join(" · ")}</small>
        </div>
      </summary>
      {open && (
        <div className="in">
          <Detail item={item} onZoom={onZoom} limit={150} />
          <AnswerBox item={item} answer={answer} onSend={onSend} />
        </div>
      )}
    </details>
  );
}
