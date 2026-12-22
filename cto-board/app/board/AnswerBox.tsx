import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAnswered, when, type Answer, type Item } from "../items.ts";
import { clearDraft, OTHER, readDraft, saveDraft } from "./drafts.ts";

/** 규칙(cto_answers)이 받는 메모 길이. */
const NOTE_MAX = 4000;
const PROBLEMS = {
  empty: "내용을 적어 주세요.",
  slow: "연결이 느립니다. 이 창을 열어 두시면 이어서 보냅니다.",
  failed: "보내지 못했습니다. 잠시 뒤 다시 보내 주세요. 적으신 내용은 그대로 있습니다.",
} as const;

interface AnswerBoxProps {
  item: Item; answer?: Answer;
  /** 끝난 항목이라 답을 바꿀 수 없다. */
  locked?: boolean;
  onSend: (id: string, choice: string, note: string) => Promise<void>;
}

/**
 * 선택지 + 메모 + 보내기. 고객 현황판의 질문과 같은 모양이다: 고르면 메모 칸이 열리고 「보내기」를 누를 수 있다.
 * 맨 끝의 「다른 의견」은 화면이 붙인다. 고르면 글을 꼭 적어야 하고, choice 는 비운 채 글만 간다.
 * 보내기 전에 고른 것과 적은 글은 이 브라우저에 남는다(폰에서 다른 앱에 다녀와도 그대로).
 */
export function AnswerBox({ item, answer, locked, onSend }: AnswerBoxProps) {
  const [draft, setDraft] = useState(() => readDraft(item.id));
  const [problem, setProblem] = useState<keyof typeof PROBLEMS>();
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(false);
  const busy = useRef(false), justSent = useRef(false);
  const memo = useRef<HTMLTextAreaElement>(null), done = useRef<HTMLDivElement>(null);

  const showForm = !locked && (sending || again || !isAnswered(answer));
  useEffect(() => {
    // 방금 보냈으면 「보냈습니다」로 초점을 옮겨 읽히게 한다. 화면은 밀지 않는다.
    if (showForm || !justSent.current) return;
    justSent.current = false;
    done.current?.focus({ preventScroll: true });
  }, [showForm]);

  const change = (next: Partial<typeof draft>) => {
    const d = { ...draft, ...next };
    setDraft(d);
    saveDraft(item.id, d);
    setProblem(undefined);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    const choice = draft.choice === OTHER ? "" : draft.choice, note = draft.note.trim();
    if (!choice && !note) {
      setProblem("empty");
      memo.current?.focus();
      return;
    }
    busy.current = true;
    setSending(true);
    setProblem(undefined);
    const slow = setTimeout(() => setProblem("slow"), 10_000);
    try {
      await onSend(item.id, choice, note);
      justSent.current = true;
      clearDraft(item.id);
      setDraft({ choice: "", note: "" });
      setAgain(false);
      setProblem(undefined);
    } catch {
      setProblem("failed");
    } finally {
      clearTimeout(slow);
      busy.current = false;
      setSending(false);
    }
  };

  if (!showForm) {
    const picked = item.options.find((o) => o.key === answer!.choice)?.label ?? answer!.choice;
    return (
      <div className="sent" tabIndex={-1} ref={done}>
        <p className="sent-h tnum">{locked ? "고르신 것" : "보냈습니다"}{answer!.savedAt && ` · ${when(Date.parse(answer!.savedAt))}`}</p>
        <p className="sent-b"><b>{picked || OTHER}</b>{answer!.note && <span>{picked ? `메모: ${answer!.note}` : answer!.note}</span>}</p>
        {!locked && (
          <>
            <p className="sent-n">{answer!.seenByCto ? "CTO 가 읽었고 처리 중입니다." : "CTO 가 다음 확인 때 읽습니다."}</p>
            <p className="sent-a"><button type="button" className="redo tbtn" onClick={() => setAgain(true)}>다시 고르기</button></p>
          </>
        )}
      </div>
    );
  }

  const options = item.options.length ? [...item.options, { key: OTHER, label: OTHER, desc: "", recommended: false }] : [];
  const must = draft.choice === OTHER || options.length === 0;
  const writing = draft.choice !== "" || options.length === 0;
  return (
    <form className="askf" noValidate onSubmit={submit}>
      {options.length > 0 && (
        <fieldset disabled={sending}>
          <legend className="sr">{item.name}</legend>
          <div className="opts">
            {options.map((o) => (
              <label className="opt" key={o.key}>
                <input type="radio" name={`q-${item.id}`} value={o.key} checked={draft.choice === o.key} onChange={() => change({ choice: o.key })} />
                <span className="ot">
                  <b>{o.label}</b>{o.recommended && <i className="rec">CTO 추천</i>}
                  {o.desc && <span className="desc">{o.desc}</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {writing && (
        <label className="memo">
          <span>{must ? "직접 적어 주세요" : <>메모 <em>(안 쓰셔도 됩니다)</em></>}</span>
          <textarea ref={memo} rows={2} maxLength={NOTE_MAX} placeholder={item.notePlaceholder} required={must} disabled={sending}
            aria-invalid={problem === "empty" || undefined} value={draft.note} onChange={(e) => change({ note: e.target.value })} />
        </label>
      )}
      <div className="act">
        <span className="err" role="alert">{problem && PROBLEMS[problem]}</span>
        {again && !sending && <button type="button" className="tbtn" onClick={() => setAgain(false)}>그대로 두기</button>}
        <button className={writing ? "btn" : "btn2 off"} type="submit" disabled={!writing || sending}>{sending ? "보내는 중" : "보내기"}</button>
      </div>
    </form>
  );
}
