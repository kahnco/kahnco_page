import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Header } from "../components/Header";
import { loadBoard, reelCells, type BoardView, type ItemView } from "../data";
import { monthDay, weekLine } from "../format";
import { useSignOut } from "../useSignOut";

interface BoardScreenProps {
  /** 머리 줄 오른쪽에 보일 이름. */
  who: string;
  email: string;
  /** 프로젝트가 하나뿐이면 「내 프로젝트」로 돌아가는 글자를 붙이지 않는다. */
  single: boolean;
  /** 관리자가 「고객 화면 보기」로 들어온 경우. 화면은 고객이 보는 것과 같고, 돌아갈 곳만 관리 화면이다. */
  admin?: boolean;
}

type State = { step: "loading" } | { step: "none" } | { step: "failed" } | { step: "ready"; board: BoardView };

function Rows({ title, items, todo }: { title: string; items: ItemView[]; todo?: boolean }) {
  if (items.length === 0) return null;
  return (
    <section className={todo ? "grp rows todo" : "grp rows"}>
      <h2>{title}</h2>
      <ol>
        {items.map((it) => (
          <li className="it" key={it.id}>
            <span className="when tnum">{it.when}</span>
            <h3>{it.title}</h3>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Phone({ label, video, seconds }: { label: string; video?: boolean; seconds?: number }) {
  return (
    <span className="ph" role="img" aria-label={`${label} 화면 자리`}>
      <span className="blank" />
      {video && (
        <span className="play" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M9 6.5v11l9-5.5z" fill="#fff" />
          </svg>
        </span>
      )}
      {video && seconds !== undefined && (
        <span className="dur tnum" aria-hidden="true">
          0:{String(seconds).padStart(2, "0")}
        </span>
      )}
    </span>
  );
}

/**
 * 현황판. 2단계에서는 첫 화면의 뼈대만 실제 자료로 그린다.
 * 아직 없는 것(3 · 4단계): 실제 그림 · 영상, 크게 보기, 답 고르기와 보내기,
 * 일정, 정한 것 기록, 열람 기록.
 */
export function BoardScreen({ who, email, single, admin }: BoardScreenProps) {
  const { projectId = "" } = useParams();
  const backTo = admin ? { to: `/admin/p/${projectId}`, label: "관리", aria: "관리 화면으로" } : undefined;
  const signOut = useSignOut();
  const [state, setState] = useState<State>({ step: "loading" });

  useEffect(() => {
    let alive = true;
    setState({ step: "loading" });
    loadBoard(projectId).then(
      (board) => alive && setState(board ? { step: "ready", board } : { step: "none" }),
      () => alive && setState({ step: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, [projectId]);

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
  const { project, items } = board;
  const done = project.state === "끝남";
  const asks = items.filter((it) => it.kind === "ask");
  const askOpen = done ? 0 : project.askOpen;
  const cells = reelCells(board);

  return (
    <>
      <Header brand={project.title} back={!single} backTo={backTo} who={who} onSignOut={signOut} onBoard />
      <main>
        <section className={askOpen > 0 ? "hero" : "hero quiet"}>
          <h1>{done ? "끝난 프로젝트입니다" : project.headline}</h1>
          <p className="say tnum">
            {done
              ? project.deliveredAt && `${monthDay(project.deliveredAt)}에 넘겨 드렸습니다`
              : project.weeksTotal > 0 && weekLine(project.week, project.weeksTotal)}
          </p>
          {askOpen > 0 && (
            <a className="cta tnum" href="#ask">
              <span>확인해 주실 것이 {askOpen}건 있습니다</span>
              <span className="btn">보러 가기</span>
            </a>
          )}
          {cells.length > 0 && (
            <>
              <div className="reel-h">
                <h2 id="reel-h">이번에 만든 화면</h2>
              </div>
              <div className="reel" role="group" aria-labelledby="reel-h">
                <ol className="strip">
                  {cells.map((c) => (
                    <li className={c.pair ? "cell wide" : "cell"} key={c.id}>
                      {c.pair ? (
                        <figure className="pair">
                          <div className="pair-in">
                            <Phone label={`${c.label} 고치기 전`} />
                            <i aria-hidden="true" />
                            <Phone label={`${c.label} 고친 뒤`} />
                          </div>
                        </figure>
                      ) : (
                        <figure className="shot">
                          <Phone label={c.label} video={c.video} seconds={c.seconds} />
                        </figure>
                      )}
                      <h3>
                        {c.label}
                        {c.pair && <span className="ba">고치기 전 · 후</span>}
                      </h3>
                      {c.doing && <p className="st">만드는 중</p>}
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </section>

        {askOpen > 0 && asks.length > 0 && (
          <section className="askband" id="ask" aria-labelledby="ask-h">
            <div className="askband-in">
              <div className="left">
                <h2 id="ask-h">정해 주실 것</h2>
              </div>
              <ol className="qs">
                {asks.map((q) => (
                  <li key={q.id}>
                    <div className="qh">
                      <h3>{q.title}</h3>
                      <span className="st">답 기다리는 중</span>
                    </div>
                    {q.why && <p className="why">{q.why}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        <Rows title="만드는 중" items={items.filter((it) => it.kind === "doing")} />
        <Rows title="끝난 일" items={items.filter((it) => it.kind === "done").reverse()} />
        <Rows title="남은 일" items={items.filter((it) => it.kind === "todo")} todo />
      </main>
      <footer className="foot on-board">
        {admin
          ? "관리자로 보고 있습니다. 고객에게 보이는 화면과 같습니다."
          : `${email} 로 로그인했습니다. 이 현황판은 등록된 분만 볼 수 있습니다.`}
      </footer>
    </>
  );
}
