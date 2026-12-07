import type { FormEvent, ReactNode } from "react";

interface AdminFormProps {
  /** 양식의 이름(화면 읽기 프로그램용)이자 위에 보이는 작은 제목. */
  legend: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  errorId: string;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/** 관리 화면의 작은 양식. 칸 몇 개, 채운 버튼 하나, 「취소」. */
export function AdminForm({ legend, submitLabel, busy, error, errorId, onSubmit, onCancel, children }: AdminFormProps) {
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!busy) onSubmit();
  }
  return (
    <form className="adm-form" noValidate onSubmit={submit} aria-label={legend}>
      <h3>{legend}</h3>
      {children}
      <p className="err form-err" id={errorId} role="alert" hidden={!error}>
        {error}
      </p>
      <div className="adm-actions">
        <button type="submit" className="btn auto" disabled={busy}>
          {submitLabel}
        </button>
        <button type="button" className="btn2" onClick={onCancel} disabled={busy}>
          취소
        </button>
      </div>
    </form>
  );
}
