import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { sendSeen, watchBoard, type Status } from "../data.ts";
import { clock, doneOf, headline, isAnswered, isLook, isQuestion, labelOf, leftOf, projectsOf, type Answer, type Clip, type Entry, type Item } from "../items.ts";
import { LeftRow } from "./Left.tsx";
import { EntryPane, Pane } from "./Pane.tsx";
import { Projects } from "./Projects.tsx";
import { laterOf, readSeen, saveSeen } from "./seen.ts";
import { Viewer, type Zoomed } from "./Viewer.tsx";

const TITLE = "CTO 보고판";

/** 보고판. 한 번에 하나: 지금 볼 것 하나를 크게 열고, 남은 것은 얇은 목록으로(PC 는 왼쪽, 폰은 아래). */
export function Board({ onSignOut }: { onSignOut: () => void }) {
  const [items, setItems] = useState<Item[]>();
  const [answers, setAnswers] = useState<Record<string, Answer>>();
  const [remote, setRemote] = useState<Record<string, number>>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState<Status>();
  const [trouble, setTrouble] = useState<"slow" | "failed">();

  useEffect(() => watchBoard({ items: setItems, answers: setAnswers, seen: setRemote, entries: setEntries, status: setStatus, failed: () => setTrouble("failed") }), []);
  const ready = items !== undefined && answers !== undefined && remote !== undefined;
  useEffect(() => {
    if (ready) return setTrouble((t) => (t === "slow" ? undefined : t));
    const timer = setTimeout(() => setTrouble((t) => t ?? "slow"), 10_000);
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <div className="board" id="board">
      {trouble && (
        <p className="trouble" role="alert">
          {trouble === "slow" ? "자료를 아직 불러오지 못했습니다. 연결이 느리면 잠시 뒤에 나타납니다." : "자료를 불러오지 못했습니다. 페이지를 다시 열어 주세요."}
        </p>
      )}
      {ready ? <Desk items={items} answers={answers} remote={remote} entries={entries} status={status} onSignOut={onSignOut} /> : !trouble && <p className="wait">불러오는 중입니다.</p>}
    </div>
  );
}

interface DeskProps { items: Item[]; answers: Record<string, Answer>; remote: Record<string, number>; entries: Entry[]; status?: Status; onSignOut: () => void }

function Desk({ items, answers, remote, entries, status, onSignOut }: DeskProps) {
  const now = Date.now();
  const [local, setLocal] = useState(readSeen);
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const seen = useMemo(() => laterOf(remote, local), [remote, local]);
  const { asks, looks } = useMemo(() => leftOf(items, answers, seen), [items, answers, seen]);
  const left = [...asks, ...looks];

  // 연 것은 누르시거나 답을 보내신 뒤에만 바뀐다. 새 자료가 와도 그대로다.
  const [current, setCurrent] = useState<string | undefined>(left[0]?.id);
  const kept = useRef<Item>();
  const found = items.find((it) => it.id === current);
  if (found) kept.current = found;
  const item = found ?? (kept.current?.id === current ? kept.current : undefined);
  const entry = entries.find((e) => `entry/${e.id}` === current);
  const opened = Boolean(item ?? entry);

  // 이번에 열어 둔 동안 고를 것 · 볼 것이었다가 끝난 것은 목록 맨 아래에 남는다.
  const met = useRef(new Set<string>()).current;
  for (const it of left) met.add(it.id);
  const past = [...met].flatMap((id) => {
    const it = left.some((x) => x.id === id) ? undefined : items.find((x) => x.id === id), a = answers[id];
    if (!it) return [];
    if (isQuestion(it) && isAnswered(a)) return [{ item: it, sub: `${a.choice ? labelOf(it, a.choice) : a.note.split("\n").pop()}. 보냈습니다` }];
    return it.lookAt && !isLook(it, a, seen[id]) ? [{ item: it, sub: `${it.name}. 봄` }] : [];
  });

  // 볼 것이 없는 화면을 보고 계실 때 새 것이 오면: 아무것도 만지지 않으셨으면 열고, 아니면 목록에만 보인다.
  const touched = useRef(false);
  const first = left[0]?.id;
  useLayoutEffect(() => { if (!current && first && !touched.current && window.scrollY === 0) setCurrent(first); }, [current, first]);
  // 아래 목록을 접어 두는지도 연 것이 바뀔 때만 다시 정한다(보시던 줄이 갑자기 접히지 않게).
  const folded = useRef(false), foldedAt = useRef<string | null | undefined>(null);
  if (foldedAt.current !== current) {
    foldedAt.current = current;
    folded.current = opened && (left.length > 0 || folded.current);
  }

  const heading = useRef<HTMLHeadingElement>(null), pane = useRef<HTMLElement>(null);
  const moved = useRef<"tap" | "next" | null>(null);
  const show = (how: "tap" | "next") => {
    // 초점은 새로 열린 것의 제목으로. 다른 곳에서 무엇을 하고 계셨으면 건드리지 않는다.
    if (how === "tap" || document.activeElement === document.body) (document.getElementById("now-h") ?? heading.current)?.focus({ preventScroll: true });
    if ((how === "tap" && window.innerWidth <= 700) || (pane.current?.getBoundingClientRect().top ?? 0) < 0) window.scrollTo(0, 0);
  };
  const open = (key: string) => {
    touched.current = false;
    if (key === current) return show("tap");
    moved.current = "tap";
    setCurrent(key);
  };
  const next = (from: string) => {
    if (current !== from) return;
    moved.current = "next";
    touched.current = false;
    setCurrent(left.find((it) => it.id !== from)?.id);
  };
  useEffect(() => {
    const how = moved.current;
    moved.current = null;
    if (how) show(how);
  }, [current]);

  const look = (it: Item) => {
    if (it.lookAt <= (seen[it.id] ?? 0)) return;
    const at = Math.max(Date.now(), it.lookAt);
    const mine = laterOf(readSeen(), { [it.id]: at }); // 다른 창에서 본 것도 지우지 않는다
    saveSeen(mine);
    setLocal((was) => laterOf(was, mine));
    void sendSeen(it.id, at);
  };
  const zoom = useCallback((clips: Clip[], at: number, name: string) => setZoomed({ clips, at, name }), []);

  const running = status?.running;
  const projects = projectsOf(items, answers, running ?? [], now);
  const done = useMemo(() => doneOf(items, entries), [items, entries]);
  const checked = Date.parse(status?.lastCheck ?? "") || 0;
  useEffect(() => { document.title = asks.length ? `(${asks.length}) ${TITLE}` : TITLE; }, [asks.length]);

  return (
    <main className={opened ? undefined : left.length ? "none fresh" : "none"}>
      <h1 ref={heading} tabIndex={-1}>{headline(asks.length, looks.length, past.length > 0)}</h1>
      {opened && (
        <section className="card" id="now" ref={pane} aria-labelledby="now-h">
          {item ? <Pane key={item.id} item={item} answer={answers[item.id]} look={isLook(item, answers[item.id], seen[item.id])} onSeen={() => look(item)} onNext={() => next(item.id)} onZoom={zoom} />
            : entry && <EntryPane key={current} entry={entry} onZoom={zoom} />}
        </section>
      )}
      {left.length + past.length > 0 && (
        <ul className="rows" id="list" aria-label="남은 것">
          {left.map((it) => <LeftRow key={it.id} item={it} sub={it.name} past={false} current={it.id === current} onOpen={() => open(it.id)} />)}
          {past.map(({ item: it, sub }) => <LeftRow key={it.id} item={it} sub={sub} past current={it.id === current} onOpen={() => open(it.id)} />)}
        </ul>
      )}
      <section id="pj" aria-label="프로젝트" onClickCapture={() => { touched.current = true; }}>
        <Projects {...projects} done={done} now={now} folded={folded.current} current={current} onOpen={open} />
      </section>
      <p className="foot">
        <span>{!folded.current && checked > 0 && `마지막 확인 ${clock(checked, now)}`}</span>
        <button type="button" onClick={onSignOut}>로그아웃</button>
      </p>
      <Viewer zoomed={zoomed} onClose={() => setZoomed(null)} />
    </main>
  );
}
