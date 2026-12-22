import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { emailKey } from "../../model";
import { getClient } from "../admin/data";
import { currentAnswers, openQuestions, recordLines, unansweredCount, type AnswerView } from "../answers";
import { Faq } from "../board/Faq";
import { Past } from "../board/Past";
import { Records } from "../board/Records";
import { Reel } from "../board/Reel";
import { Rows } from "../board/Rows";
import { Schedule } from "../board/Schedule";
import type { Zoomed } from "../board/Shot";
import { Stages } from "../board/Stages";
import { Viewer } from "../board/Viewer";
import { YourTurn } from "../board/YourTurn";
import { Header } from "../components/Header";
import {
  loadBoard,
  pastCells,
  recordView,
  reelCells,
  sendAnswer,
  type AnswerDraft,
  type BoardView,
} from "../data";
import { auth } from "../firebase";
import { monthDay, monthDayWeek, weekLine } from "../format";
import { releaseMedia } from "../media";
import { useSignOut } from "../useSignOut";

interface BoardScreenProps {
  /** 머리 줄 오른쪽에 보일 이름. 답에 적히는 이름이기도 하다(사람 문서의 이름). */
  who: string;
  email: string;
  /** 고객사 이름. 맨 위에 프로젝트 이름과 나란히 보인다. 관리자로 들어오면 고객사 문서에서 읽는다. */
  clientName?: string;
  /** 프로젝트가 하나뿐이면 「내 프로젝트」로 돌아가는 글자를 붙이지 않는다. */
  single: boolean;
  /** 관리자가 「고객 화면 보기」로 들어온 경우. 화면은 고객이 보는 것과 같고, 답은 보낼 수 없다. */
  admin?: boolean;
  /** 이 현황판이 센 「확인해 주실 것 N건」을 알린다. 목록 화면이 같은 숫자를 보이게 한다(더 읽는 문서 없음). */
  onWaiting?: (projectId: string, waiting: number) => void;
}

type State = { step: "loading" } | { step: "none" } | { step: "failed" } | { step: "ready"; board: BoardView };

/** 이 탭에서 이 프로젝트를 이미 한 번 열었다는 표시. 열람 기록은 탭(세션)마다 프로젝트당 한 번만 남긴다. */
function firstViewThisSession(uid: string, projectId: string): boolean {
  const key = `board.viewed.${uid}.${projectId}`;
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
    return true;
  } catch {
    // 저장소를 쓸 수 없는 브라우저에서는 기록을 남기지 않는다.
    return false;
  }
}

/**
 * 현황판(12-22 시안 B). 맨 위에 이름 · 지금 상태 · 단계 줄, 그 아래 두 칸: 왼쪽 「진행」(우리가 하는 일), 오른쪽 「고객님 차례」(고객이 하실 일).
 * 좁은 화면에서는 진행 → 고객님 차례로 쌓인다. 「정한 것 기록」과 「자주 묻는 질문」은 그 아래 전체 폭.
 * 관리자가 「고객 화면 보기」로 들어오면 같은 화면을 읽기만 한다(답 보내기 · 열람 기록 없음).
 */
export function BoardScreen({ who, email, clientName, single, admin, onWaiting }: BoardScreenProps) {
  const { projectId = "" } = useParams();
  const backTo = admin ? { to: `/admin/p/${projectId}`, label: "관리", aria: "관리 화면으로" } : undefined;
  const signOut = useSignOut();
  const [state, setState] = useState<State>({ step: "loading" });
  // 이 화면에서 방금 보낸 답. 서버에서 읽은 답 뒤에 붙는다.
  const [sent, setSent] = useState<AnswerView[]>([]);
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const [adminClient, setAdminClient] = useState<string>();

  useEffect(() => {
    let alive = true;
    setState({ step: "loading" });
    setSent([]);
    setZoomed(null);
    loadBoard(projectId).then(
      (board) => {
        if (!alive) return;
        setState(board ? { step: "ready", board } : { step: "none" });
        // 열람 기록. 고객만, 탭마다 프로젝트당 한 번. 실패해도 화면은 달라지지 않는다.
        const uid = auth.currentUser?.uid;
        if (board && !admin && uid && firstViewThisSession(uid, projectId)) {
          recordView(projectId, uid).catch(() => undefined);
        }
      },
      () => alive && setState({ step: "failed" }),
    );
    return () => {
      alive = false;
      // 받아 둔 그림을 놓는다(다른 프로젝트로 가거나 로그아웃할 때).
      releaseMedia();
    };
  }, [projectId, admin]);

  // 관리자에게도 고객이 보는 것과 같은 고객사 이름을 보인다. 읽지 못하면 이름만 빠진다.
  const clientId = admin && state.step === "ready" ? state.board.project.clientId : "";
  useEffect(() => {
    let alive = true;
    setAdminClient(undefined);
    if (clientId) getClient(clientId).then((c) => alive && setAdminClient(c?.name), () => undefined);
    return () => {
      alive = false;
    };
  }, [clientId]);

  // 지금 센 건수를 목록 쪽에 알린다. 답을 보내면 「내 프로젝트」로 돌아갔을 때 바로 줄어 있다.
  useEffect(() => {
    if (admin || !onWaiting || state.step !== "ready") return;
    const { project, items, answers } = state.board;
    if (project.id !== projectId || project.state === "끝남") return;
    onWaiting(projectId, unansweredCount(items, [...answers, ...sent]));
  }, [state, sent, admin, projectId, onWaiting]);

  if (state.step !== "ready") {
    return (
      <>
        <Header who={who} onSignOut={signOut} />
        <main aria-busy={state.step === "loading"}>
          {state.step !== "loading" && (
            <div className="page">
              {state.step === "none" ? (
                <>
                  <h1>프로젝트를 찾을 수 없습니다</h1>
                  <p className="say long">주소가 바뀌었거나 볼 수 없는 프로젝트입니다.</p>
                </>
              ) : (
                <>
                  <h1>지금은 내용을 불러올 수 없습니다</h1>
                  <p className="say long">잠시 뒤에 다시 해 주세요.</p>
                </>
              )}
              <p className="aside">
                <Link className="lk" to={admin ? "/admin" : "/"}>
                  {admin ? "관리로" : "내 프로젝트로"}
                </Link>
              </p>
            </div>
          )}
        </main>
      </>
    );
  }

  const { board } = state;
  const { project, items, media } = board;
  const done = project.state === "끝남";
  const answers = [...board.answers, ...sent];
  const questions = done ? [] : openQuestions(items);
  const current = currentAnswers(answers);
  // 「정해 주실 것 N건」: 아직 아무도 답하지 않은 질문. 프로젝트 문서의 askOpen 이 아니라 항목과 답으로 센다.
  const waiting = done ? 0 : unansweredCount(items, answers);
  const cells = reelCells(board);
  const myEmail = emailKey(email);

  const say = done
    ? project.deliveredAt && `${monthDay(project.deliveredAt)}에 넘겨 드렸습니다`
    : project.weeksTotal > 0 && weekLine(project.week, project.weeksTotal);

  const send = async (draft: AnswerDraft) => {
    const uid = auth.currentUser?.uid;
    if (admin || !uid) throw new Error("답을 보낼 수 없는 계정입니다.");
    const answer = await sendAnswer(projectId, { uid, email: myEmail, name: who }, draft, answers);
    setSent((prev) => [...prev, answer]);
  };

  return (
    <>
      <Header back={!single} backTo={backTo} who={who} onSignOut={signOut} onBoard />
      <main>
        <section className="hero">
          <p className="pjn">{[project.title, admin ? adminClient : clientName].filter(Boolean).join(" · ")}</p>
          <h1>{done ? "끝난 프로젝트입니다" : project.headline}</h1>
          {say && <p className="say tnum">{say}</p>}
          <Stages stages={board.stages} finished={done} />
        </section>

        <div className="cols">
          <section className="prog" id="progress" aria-labelledby="progress-h">
            <h2 id="progress-h">진행</h2>
            {items.every((it) => it.kind === "ask") && (
              <p className="none">{done ? "남겨 둔 진행 내용이 없습니다." : "아직 올린 진행 내용이 없습니다. 작업을 시작하면 여기에 올려 드립니다."}</p>
            )}
            <Rows title="만드는 중" kind="doing" items={items.filter((it) => it.kind === "doing")} />
            {cells.length > 0 && <Reel cells={cells} onZoom={setZoomed} />}
            <Rows title="남은 일" kind="todo" items={items.filter((it) => it.kind === "todo")} />
            {!done && <Schedule project={project} />}
            <Rows title="끝난 일" kind="done" items={items.filter((it) => it.kind === "done").reverse()}>
              <Past cells={pastCells(board)} onZoom={setZoomed} />
            </Rows>
          </section>
          <YourTurn
            questions={questions}
            media={media}
            current={current}
            waiting={waiting}
            steps={done ? [] : board.guide}
            canAnswer={!admin}
            myEmail={myEmail}
            onSend={send}
          />
        </div>

        <Records lines={recordLines(items, answers)} />
        <Faq />
      </main>
      <footer className="foot on-board tnum">
        {project.updatedAt > 0 && (
          <p>
            마지막 갱신은 {monthDayWeek(new Date(project.updatedAt))}입니다.
            {Object.keys(media).length > 0 && " 화면 그림을 누르면 크게 볼 수 있습니다."}
          </p>
        )}
        <p>
          {admin
            ? "관리자로 보고 있습니다. 고객에게 보이는 화면과 같습니다."
            : `${email} 로 로그인했습니다. 이 현황판은 등록된 분만 볼 수 있습니다.`}
        </p>
      </footer>
      <Viewer zoomed={zoomed} onClose={() => setZoomed(null)} />
    </>
  );
}
