interface ConfirmProps {
  /** 무엇을 하려는지와 그 결과 한 문장. */
  question: string;
  /** 문장 아래에 흐리게 덧붙이는 한 줄(없어도 된다). */
  note?: string;
  /** 이 묶음의 이름이자 하는 버튼의 글자. */
  confirmLabel: string;
  busy: boolean;
  /** 아직 할 수 없다(무엇이 지워지는지 세는 중). 하는 버튼만 잠근다. 「취소」는 눌린다. */
  waiting?: boolean;
  error: string | null;
  /** 없으면 할 수 없는 일이다: 이유(question)만 보여 주고 「닫기」 하나만 둔다. */
  onConfirm?: () => void;
  onCancel: () => void;
}

/** 되돌리기 번거로운 일을 하기 전에 그 줄 아래에서 한 번 묻는다. 창을 띄우지 않는다. */
export function Confirm({ question, note, confirmLabel, busy, waiting, error, onConfirm, onCancel }: ConfirmProps) {
  return (
    <div className="adm-confirm" role="group" aria-label={confirmLabel}>
      <p>{question}</p>
      {note && <p className="adm-note">{note}</p>}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className="adm-actions">
        {onConfirm && (
          <button type="button" className="btn2 danger" onClick={onConfirm} disabled={busy || waiting}>
            {confirmLabel}
          </button>
        )}
        <button type="button" className="btn2" onClick={onCancel} disabled={busy}>
          {onConfirm ? "취소" : "닫기"}
        </button>
      </div>
    </div>
  );
}
