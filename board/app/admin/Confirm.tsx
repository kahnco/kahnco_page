interface ConfirmProps {
  /** 무엇을 하려는지와 그 결과 한 문장. */
  question: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 되돌리기 번거로운 일을 하기 전에 그 줄 아래에서 한 번 묻는다. 창을 띄우지 않는다. */
export function Confirm({ question, confirmLabel, busy, error, onConfirm, onCancel }: ConfirmProps) {
  return (
    <div className="adm-confirm" role="group" aria-label={confirmLabel}>
      <p>{question}</p>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className="adm-actions">
        <button type="button" className="btn2 danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </button>
        <button type="button" className="btn2" onClick={onCancel} disabled={busy}>
          취소
        </button>
      </div>
    </div>
  );
}
