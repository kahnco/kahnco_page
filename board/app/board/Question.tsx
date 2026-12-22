import { useEffect, useRef, useState, type FormEvent } from "react";
import { ANSWER_LIMITS } from "../../model";
import { draftProblem, MEMO_ONLY, type AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { Shot } from "./Shot";

interface QuestionProps {
  q: ItemView;
  media: Record<string, MediaView>;
  /** 이 질문의 지금 답(가장 나중 답). 아직 없으면 undefined. */
  current?: AnswerView;
  /** 지금 손대고 있는 질문인가. 그 질문의 「보내기」만 채운 버튼으로 그린다. */
  active: boolean;
  onActive: () => void;
  /** 답을 보낼 수 있는 사람인가. 관리자는 아니다(규칙도 거절한다). */
  canAnswer: boolean;
  /** 로그인한 사람의 이메일(소문자). 지금 답이 내 것인지 가린다. */
  myEmail: string;
  /** 답을 보낸다. 실패하면 예외. */
  onSend: (draft: AnswerDraft) => Promise<void>;
}

const PROBLEMS = {
  empty: "선택지를 하나 고르거나 메모를 적어 주세요.",
  long: `메모는 ${ANSWER_LIMITS.memo}자까지 적을 수 있습니다.`,
  failed: "보내지 못했습니다. 잠시 후 다시 보내 주세요. 적으신 내용은 그대로 있습니다.",
} as const;

/**
 * 질문 하나. 처음에는 질문과 선택지만 보인다. 선택지를 고르거나 「메모로 답하기」를 누르면 그 아래에 메모 칸과 「보내기」가 열린다
 * (고르거나 적거나 둘 가운데 하나면 된다). 한 번 열린 칸은 다른 질문을 손대도 접지 않는다: 접으면 누르던 자리가 밀린다.
 * 추천하는 선택지는 표시만 하고 미리 골라 두지 않는다.
 * 보낸 뒤에는 그 자리에서 무엇을 보냈는지 보여 주고, 「다시 고르기」는 새 답을 하나 더 만든다(답은 고칠 수 없다).
 */
export function Question({ q, media, current, active, onActive, canAnswer, myEmail, onSend }: QuestionProps) {
  const [choice, setChoice] = useState("");
  const [memo, setMemo] = useState("");
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(false);
  const [opened, setOpened] = useState(false);
  const memoBox = useRef<HTMLTextAreaElement>(null);
  const toMemo = useRef(false);
  // 버튼을 잇달아 눌러도 답이 두 번 가지 않게 한다. 상태(sending)는 다음 그리기에야 바뀌므로 따로 든다.
  const busy = useRef(false);
  const sent = useRef<HTMLDivElement>(null);
  const justSent = useRef(false);

  useEffect(() => {
    // 방금 보냈으면 「보냈습니다」로 초점을 옮겨 읽히게 한다. 화면은 밀지 않는다.
    if (justSent.current && current && !again) {
      justSent.current = false;
      sent.current?.focus({ preventScroll: true });
    }
  }, [current, again]);

  useEffect(() => {
    // 「메모로 답하기」를 눌러 열었으면 바로 적을 수 있게 한다.
    if (opened && toMemo.current) {
      toMemo.current = false;
      memoBox.current?.focus();
    }
  }, [opened]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    onActive();
    const found = draftProblem(choice, memo);
    if (found) {
      setProblem(found);
      return;
    }
    busy.current = true;
    setSending(true);
    setProblem(null);
    try {
      await onSend({ itemId: q.id, choice, memo });
      justSent.current = true;
      setAgain(false);
      setOpened(false);
      setChoice("");
      setMemo("");
    } catch {
      // 고른 것과 메모는 그대로 둔다.
      setProblem("failed");
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const showForm = canAnswer && (!current || again);
  const mine = current?.byEmail === myEmail;
  const writing = opened || q.options.length === 0;

  return (
    <div className="q" data-item={q.id}>
      <h4>{q.title}</h4>
        {showForm ? (
          <form className="askf" noValidate onSubmit={submit}>
            <fieldset>
              <legend className="sr">{q.title}</legend>
              {q.why && <p className="why">{q.why}</p>}
              {q.options.length > 0 && (
                <div className="opts">
                  {q.options.map((o) => (
                    <label className="opt" key={o.label}>
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        value={o.label}
                        checked={choice === o.label}
                        onChange={() => {
                          setChoice(o.label);
                          setOpened(true);
                          onActive();
                          setProblem(null);
                        }}
                      />
                      <span className="ot">
                        <b>{o.label}</b>
                        {o.recommended && <i className="rec">추천</i>}
                        {o.desc && <span className="od">{o.desc}</span>}
                      </span>
                      {o.mediaId && media[o.mediaId] && <Shot media={media[o.mediaId]} label={o.label} bare />}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            {q.due && <p className="due tnum">{q.due}까지 답을 주시면 일정은 그대로입니다.</p>}
            {writing ? (
              <>
                <label className="memo">
                  <span>
                    메모 <em>(안 쓰셔도 됩니다)</em>
                  </span>
                  <textarea
                    ref={memoBox}
                    onFocus={onActive}
                    rows={2}
                    maxLength={ANSWER_LIMITS.memo}
                    placeholder={q.memoHint}
                    value={memo}
                    onChange={(e) => {
                      setMemo(e.target.value);
                      setProblem(null);
                    }}
                  />
                </label>
                <div className="act">
                  <button className={active ? "btn" : "btn2"} type="submit" disabled={sending}>
                    보내기
                  </button>
                  <span className="err" role="alert">
                    {problem && PROBLEMS[problem]}
                  </span>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="tbtn bymemo"
                onClick={() => {
                  toMemo.current = true;
                  setOpened(true);
                }}
              >
                메모로 답하기
              </button>
            )}
          </form>
        ) : (
          <>
            {!current && q.why && <p className="why">{q.why}</p>}
            {!current && q.options.length > 0 && (
              <ul className="opts ro">
                {q.options.map((o) => (
                  <li className="opt" key={o.label}>
                    <span className="ot">
                      <b>{o.label}</b>
                      {o.recommended && <i className="rec">추천</i>}
                      {o.desc && <span className="od">{o.desc}</span>}
                    </span>
                    {o.mediaId && media[o.mediaId] && <Shot media={media[o.mediaId]} label={o.label} bare />}
                  </li>
                ))}
              </ul>
            )}
            {current && (
              <div className="sent" tabIndex={-1} ref={sent}>
                <p className="sent-h">{mine ? "보냈습니다" : `${current.byName} 님이 보냈습니다`}</p>
                <p className="sent-b">
                  <b>{current.choice || MEMO_ONLY}</b>
                  {current.memo && <span>메모: {current.memo}</span>}
                </p>
                {canAnswer && (
                  <>
                    <p className="sent-n">이 답대로 작업하고, 아래 「정한 것 기록」에 남겼습니다.</p>
                    <p className="sent-a">
                      <button type="button" className="redo tbtn" onClick={() => setAgain(true)}>
                        다시 고르기
                      </button>
                    </p>
                  </>
                )}
              </div>
            )}
            {!canAnswer && <p className="ro-note">관리자는 답을 보낼 수 없습니다</p>}
          </>
        )}
    </div>
  );
}
