import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Field } from "../components/Field";
import { LIMITS } from "../../model";
import { AdminForm } from "./AdminForm";
import { AdminPage } from "./AdminPage";
import { Confirm } from "./Confirm";
import {
  assignMember,
  createAndAssign,
  getClient,
  getPerson,
  getProject,
  listPeople,
  saveErrorMessage,
  unassignMember,
} from "./data";
import { PeopleTable } from "./PeopleTable";
import { useLoad } from "./useLoad";
import { assignable, checkEmail, checkPersonName, planAssignment } from "./validate";

interface AdminScreenProps {
  email: string;
  onRetry: () => void;
}

type Open = null | { kind: "assign" } | { kind: "unassign"; email: string };

/** 고르는 칸에서 「새 이메일로 추가」를 뜻하는 값. 이메일 모양이 아니라서 실제 이메일과 겹치지 않는다. */
const NEW = "new";

/** 프로젝트 하나: 볼 수 있는 사람의 목록, 배정과 배정 해제. */
export function AdminProjectScreen({ email, onRetry }: AdminScreenProps) {
  const { projectId = "" } = useParams();
  const { state, reload } = useLoad(async () => {
    const project = await getProject(projectId);
    if (!project) return null;
    const [client, people] = await Promise.all([getClient(project.clientId), listPeople(project.clientId)]);
    return { project, client: client ?? { id: project.clientId, name: "고객사" }, people };
  }, `project:${projectId}`);

  const [open, setOpen] = useState<Open>(null);
  const [pick, setPick] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function show(next: Open, firstPick = "") {
    setOpen(next);
    setPick(firstPick);
    setNewEmail("");
    setNewName("");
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
  const { project, client, people } = state.data;
  const choices = assignable(people, project.memberEmails);
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const lines = project.memberEmails.map((e) => ({ email: e, person: byEmail.get(e) ?? null }));

  async function assign() {
    if (pick !== NEW) {
      if (!pick) return setError("배정할 사람을 골라 주세요.");
      return run(() => assignMember(project.id, pick));
    }
    const mail = checkEmail(newEmail);
    if (!mail.ok) return setError(mail.error);
    setBusy(true);
    try {
      // 그 이메일이 이미 등록되어 있는지 먼저 본다. 다른 고객사의 사람이면 배정하지 않는다(규칙도 거절한다).
      const plan = planAssignment(mail.value, await getPerson(mail.value), project);
      if (plan.kind === "refuse") return setError(plan.message);
      if (plan.kind === "already") return setError("이미 이 프로젝트에 배정된 이메일입니다.");
      if (plan.kind === "assign") {
        await assignMember(project.id, plan.email);
      } else {
        const name = checkPersonName(newName);
        if (!name.ok) return setError(name.error);
        await createAndAssign(project.id, plan.email, name.value, client);
      }
      show(null);
      reload();
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminPage
      crumbs={[{ label: "고객사", to: "/admin" }, { label: client.name, to: `/admin/c/${client.id}` }, { label: project.title }]}
      title={project.title}
      email={email}
      onRetry={onRetry}
    >
      <p className="say">
        {project.state}
        <Link className="lk adm-view" to={`/p/${project.id}`}>
          고객 화면 보기
        </Link>
      </p>

      <section className="adm-sec" aria-labelledby="sec-members">
        <div className="adm-sec-h">
          <h2 id="sec-members">볼 수 있는 사람</h2>
          {open?.kind !== "assign" && (
            <button type="button" className="btn auto" onClick={() => show({ kind: "assign" }, choices[0]?.email ?? NEW)}>
              사람 배정
            </button>
          )}
        </div>
        {open?.kind === "assign" && (
          <AdminForm legend="사람 배정" submitLabel="배정" busy={busy} error={error} errorId="assign-err" onSubmit={() => void assign()} onCancel={() => show(null)}>
            <div className="field">
              <label htmlFor="assign-pick">배정할 사람</label>
              <select
                id="assign-pick"
                value={pick}
                aria-describedby="assign-err"
                onChange={(e) => {
                  setPick(e.target.value);
                  setError(null);
                }}
              >
                {choices.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.name} ({p.email})
                  </option>
                ))}
                <option value={NEW}>새 이메일로 추가</option>
              </select>
            </div>
            {pick === NEW && (
              <>
                <Field
                  id="assign-email"
                  label="이메일"
                  type="email"
                  autoComplete="off"
                  placeholder="name@example.com"
                  maxLength={LIMITS.email}
                  describedBy="assign-err"
                  hint={`${client.name}의 사람으로 등록하고 이 프로젝트에 배정합니다.`}
                  value={newEmail}
                  onChange={(v) => {
                    setNewEmail(v);
                    setError(null);
                  }}
                />
                <Field
                  id="assign-name"
                  label="이름"
                  type="text"
                  autoComplete="off"
                  maxLength={LIMITS.personName}
                  describedBy="assign-err"
                  value={newName}
                  onChange={(v) => {
                    setNewName(v);
                    setError(null);
                  }}
                />
              </>
            )}
          </AdminForm>
        )}
        {lines.length === 0 ? (
          <p className="adm-empty">아직 배정된 사람이 없습니다.</p>
        ) : (
          <PeopleTable
            caption={`${project.title}을 볼 수 있는 사람`}
            lines={lines}
            action={(line) => (
              <button type="button" className="tlink" onClick={() => show({ kind: "unassign", email: line.email })}>
                배정 해제
              </button>
            )}
            below={(line) =>
              open?.kind === "unassign" && open.email === line.email ? (
                <Confirm
                  question={`${line.person?.name ?? line.email} 님의 배정을 해제할까요? 이 프로젝트를 바로 볼 수 없게 됩니다.`}
                  confirmLabel="배정 해제"
                  busy={busy}
                  error={error}
                  onConfirm={() => void run(() => unassignMember(project.id, line.email))}
                  onCancel={() => show(null)}
                />
              ) : null
            }
          />
        )}
        <p className="adm-note">배정한 이메일로 가입하고 이메일 인증을 마치면 바로 보입니다.</p>
      </section>
    </AdminPage>
  );
}
