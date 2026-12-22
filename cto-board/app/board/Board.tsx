import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { More } from "../../../board/app/board/More.tsx";
import { Header } from "../../../board/app/components/Header.tsx";
import { sendAnswer, watchBoard, type Status } from "../data.ts";
import { bucketOf, byRank, groupName, groupOf, tabsOf, when, type Answer, type Clip, type Entry, type Item } from "../items.ts";
import { Question } from "./Question.tsx";
import { EntryRow, ItemRow } from "./Row.tsx";
import { Viewer, type Zoomed } from "./Viewer.tsx";

/** 처음에 보이는 줄 수. 나머지는 「N개 더 보기」. */
const DOING = 8, DONE = 5;
const SEEN = "cto-board-seen";
const lastSeen = () => { try { return Date.parse(localStorage.getItem(SEEN) ?? "") || 0; } catch { return 0; } };

/**
 * 보고판. 한 줄로 쌓는다: 사장님께서 정해 주실 것 → 진행 중 → 끝난 일.
 * 열 때마다 「전체」가 먼저다: 모든 프로젝트의 정해 주실 것이 한자리에 모인다.
 */
export function Board({ onSignOut }: { onSignOut: () => void }) {
  const [items, setItems] = useState<Item[]>();
  const [answers, setAnswers] = useState<Record<string, Answer>>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState<Status>();
  const [trouble, setTrouble] = useState<"slow" | "failed">();
  const [tab, setTab] = useState("all");
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  // 맨 위 카드에서 답을 보낸 질문. 「보냈습니다」가 눈앞에서 사라지지 않게 다시 열 때까지 제자리에 둔다.
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [seen] = useState(lastSeen);

  useEffect(() => watchBoard({ items: setItems, answers: setAnswers, entries: setEntries, status: setStatus, failed: () => setTrouble("failed") }), []);
  const ready = items !== undefined && answers !== undefined;
  useEffect(() => {
    if (ready) return setTrouble((t) => (t === "slow" ? undefined : t));
    const timer = setTimeout(() => setTrouble((t) => t ?? "slow"), 10_000);
    return () => clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    const last = Math.max(0, ...entries.map((e) => e.ts));
    try { if (last) localStorage.setItem(SEEN, new Date(last).toISOString()); } catch { /* 저장을 막은 브라우저 */ }
  }, [entries]);

  const keep = useCallback((id: string) => setSent((prev) => new Set(prev).add(id)), []);
  const zoom = useCallback((clips: Clip[], at: number, name: string) => setZoomed({ clips, at, name }), []);

  const tabs = useMemo(() => tabsOf(items ?? [], answers ?? {}, entries), [items, answers, entries]);
  const current = tabs.some((t) => t.id === tab) ? tab : "all";

  return (
    <div className="board" id="board">
      <Header brand="CTO 보고판" onSignOut={onSignOut} />
      {trouble && (
        <div className="hero" role="alert">
          {trouble === "slow" ? "자료를 아직 불러오지 못했습니다. 연결이 느리면 잠시 뒤에 나타납니다." : "자료를 불러오지 못했습니다. 페이지를 다시 열어 주세요."}
        </div>
      )}
      {!ready ? !trouble && <p className="wait">불러오는 중입니다.</p> : (
        <>
          <nav className="tabs" id="projects" aria-label="프로젝트">
            {tabs.map((t) => (
              <button type="button" className="tab" key={t.id} aria-pressed={t.id === current} aria-label={t.waiting ? `${t.name}, ${t.waiting}개 답 기다림` : t.name} onClick={() => setTab(t.id)}>
                {t.name}
                {t.waiting > 0 && <span className="pill tnum">{t.waiting}</span>}
              </button>
            ))}
          </nav>
          <Stack key={current} tab={current} items={items} answers={answers} entries={entries} status={status} sent={sent} seen={seen} onKeep={keep} onZoom={zoom} />
        </>
      )}
      <Viewer zoomed={zoomed} onClose={() => setZoomed(null)} />
    </div>
  );
}

interface StackProps {
  tab: string; items: Item[]; answers: Record<string, Answer>; entries: Entry[]; status?: Status;
  sent: ReadonlySet<string>; seen: number;
  onKeep: (id: string) => void;
  onZoom: (clips: Clip[], at: number, name: string) => void;
}

/** 고른 프로젝트의 머리말과 카드 셋. */
function Stack({ tab, items, answers, entries, status, sent, seen, onKeep, onZoom }: StackProps) {
  const now = useRef(Date.now()).current;
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const all = tab === "all";
  const mine = items.filter((it) => all || groupOf(it.project) === tab);
  const at = (it: Item) => bucketOf(it, answers[it.id]);
  const todo = mine.filter((it) => at(it) === "todo" || (at(it) === "doing" && sent.has(it.id))).sort(byRank);
  const waiting = todo.filter((it) => at(it) === "todo").length;
  const doing = mine.filter((it) => at(it) === "doing" && !todo.includes(it)).sort((a, b) => b.ts - a.ts);
  const done = [
    ...mine.filter((it) => at(it) === "done").map((it) => ({ ts: it.doneAt, row: <ItemRow key={it.id} item={it} answer={answers[it.id]} now={now} all={all} onSend={sendAnswer} onZoom={onZoom} /> })),
    ...entries.filter((e) => all || e.groups.includes(tab)).map((e) => ({ ts: e.ts, row: <EntryRow key={`e-${e.id}`} entry={e} tab={tab} fresh={seen > 0 && e.ts > seen} onZoom={onZoom} /> })),
  ].sort((a, b) => b.ts - a.ts).map((x) => x.row);
  const rows = doing.map((it) => <ItemRow key={it.id} item={it} answer={answers[it.id]} now={now} all={all} onSend={sendAnswer} onZoom={onZoom} />);

  // 첫 항목만 펼쳐 둔다. 답을 보내면 그다음 것이 펼쳐지고, 보낸 것은 그대로 열려 있다.
  const first = todo.find((it) => at(it) === "todo")?.id;
  // 맨 위 카드에서 보낸 답: 「보냈습니다」가 보이게 펼친 채로 그 자리에 둔다. 진행 중 줄에서 다시 고른 답은 그 줄에 그대로 있다.
  const sendHere = (id: string, choice: string, note: string) => {
    onKeep(id);
    setOpened((p) => ({ ...p, [id]: true }));
    return sendAnswer(id, choice, note);
  };
  const checked = when(Date.parse(status?.lastCheck ?? ""));

  return (
    <main>
      <div className="hero">
        <p className="pjn tnum">{[all ? "모든 프로젝트" : groupName(tab), checked && `마지막 확인 ${checked}`].filter(Boolean).join(" · ")}</p>
        <h1 className="tnum">{waiting ? `정해 주실 것 ${waiting}개` : "정해 주실 것 없음"}, 진행 중 {doing.length}개</h1>
        {all && status && status.running.length > 0 && (
          <More label={`지금 도는 일 ${status.running.length}개`}>
            <ul className="plain">{status.running.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </More>
        )}
      </div>
      <div className="cards">
        {todo.length === 0 ? (
          <section className="card" id="todo" aria-label="사장님께서 정해 주실 것"><h2 className="fin ok">지금은 정해 주실 것이 없습니다</h2></section>
        ) : (
          <section className="card" id="todo" aria-labelledby="todo-h">
            <div className="cardh">
              <h2 id="todo-h">사장님께서 정해 주실 것</h2>
              {waiting > 0 && <span className="pill tnum">{waiting}개 답 기다림</span>}
            </div>
            <div className="ask">
              {todo.map((it, i) => (
                <Question key={it.id} item={it} no={i + 1} answer={answers[it.id]} all={all} open={opened[it.id] ?? it.id === first}
                  onOpen={(open) => setOpened((p) => (p[it.id] === open ? p : { ...p, [it.id]: open }))} onSend={sendHere} onZoom={onZoom} />
              ))}
            </div>
          </section>
        )}
        <section className="card" id="doing" aria-labelledby="doing-h">
          <div className="cardh"><h2 id="doing-h">진행 중</h2></div>
          <Rows rows={rows} first={DOING} none="지금 진행 중인 일이 없습니다." />
        </section>
        <section className="card" id="done" aria-labelledby="done-h">
          <div className="cardh"><h2 id="done-h">끝난 일</h2></div>
          <Rows rows={done} first={DONE} none="아직 끝난 일이 없습니다." old />
        </section>
      </div>
    </main>
  );
}

/** 줄 목록. 처음 몇 개만 보이고 나머지는 「N개 더 보기」. */
function Rows({ rows, first, none, old }: { rows: ReactNode[]; first: number; none: string; old?: boolean }) {
  const [every, setEvery] = useState(false);
  if (rows.length === 0) return <p className="none">{none}</p>;
  const rest = rows.length - first;
  return (
    <>
      <div className={old ? "rows cto-rows old" : "rows cto-rows"}>{every ? rows : rows.slice(0, first)}</div>
      {rest > 0 && (
        <button type="button" className={every ? "morel on tnum" : "morel tnum"} aria-expanded={every} onClick={() => setEvery(!every)}>
          {every ? "접기" : `${rest}개 더 보기`}
        </button>
      )}
    </>
  );
}
