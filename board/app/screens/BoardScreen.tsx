import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { emailKey } from "../../model";
import { currentAnswers, unansweredCount, type AnswerView } from "../answers";
import { Faq } from "../board/Faq";
import { Log } from "../board/Log";
import { Sheet } from "../board/Sheet";
import type { Zoomed } from "../board/Shot";
import { Stages } from "../board/Stages";
import { Todo } from "../board/Todo";
import { Viewer } from "../board/Viewer";
import { Header } from "../components/Header";
import { KAKAO_URL } from "../contact";
import { loadBoard, recordEvent, sendAnswer, type AnswerDraft, type BoardView } from "../data";
import { auth } from "../firebase";
import { monthDay, seoulDate } from "../format";
import { logLines } from "../log";
import { releaseMedia } from "../media";
import { sendSubmission } from "../sendSubmission";
import { sendUpload } from "../sendUpload";
import { submissionsByKey, type SubmissionView } from "../submissions";
import { buildRows, nextNews } from "../tasks";
import { uploadsByStep, type UploadView } from "../uploads";
import { useSignOut } from "../useSignOut";

interface BoardScreenProps {
  /** 답 · 파일에 적히는 이름(사람 문서의 이름). */
  who: string;
  email: string;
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
 * 현황판(12-24 시안 「A」). 위에 지금 상태 한 문장과 진행 막대, 그 아래 「보내 주실 것 · 보내신 것」 카드 하나
 * (왼쪽 줄 목록, 오른쪽에 열린 줄 하나), 맨 아래 글자 링크 셋(끝난 일 · 자주 묻는 질문 · 카카오톡 문의).
 * 끝난 프로젝트는 보낼 것이 없으므로 그 자리에 끝난 일 목록이 그대로 놓인다.
 * 관리자가 「고객 화면 보기」로 들어오면 같은 화면을 읽기만 한다(보내기 · 열람 기록 없음).
 */
export function BoardScreen({ who, email, single, admin, onWaiting }: BoardScreenProps) {
  const { projectId = "" } = useParams();
  const backTo = admin ? { to: `/admin/p/${projectId}`, label: "관리", aria: "관리 화면으로" } : undefined;
  const signOut = useSignOut();
  const [state, setState] = useState<State>({ step: "loading" });
  // 이 화면에서 방금 보낸 답. 서버에서 읽은 답 뒤에 붙는다.
  const [sent, setSent] = useState<AnswerView[]>([]);
  // 이 화면에서 올린 파일. 다시 읽지 않고 목록에 바로 더한다.
  const [mine, setMine] = useState<UploadView[]>([]);
  // 이 화면에서 보낸 글 · 다 했습니다.
  const [notes, setNotes] = useState<SubmissionView[]>([]);
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const [sheet, setSheet] = useState<"log" | "faq">();

  useEffect(() => {
    let alive = true;
    setState({ step: "loading" });
    setSent([]);
    setMine([]);
    setNotes([]);
    setZoomed(null);
    setSheet(undefined);
    loadBoard(projectId).then(
      (board) => {
        if (!alive) return;
        setState(board ? { step: "ready", board } : { step: "none" });
        // 열람 기록. 고객만, 탭마다 프로젝트당 한 번. 실패해도 화면은 달라지지 않는다.
        const uid = auth.currentUser?.uid;
        if (board && !admin && uid && firstViewThisSession(uid, projectId)) {
          recordEvent(projectId, uid, "view").catch(() => undefined);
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

  // 줄은 화면을 열 때의 자료로 한 번 정한다. 보는 동안 답을 보내도 줄이 사라지지 않는다.
  // 다 보낸 줄은 Todo 가 「보내신 것」으로 옮긴다.
  const opened = state.step === "ready" ? state.board : undefined;
  const rows = useMemo(
    () => (opened ? buildRows(opened.tasks, opened.items, opened.guide, new Set(opened.answers.map((a) => a.itemId))) : []),
    [opened],
  );

  // 지금 센 건수를 목록 쪽에 알린다. 답을 보내면 「내 프로젝트」로 돌아갔을 때 바로 줄어 있다.
  useEffect(() => {
    if (admin || !onWaiting || state.step !== "ready") return;
    const { project, items, answers } = state.board;
    if (project.id !== projectId || project.state === "끝남") return;
    onWaiting(projectId, unansweredCount(items, [...answers, ...sent]));
  }, [state, sent, admin, projectId, onWaiting]);

  if (state.step !== "ready") {
    return (
      <div className="board">
        <Header onSignOut={signOut} />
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
      </div>
    );
  }

  const { board } = state;
  const { project, items, media } = board;
  const done = project.state === "끝남";
  const answers = [...board.answers, ...sent];
  const uploads = [...board.uploads, ...mine];
  const submissions = [...board.submissions, ...notes];
  const myEmail = emailKey(email);

  const sub = done ? project.deliveredAt && `${monthDay(project.deliveredAt)}에 넘겨 드렸습니다.` : project.nextUpdate && nextNews(project.nextUpdate);

  const send = async (draft: AnswerDraft) => {
    const uid = auth.currentUser?.uid;
    if (admin || !uid) throw new Error("답을 보낼 수 없는 계정입니다.");
    const answer = await sendAnswer(projectId, { uid, email: myEmail, name: who }, draft, answers);
    setSent((prev) => [...prev, answer]);
  };

  // 파일 받는 단계에 파일 하나를 올린다. 고객만(관리자는 고객 이름으로 올리지 않는다. 규칙도 거절한다).
  const upload = async (stepKey: string, file: File, progress: (ratio: number) => void) => {
    const uid = auth.currentUser?.uid;
    if (admin || !uid) throw new Error("파일을 올릴 수 없는 계정입니다.");
    const made = await sendUpload(projectId, stepKey, file, { uid, email: myEmail, name: who }, progress);
    setMine((prev) => [...prev, made]);
  };

  // 단계의 글 칸 · 다 했습니다를 보낸다. 고객만(규칙도 관리자를 거절한다).
  const submit = async (draft: { stepKey: string; kind: "text" | "done"; value: string; note: string }) => {
    const uid = auth.currentUser?.uid;
    if (admin || !uid) throw new Error("보낼 수 없는 계정입니다.");
    const made = await sendSubmission(projectId, draft, { uid, email: myEmail, name: who });
    setNotes((prev) => [...prev, made]);
  };

  // 첨부를 미리 보거나 내려받은 기록. 고객만. 실패해도 화면은 달라지지 않는다.
  const fileOpened = () => {
    const uid = auth.currentUser?.uid;
    if (!admin && uid) recordEvent(projectId, uid, "media").catch(() => undefined);
  };

  const log = <Log lines={logLines(board, answers, uploads, submissions)} onZoom={setZoomed} onFile={fileOpened} />;
  const named = admin || !single;

  return (
    <div className="board">
      <Header brand={named ? project.title : undefined} back={!single} backTo={backTo} onSignOut={signOut} />
      <main>
        <section className="hero">
          <h1>{done ? "끝난 프로젝트입니다" : project.headline}</h1>
          {sub && <p className="sub">{sub}</p>}
          <Stages stages={board.stages} finished={done} />
        </section>
        {done ? (
          <section className="todo over" aria-label="끝난 일">
            <h2>끝난 일</h2>
            {log}
          </section>
        ) : (
          <Todo
            key={project.id}
            rows={rows}
            items={items}
            guide={board.guide}
            media={media}
            got={{ answers: currentAnswers(answers), uploads: uploadsByStep(uploads), submissions: submissionsByKey(submissions) }}
            note={board.tasksNote}
            today={seoulDate(new Date())}
            canSend={!admin}
            myEmail={myEmail}
            onAnswer={send}
            onUpload={upload}
            onSubmit={submit}
            onZoom={setZoomed}
          />
        )}
      </main>
      <nav className="links" aria-label="더 보기">
        {!done && (
          <button type="button" onClick={() => setSheet("log")}>
            끝난 일
          </button>
        )}
        <button type="button" onClick={() => setSheet("faq")}>
          자주 묻는 질문
        </button>
        <a href={KAKAO_URL} target="_blank" rel="noopener noreferrer">
          카카오톡 문의
        </a>
      </nav>
      <Sheet title="끝난 일" open={sheet === "log"} onClose={() => setSheet(undefined)}>
        {!done && log}
      </Sheet>
      <Sheet title="자주 묻는 질문" open={sheet === "faq"} onClose={() => setSheet(undefined)}>
        <Faq />
      </Sheet>
      <Viewer zoomed={zoomed} onClose={() => setZoomed(null)} />
    </div>
  );
}
