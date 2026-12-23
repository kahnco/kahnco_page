import { useEffect, useRef, useState, type FormEvent } from "react";
import { ANSWER_LIMITS } from "../../model";
import { draftProblem, MEMO_ONLY, OTHER, ownOptions, type AnswerView } from "../answers";
import type { AnswerDraft, ItemView, MediaView } from "../data";
import { OptionPics } from "./OptionPics";
import type { Zoomed } from "./Shot";

interface QuestionProps {
  q: ItemView;
  /** 질문의 차례(1부터). 제목 앞에 「Q1」로 보인다. */
  no: number;
  media: Record<string, MediaView>;
  /** 선택지 그림을 크게 본다. */
  onZoom: (z: Zoomed) => void;
  /** 이 질문의 지금 답(가장 나중 답). 아직 없으면 undefined. */
  current?: AnswerView;
  /** 지금 손대고 있는 질문인가. 그 질문의 「보내기」만 채운 버튼으로 그린다. */
  active: boolean;
  onActive: () => void;
  /** 펼쳐져 있는가. 접히면 제목만 보인다(고른 것과 적은 글은 남는다). */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** 답을 보낼 수 있는 사람인가. 관리자는 아니다(규칙도 거절한다). */
  canAnswer: boolean;
  /** 로그인한 사람의 이메일(소문자). 지금 답이 내 것인지 가린다. */
  myEmail: string;
  /** 답을 보낸다. 실패하면 예외. */
  onSend: (draft: AnswerDraft) => Promise<void>;
}

const PROBLEMS = {
  empty: "내용을 적어 주세요.",
  long: `${ANSWER_LIMITS.memo}자까지 적을 수 있습니다.`,
  failed: "보내지 못했습니다. 잠시 후 다시 보내 주세요. 적으신 내용은 그대로 있습니다.",
} as const;

/**
 * 질문 하나. 제목을 누르면 선택지(한 줄에 하나)가 펼쳐진다. 고르면 그 아래에 글 칸이 열리고 「보내기」를 누를 수 있게 된다(고르기 전에는 흐린 버튼).
 * 맨 끝의 「다른 의견」은 화면이 붙인다. 이것을 고르면 글을 꼭 적어야 하고, 나머지는 메모를 안 써도 된다.
 * 선택지가 없는 질문은 처음부터 글 칸이 열려 있다.
 * 한 번 열린 칸은 다른 질문을 손대도 접지 않는다: 접으면 누르던 자리가 밀린다.
 * 선택지의 설명(desc)과 질문의 이유(why)는 자료에만 두고 화면에는 보이지 않는다(12-22 「글씨가 너무 많다」).
 * 다만 그림이 있는 선택지는 줄 아래에 설명과 그림 줄을 크게 보인다(12-24 「돋보기 써도 보일까 말까」). 그림은 라디오의 label 밖이라 눌러도 선택은 그대로다.
 * 추천하는 선택지는 표시만 하고 미리 골라 두지 않는다.
 * 보낸 뒤에는 그 자리에서 무엇을 보냈는지 보여 주고, 「다시 고르기」는 새 답을 하나 더 만든다(답은 고칠 수 없다).
 */
export function Question({ q, no, media, onZoom, current, active, onActive, open, onOpen, canAnswer, myEmail, onSend }: QuestionProps) {
  const [choice, setChoice] = useState("");
  const [memo, setMemo] = useState("");
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(false);
  const memoBox = useRef<HTMLTextAreaElement>(null);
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    onActive();
    const found = draftProblem(choice, memo);
    if (found) {
      setProblem(found);
      memoBox.current?.focus();
      return;
    }
    busy.current = true;
    setSending(true);
    setProblem(null);
    try {
      await onSend({ itemId: q.id, choice, memo });
      justSent.current = true;
      setAgain(false);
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
  const own = ownOptions(q.options);
  const options = own.length > 0 ? [...own, { label: OTHER, desc: "", recommended: false, mediaIds: [] as string[] }] : [];
  const picsOf = (o: (typeof options)[number]) => o.mediaIds.flatMap((id) => (media[id]?.type === "image" ? [media[id]] : []));
  const descId = (j: number) => `q-${q.id}-d${j}`;
  const writing = choice !== "" || options.length === 0;
  const mustWrite = choice === OTHER || options.length === 0;

  return (
    <details className={current ? "fold q ok" : "fold q"} data-item={q.id} open={open} onToggle={(e) => e.currentTarget.open !== open && onOpen(e.currentTarget.open)}>
      <summary>
        {current ? (
          <span className="qn" role="img" aria-label="답함">
            ✓
          </span>
        ) : (
          <span className="qn tnum">Q{no}</span>
        )}
        <h4>{q.title}</h4>
      </summary>
      <div className="in">
        {showForm ? (
          <form className="askf" noValidate onSubmit={submit}>
            <fieldset>
              <legend className="sr">{q.title}</legend>
              {options.length > 0 && (
                <div className="opts">
                  {options.map((o, j) => {
                    const pics = picsOf(o);
                    const radio = (
                      <label className="opt" key={o.label}>
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={o.label}
                          checked={choice === o.label}
                          aria-describedby={pics.length > 0 && o.desc ? descId(j) : undefined}
                          onChange={() => {
                            setChoice(o.label);
                            onActive();
                            setProblem(null);
                          }}
                        />
                        <span className="ot">
                          <b>{o.label}</b>
                          {o.recommended && <i className="rec">추천</i>}
                        </span>
                      </label>
                    );
                    if (pics.length === 0) return radio;
                    return (
                      <div className={choice === o.label ? "optw on" : "optw"} key={o.label} data-option={o.label}>
                        {radio}
                        <OptionPics label={o.label} desc={o.desc} descId={descId(j)} pics={pics} onZoom={onZoom} />
                      </div>
                    );
                  })}
                </div>
              )}
            </fieldset>
            {writing && (
              <label className="memo">
                <span>
                  {mustWrite ? (
                    "직접 적어 주세요"
                  ) : (
                    <>
                      메모 <em>(안 쓰셔도 됩니다)</em>
                    </>
                  )}
                </span>
                <textarea
                  ref={memoBox}
                  onFocus={onActive}
                  rows={2}
                  maxLength={ANSWER_LIMITS.memo}
                  placeholder={q.memoHint}
                  required={mustWrite}
                  aria-invalid={problem === "empty" || undefined}
                  value={memo}
                  onChange={(e) => {
                    setMemo(e.target.value);
                    setProblem(null);
                  }}
                />
              </label>
            )}
            {q.due && <p className="due tnum">{q.due}까지 답을 주시면 일정은 그대로입니다.</p>}
            <div className="act">
              <span className="err" role="alert">
                {problem && PROBLEMS[problem]}
              </span>
              <button className={!writing ? "btn2 off" : active ? "btn" : "btn2"} type="submit" disabled={!writing || sending}>
                보내기
              </button>
            </div>
          </form>
        ) : (
          <>
            {!current && options.length > 0 && (
              <ul className="opts ro">
                {options.map((o, j) => {
                  const pics = picsOf(o);
                  const name = (
                    <span className="ot">
                      <b>{o.label}</b>
                      {o.recommended && <i className="rec">추천</i>}
                    </span>
                  );
                  if (pics.length === 0) {
                    return (
                      <li className="opt" key={o.label}>
                        {name}
                      </li>
                    );
                  }
                  return (
                    <li className="optw" key={o.label} data-option={o.label}>
                      <span className="opt">{name}</span>
                      <OptionPics label={o.label} desc={o.desc} descId={descId(j)} pics={pics} onZoom={onZoom} />
                    </li>
                  );
                })}
              </ul>
            )}
            {current && (
              <div className="sent" tabIndex={-1} ref={sent}>
                <p className="sent-h">{mine ? "보냈습니다" : `${current.byName} 님이 보냈습니다`}</p>
                <p className="sent-b">
                  <b>{current.choice || MEMO_ONLY}</b>
                  {current.memo && <span>{current.choice === OTHER ? current.memo : `메모: ${current.memo}`}</span>}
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
    </details>
  );
}
