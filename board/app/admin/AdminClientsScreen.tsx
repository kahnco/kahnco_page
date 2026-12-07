import { useState } from "react";
import { Link } from "react-router-dom";
import { Field } from "../components/Field";
import { LIMITS } from "../../model";
import { AdminForm } from "./AdminForm";
import { AdminPage } from "./AdminPage";
import { createClient, listClients, saveErrorMessage } from "./data";
import { useLoad } from "./useLoad";
import { checkClientName } from "./validate";

interface AdminScreenProps {
  email: string;
  onRetry: () => void;
}

/** 관리의 첫 화면. 고객사 목록과 「고객사 추가」 하나. */
export function AdminClientsScreen({ email, onRetry }: AdminScreenProps) {
  const { state, reload } = useLoad(listClients, "clients");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setAdding(false);
    setName("");
    setError(null);
  }

  async function add() {
    const checked = checkClientName(name);
    if (!checked.ok) return setError(checked.error);
    setBusy(true);
    try {
      await createClient(checked.value);
      close();
      reload();
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (state.step !== "ready") return <AdminPage email={email} failed={state.step === "failed"} onRetry={onRetry} />;
  const clients = state.data;

  return (
    <AdminPage title="고객사" email={email} onRetry={onRetry}>
      <p className="say tnum">{clients.length > 0 ? `${clients.length}곳` : "아직 고객사가 없습니다. 먼저 고객사를 추가해 주세요."}</p>
      {adding ? (
        <AdminForm legend="고객사 추가" submitLabel="추가" busy={busy} error={error} errorId="client-err" onSubmit={add} onCancel={close}>
          <Field
            id="client-name"
            label="고객사 이름"
            type="text"
            autoComplete="off"
            maxLength={LIMITS.clientName}
            describedBy="client-err"
            value={name}
            onChange={(v) => {
              setName(v);
              setError(null);
            }}
          />
        </AdminForm>
      ) : (
        <button type="button" className="btn auto adm-top" onClick={() => setAdding(true)}>
          고객사 추가
        </button>
      )}
      {clients.length > 0 && (
        <ul className="adm-list" aria-label="고객사 목록">
          {clients.map((c) => (
            <li key={c.id}>
              <Link className="adm-row" to={`/admin/c/${c.id}`}>
                <span className="nm">{c.name}</span>
                <span className="go" aria-hidden="true">
                  &rsaquo;
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
