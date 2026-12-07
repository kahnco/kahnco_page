import { useState, type Ref } from "react";

interface FieldProps {
  id: string;
  label: string;
  type: "email" | "password" | "text";
  value: string;
  onChange: (value: string) => void;
  /** 비밀번호 관리 프로그램이 알아보는 값: username / current-password / new-password */
  autoComplete: string;
  placeholder?: string;
  /** 칸 아래 작은 안내. */
  hint?: string;
  /** 칸 아래 오류. 있으면 안내 대신 보인다. */
  error?: string | null;
  /** 양식 전체의 오류 문장이 놓인 곳의 id. */
  describedBy?: string;
  readOnly?: boolean;
  maxLength?: number;
  inputRef?: Ref<HTMLInputElement>;
}

/** 이름표가 위에 있는 입력 칸. 비밀번호 칸에는 「보기」/「가리기」가 붙는다. */
export function Field({
  id,
  label,
  type,
  value,
  onChange,
  autoComplete,
  placeholder,
  hint,
  error,
  describedBy,
  readOnly,
  maxLength,
  inputRef,
}: FieldProps) {
  const [show, setShow] = useState(false);
  const password = type === "password";
  const noteId = `${id}-note`;
  const described = [error || hint ? noteId : null, describedBy].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={password ? "field-in has-peek" : "field-in"}>
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={password ? (show ? "text" : "password") : type}
          inputMode={type === "email" ? "email" : undefined}
          maxLength={maxLength}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={placeholder}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {password && (
          <button
            type="button"
            className="peek"
            aria-label={show ? `${label} 가리기` : `${label} 보기`}
            aria-pressed={show}
            onClick={() => setShow((v) => !v)}
          >
            {show ? "가리기" : "보기"}
          </button>
        )}
      </div>
      {error ? (
        <p className="err" id={noteId} role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p className="hint" id={noteId}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
