import { Link } from "react-router-dom";
import { Header } from "../components/Header";
import type { PersonView, ProjectView } from "../data";
import { listSummary, monthDay, weekLine } from "../format";
import { useSignOut } from "../useSignOut";

interface ProjectsScreenProps {
  person: PersonView;
  email: string;
  projects: ProjectView[];
}

/** 내 프로젝트 목록. 이름, 지금 상태 한 문장, 확인해 주실 것 건수만 둔다. */
export function ProjectsScreen({ person, email, projects }: ProjectsScreenProps) {
  const signOut = useSignOut();
  return (
    <>
      <Header who={person.name} onSignOut={signOut} />
      <main>
        <div className="page">
          {projects.length === 0 ? (
            <>
              <h1>아직 열린 프로젝트가 없습니다</h1>
              <p className="say long">
                프로젝트가 시작되면 여기에 보입니다. 이미 시작했는데 보이지 않으면 계약 때 쓰던 연락처로 알려 주세요.
              </p>
            </>
          ) : (
            <>
              <h1>맡기신 프로젝트입니다</h1>
              <p className="say tnum">{listSummary(person.clientName, projects.length)}</p>
              <ol className="list">
                {projects.map((p) => {
                  const done = p.state === "끝남";
                  return (
                    <li key={p.id}>
                      <Link className={done ? "pj done" : "pj"} to={`/p/${p.id}`}>
                        <h2>{p.title}</h2>
                        <p className="now">{done ? "끝난 프로젝트입니다" : p.headline}</p>
                        <p className="meta tnum">
                          {done ? (
                            p.deliveredAt && `${monthDay(p.deliveredAt)}에 넘겨 드렸습니다`
                          ) : (
                            <>
                              {p.askOpen > 0 && <span className="ask">확인해 주실 것 {p.askOpen}건</span>}
                              <span className="wk">{weekLine(p.week, p.weeksTotal)}</span>
                            </>
                          )}
                        </p>
                        <span className="go" aria-hidden="true">
                          &rsaquo;
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      </main>
      <footer className="foot">{email} 로 로그인했습니다. 다른 분은 이 목록을 볼 수 없습니다.</footer>
    </>
  );
}
