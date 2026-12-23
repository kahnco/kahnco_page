import { useRef, useState, type FormEvent } from "react";
import { ANSWER_LIMITS } from "../../model";
import { answerLine, draftProblem, OTHER, ownOptions, type AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { toward } from "../format";
import { DesignPick, tabName } from "./DesignPick";
import { SentNote } from "./SentNote";
import type { Zoomed } from "./Shot";

export interface AskFormProps {
  q: ItemView;
  media: Record<string, MediaView>;
  onZoom: (z: Zoomed) => void;
  /** 이 질문의 지금 답(가장 나중 답). 아직 없으면 undefined. */
  current?: AnswerView;
  /** 답을 보낼 수 있는 사람인가. 관리자는 아니다(규칙도 거절한다). */
  canSend: boolean;
  myEmail: string;
  /** 답을 보낸다. 실패하면 예외. */
  onSend: (draft: AnswerDraft) => Promise<void>;
  /** 받아졌다. */
  onDone: () => void;
}

const PROBLEMS = {
  empty: "고르시거나 의견을 적어 주세요.",
  long: `${ANSWER_LIMITS.memo}자까지 적을 수 있습니다.`,
  failed: "보내지 못했습니다. 잠시 뒤에 다시 해 주세요. 적으신 내용은 그대로 있습니다.",
} as const;

/**
 * 질문 하나의 칸: 선택지와 의견 한 칸, 보내기. 미리 골라 두는 것은 없고, 고르거나 적기 전에는 보내기가 꺼져 있다.
 * 의견만 보내면 「다른 의견」 답이 된다(choice 는 OTHER, 글은 memo). 선택지가 없는 질문은 choice 가 빈 글자다.
 * 답은 고칠 수 없다. 다시 보내면 새 답이 하나 더 쌓이고 나중 것이 지금의 답이다.
 */
export function AskForm({ q, media, onZoom, current, canSend, myEmail, onSend, onDone }: AskFormProps) {
  const [choice, setChoice] = useState("");
  const [memo, setMemo] = useState("");
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [sending, setSending] = useState(false);
  // 버튼을 잇달아 눌러도 답이 두 번 가지 않게 한다. 상태(sending)는 다음 그리기에야 바뀌므로 따로 든다.
  const busy = useRef(false);
  const options = ownOptions(q.options);
  const designs = options.some((o) => o.mediaIds.some((id) => media[id]?.type === "image"));
  const ready = choice !== "" || memo.trim() !== "";

  const pick = (label: string) => {
    setChoice(label);
    setProblem(null);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || !canSend) return;
    const draft = { itemId: q.id, choice: choice || (options.length > 0 ? OTHER : ""), memo };
    const found = draftProblem(draft.choice, memo);
    if (found) return setProblem(found);
    busy.current = true;
    setSending(true);
    setProblem(null);
    try {
      await onSend(draft);
      setChoice("");
      setMemo("");
      onDone();
    } catch {
      // 고른 것과 의견은 그대로 둔다.
      setProblem("failed");
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      {current && (
        <SentNote at={current.at} byEmail={current.byEmail} byName={current.byName} myEmail={myEmail}>
          {answerLine(current)}
        </SentNote>
      )}
      {designs ? (
        <DesignPick options={options} media={media} choice={choice} disabled={!canSend} onPick={pick} onZoom={onZoom} />
      ) : (
        options.length > 0 && (
          <fieldset className="pick" aria-label={q.title} disabled={!canSend}>
            {options.map((o) => (
              <label key={o.label}>
                <input type="radio" name={`q-${q.id}`} checked={choice === o.label} onChange={() => pick(o.label)} />
                <span>
                  {o.label}
                  {o.desc && <small>{o.desc}</small>}
                </span>
              </label>
            ))}
          </fieldset>
        )
      )}
      <div className="line memo">
        <textarea
          className="field"
          rows={1}
          maxLength={ANSWER_LIMITS.memo}
          aria-label={options.length > 0 ? "의견" : q.title}
          placeholder={options.length > 0 ? "의견이 있으면 적어 주세요" : (q.memoHint ?? "여기에 적어 주세요")}
          disabled={!canSend}
          value={memo}
          onChange={(e) => {
            setMemo(e.target.value);
            setProblem(null);
          }}
        />
        <button type="submit" className="go" disabled={!canSend || !ready || sending}>
          {sending ? "보내는 중" : designs && choice ? `${toward(tabName(choice))} 정하기` : "보내기"}
        </button>
      </div>
      {problem && (
        <p className="err" role="alert">
          {PROBLEMS[problem]}
        </p>
      )}
    </form>
  );
}
