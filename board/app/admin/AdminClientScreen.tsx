import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Field } from "../components/Field";
import { LIMITS } from "../../model";
import { AdminForm } from "./AdminForm";
import { AdminPage } from "./AdminPage";
import { Confirm } from "./Confirm";
import {
  createPerson,
  createProject,
  deleteClient,
  deletePerson,
  getClient,
  getPerson,
  listPeople,
  listProjects,
  saveErrorMessage,
  setPersonActive,
} from "./data";
import { PeopleTable } from "./PeopleTable";
import { clientDeleteBlocked, clientDeleteQuestion, ClientNotEmpty, personDeleteQuestion } from "./remove";
import { useLoad } from "./useLoad";
import { checkEmail, checkPersonName, checkProjectTitle, otherClientMessage } from "./validate";

interface AdminScreenProps {
  email: string;
  onRetry: () => void;
}

/** 지금 펼쳐 둔 것. 한 번에 하나만 펼친다(채운 버튼이 화면에 하나만 있게). */
type Open =
  | null
  | { kind: "project" }
  | { kind: "person" }
  | { kind: "stop"; email: string }
  | { kind: "remove"; email: string }
  | { kind: "removeClient" };

/** 고객사 한 곳: 그 고객사의 프로젝트와 사람. 맨 아래에 「고객사 지우기」. */
export function AdminClientScreen({ email, onRetry }: AdminScreenProps) {
  const { clientId = "" } = useParams();
  const navigate = useNavigate();
  const { state, reload } = useLoad(async () => {
    const client = await getClient(clientId);
    if (!client) return null;
    const [people, projects] = await Promise.all([listPeople(clientId), listProjects(clientId)]);
    return { client, people, projects };
  }, `client:${clientId}`);

  const [open, setOpen] = useState<Open>(null);
  const [title, setTitle] = useState("");
  const [personEmail, setPersonEmail] = useState("");
  const [personName, setPersonName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function show(next: Open) {
    setOpen(next);
    setTitle("");
    setPersonEmail("");
    setPersonName("");
    setError(null);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      show(null);
      reload();
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (state.step !== "ready") return <AdminPage email={email} failed={state.step === "failed"} onRetry={onRetry} />;
  if (!state.data) return <AdminPage email={email} missing onRetry={onRetry} />;
  const { client, people, projects } = state.data;

  function addProject() {
    const checked = checkProjectTitle(title);
    if (!checked.ok) return setError(checked.error);
    void run(async () => {
      await createProject(checked.value, client.id);
    });
  }

  async function addPerson() {
    const mail = checkEmail(personEmail);
    if (!mail.ok) return setError(mail.error);
    const name = checkPersonName(personName);
    if (!name.ok) return setError(name.error);
    setBusy(true);
    try {
      // 한 사람은 한 고객사에만 속한다. 이미 있는 이메일이면 만들지 않는다(규칙도 덮어쓰기를 거절한다).
      const existing = await getPerson(mail.value);
      if (existing) {
        setError(existing.clientId === client.id ? "이미 이 고객사에 등록된 이메일입니다." : otherClientMessage(existing, "등록"));
        return;
      }
      await createPerson(mail.value, name.value, client);
      show(null);
      reload();
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeClient() {
    setBusy(true);
    try {
      await deleteClient(client.id);
      // 고객사 목록으로 돌아간다. 목록은 그 화면이 새로 읽는다.
      navigate("/admin", { replace: true });
    } catch (err) {
      // 그 사이에 프로젝트나 사람이 생겼으면 지우지 않고, 지금의 목록을 다시 읽어 보여 준다.
      if (err instanceof ClientNotEmpty) reload();
      else setError(saveErrorMessage(err));
      setBusy(false);
    }
  }

  const blocked = clientDeleteBlocked(projects.length, people.length);
  const assignedTo = (personEmail: string) => projects.filter((p) => p.memberEmails.includes(personEmail)).length;

  return (
    <AdminPage crumbs={[{ label: "고객사", to: "/admin" }, { label: client.name }]} title={client.name} email={email} onRetry={onRetry}>
      <section className="adm-sec" aria-labelledby="sec-projects">
        <div className="adm-sec-h">
          <h2 id="sec-projects">프로젝트</h2>
          {open?.kind !== "project" && (
            <button type="button" className="btn2" onClick={() => show({ kind: "project" })}>
              프로젝트 추가
            </button>
          )}
        </div>
        {open?.kind === "project" && (
          <AdminForm legend="프로젝트 추가" submitLabel="추가" busy={busy} error={error} errorId="project-err" onSubmit={addProject} onCancel={() => show(null)}>
            <Field
              id="project-title"
              label="프로젝트 이름"
              type="text"
              autoComplete="off"
              maxLength={LIMITS.projectTitle}
              describedBy="project-err"
              hint={`${client.name}의 프로젝트로 만듭니다.`}
              value={title}
              onChange={(v) => {
                setTitle(v);
                setError(null);
              }}
            />
          </AdminForm>
        )}
        {projects.length === 0 ? (
          <p className="adm-empty">아직 프로젝트가 없습니다.</p>
        ) : (
          <ul className="adm-list" aria-label="프로젝트 목록">
            {projects.map((p) => (
              <li key={p.id}>
                <Link className="adm-row" to={`/admin/p/${p.id}`}>
                  <span className="nm">{p.title}</span>
                  <span className="meta tnum">
                    {p.state} · {p.memberEmails.length}명
                  </span>
                  <span className="go" aria-hidden="true">
                    &rsaquo;
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-sec" aria-labelledby="sec-people">
        <div className="adm-sec-h">
          <h2 id="sec-people">사람</h2>
          {open?.kind !== "person" && (
            <button type="button" className="btn2" onClick={() => show({ kind: "person" })}>
              사람 추가
            </button>
          )}
        </div>
        {open?.kind === "person" && (
          <AdminForm legend="사람 추가" submitLabel="추가" busy={busy} error={error} errorId="person-err" onSubmit={addPerson} onCancel={() => show(null)}>
            <Field
              id="person-email"
              label="이메일"
              type="email"
              autoComplete="off"
              placeholder="name@example.com"
              maxLength={LIMITS.email}
              describedBy="person-err"
              hint={`${client.name}의 사람으로 등록합니다.`}
              value={personEmail}
              onChange={(v) => {
                setPersonEmail(v);
                setError(null);
              }}
            />
            <Field
              id="person-name"
              label="이름"
              type="text"
              autoComplete="off"
              maxLength={LIMITS.personName}
              describedBy="person-err"
              value={personName}
              onChange={(v) => {
                setPersonName(v);
                setError(null);
              }}
            />
          </AdminForm>
        )}
        {people.length === 0 ? (
          <p className="adm-empty">아직 등록된 사람이 없습니다.</p>
        ) : (
          <PeopleTable
            caption={`${client.name}의 사람`}
            lines={people.map((p) => ({ email: p.email, person: p }))}
            action={({ person }) =>
              person && (
                <span className="adm-acts">
                  {person.active ? (
                    <button type="button" className="tlink" onClick={() => show({ kind: "stop", email: person.email })}>
                      중지
                    </button>
                  ) : (
                    <button type="button" className="tlink" disabled={busy} onClick={() => void run(() => setPersonActive(person.email, true))}>
                      다시 사용
                    </button>
                  )}
                  <button type="button" className="tlink" onClick={() => show({ kind: "remove", email: person.email })}>
                    지우기
                  </button>
                </span>
              )
            }
            below={({ person }) =>
              person && open?.kind === "stop" && open.email === person.email ? (
                <Confirm
                  question={`${person.name} 님을 중지할까요? 이 사람은 바로 어느 프로젝트도 볼 수 없게 됩니다. 배정은 그대로 남고, 「다시 사용」으로 되돌릴 수 있습니다.`}
                  confirmLabel="중지"
                  busy={busy}
                  error={error}
                  onConfirm={() => void run(() => setPersonActive(person.email, false))}
                  onCancel={() => show(null)}
                />
              ) : person && open?.kind === "remove" && open.email === person.email ? (
                <Confirm
                  question={personDeleteQuestion(person.name, assignedTo(person.email))}
                  confirmLabel="지우기"
                  busy={busy}
                  error={error}
                  onConfirm={() =>
                    void run(async () => {
                      await deletePerson(person.email);
                    })
                  }
                  onCancel={() => show(null)}
                />
              ) : null
            }
          />
        )}
      </section>

      <div className="adm-end">
        {open?.kind === "removeClient" ? (
          <Confirm
            question={blocked ?? clientDeleteQuestion(client.name)}
            confirmLabel="고객사 지우기"
            busy={busy}
            error={error}
            onConfirm={blocked ? undefined : () => void removeClient()}
            onCancel={() => show(null)}
          />
        ) : (
          <button type="button" className="tlink" onClick={() => show({ kind: "removeClient" })}>
            고객사 지우기
          </button>
        )}
      </div>
    </AdminPage>
  );
}
