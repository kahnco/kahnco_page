import { useEffect, useRef, useState } from "react";
import { sendAnswer, TooLong } from "../data.ts";
import { isAnswered, isQuestion, lineOf, projectName, when, type Answer, type Clip, type Entry, type Item } from "../items.ts";
import { Detail, Extras, hasDetail } from "./Detail.tsx";
import { readDraft, saveDraft } from "./drafts.ts";
import { FileLink } from "./FileLink.tsx";
import { Media } from "./Media.tsx";
import { Options } from "./Options.tsx";
import { Say } from "./Say.tsx";

export type Zoom = (clips: Clip[], at: number, name: string) => void;
const PROBLEMS = {
  slow: "연결이 느립니다. 이 창을 열어 두시면 이어서 보냅니다.",
  long: "글이 너무 길어 보내지 못했습니다. 줄여서 다시 보내 주세요.",
  failed: "보내지 못했습니다. 잠시 뒤 다시 보내 주세요.",
} as const;
interface Try { choice?: string; text: string; at: string }

interface PaneProps {
  item: Item; answer?: Answer;
  /** 아직 안 본 볼 것인가. */
  look: boolean;
  onSeen: () => void;
  /** 보낸 뒤 잠시 지나면 다음 것으로. */
  onNext: () => void;
  onZoom: Zoom;
}

/** 지금 열린 항목 하나. 고를 것이면 선택지, 볼 것이면 그림 · 영상이 크게 나온다. */
export function Pane({ item, answer, look, onSeen, onNext, onZoom }: PaneProps) {
  const [text, setText] = useState(() => readDraft(item.id));
  const [sending, setSending] = useState<Try | null>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS>();
  const [again, setAgain] = useState(false);
  const [sent, setSent] = useState(0);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const busy = useRef(false), last = useRef<Try | null>(null);
  const latest = useRef({ text, onNext, onSeen });
  latest.current = { text, onNext, onSeen };

  const question = isQuestion(item), done = item.status === "done";
  const answered = question && isAnswered(answer) && !again;
  const told = !sending && !problem && (question ? answered && !done : sent > 0);

  const write = (t: string) => { setText(t); saveDraft(item.id, t); setProblem(undefined); };
  const send = async (choice: string | undefined, note: string) => {
    if (busy.current) return;
    busy.current = true;
    // 조금 전에 보내지 못한 것과 같으면 같은 시각으로 다시 보낸다(사실은 닿았더라도 겹치지 않게).
    const same = last.current && last.current.choice === choice && last.current.text === note;
    const now = (last.current = same ? last.current! : { choice, text: note, at: new Date().toISOString() });
    setSending(now);
    if (question) onSeen(); // 답하신 것이 뒤이어 「볼 것」으로 다시 나오지 않게
    setSent(0);
    setProblem(undefined);
    const slow = setTimeout(() => setProblem("slow"), 10_000);
    try {
      await sendAnswer(item.id, choice, note, now.at);
      last.current = null;
      saveDraft(item.id, "");
      setText("");
      setAgain(false);
      setProblem(undefined);
      setSent(Date.now());
      latest.current.onSeen();
      input.current?.blur();
    } catch (e) {
      setProblem(e instanceof TooLong ? "long" : "failed");
    } finally {
      clearTimeout(slow);
      busy.current = false;
      setSending(null);
    }
  };
  const pick = (key: string) => {
    if (answered && answer!.choice === key && !text.trim()) return; // 이미 보낸 것을 또 눌렀다
    void send(key, text.trim());
  };

  // 보낸 뒤 잠시 두었다가 다음 것으로. 적거나 보고 계신 동안에는 움직이지 않는다.
  useEffect(() => {
    if (!sent) return;
    let timer: ReturnType<typeof setTimeout>;
    const held = () => latest.current.text.trim() || document.activeElement === input.current || document.querySelector("dialog[open]")
      || [...(box.current?.querySelectorAll("video") ?? [])].some((v) => !v.paused);
    const wait = () => { timer = setTimeout(() => (held() ? wait() : latest.current.onNext()), question ? 3_500 : 2_500); };
    wait();
    return () => clearTimeout(timer);
  }, [sent, question]);

  // 누를 것이 하나도 없는 볼 것(글 한 줄뿐)은 화면에 5초 떠 있으면 본 것으로 친다. 안 그러면 볼 것에서 빠질 길이 없다.
  const plain = look && !item.media.length && !item.file?.url && !hasDetail(item, answer) && !item.options.length;
  useEffect(() => {
    if (!plain) return;
    let shown = 0;
    const timer = setInterval(() => { if (document.visibilityState === "visible" && ++shown === 5) latest.current.onSeen(); }, 1_000);
    return () => clearInterval(timer);
  }, [plain]);

  const line = lineOf(item);
  const canSay = (question && !done) || item.lookAt > 0 || text !== "";
  return (
    <div ref={box}>
      <h2 id="now-h" tabIndex={-1}>{projectName(item.project)}<span>{item.name}</span></h2>
      {line && <p className="line">{line}</p>}
      {item.media.length > 0 && <Media clips={item.media} name={item.name} onSeen={onSeen} onZoom={onZoom} />}
      {item.options.length > 0 && (
        <Options item={item} picked={sending ? (sending.choice ?? answer?.choice ?? "") : answered ? answer!.choice : ""} settled={Boolean(sending) || answered} locked={done} onPick={pick} onZoom={onZoom} />
      )}
      {item.file && (
        <div className="file">
          <b>{item.file.url ? <FileLink url={item.file.url} label={item.file.name} onOpen={onSeen} /> : item.file.name}</b>
          <p>{[item.file.how, !item.file.url && "채팅으로 보냈습니다"].filter(Boolean).join(" · ")}</p>
        </div>
      )}
      <Detail item={item} answer={answer} onSeen={onSeen} />
      <p className="told" role="status">
        {sending && !problem && "보내는 중입니다"}
        {told && "보냈습니다"}
        {told && question && <button type="button" onClick={() => { setAgain(true); setSent(0); (box.current?.querySelector<HTMLElement>(".pick") ?? input.current)?.focus(); }}>바꾸기</button>}
      </p>
      {problem && <p className="err" role="alert">{PROBLEMS[problem]}{problem === "failed" && text && " 적으신 글은 그대로 있습니다."}</p>}
      {canSay && (
        <Say input={input} value={text} sending={Boolean(sending)} onChange={write} onSend={(t) => void send(question && again ? "" : undefined, t)}
          placeholder={item.notePlaceholder || (question ? (item.options.length ? "다른 의견" : "답을 적어 주세요") : "보고 한마디")} />
      )}
    </div>
  );
}

/** 옛 보고 하나. */
export function EntryPane({ entry, onZoom }: { entry: Entry; onZoom: Zoom }) {
  return (
    <div>
      <h2 id="now-h" tabIndex={-1}>{entry.title}<span>{when(entry.ts)}</span></h2>
      {entry.media.length > 0 && <Media clips={entry.media} name={entry.title} onSeen={() => {}} onZoom={onZoom} />}
      <div className="dtl open">
        {entry.summary && <p>{entry.summary}</p>}
        {entry.sections.map((s, i) => <div key={i}>{s.heading && <h3>{s.heading}</h3>}<ul className="plain">{s.lines.map((t, j) => <li key={j}>{t}</li>)}</ul></div>)}
        <Extras from={entry} />
      </div>
    </div>
  );
}
