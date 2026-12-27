import { useRef, type RefObject } from "react";

interface SayProps {
  placeholder: string; value: string; sending: boolean; input: RefObject<HTMLInputElement>;
  onChange: (text: string) => void;
  onSend: (text: string) => void;
}

/** 한마디 한 줄. 글자를 적어야 「보내기」가 나온다. 보내는 동안에도 적은 글은 그대로 보인다. */
export function Say({ placeholder, value, sending, input, onChange, onSend }: SayProps) {
  const composing = useRef(false);
  return (
    <form className="say" onSubmit={(e) => { e.preventDefault(); if (value.trim() && !composing.current) onSend(value.trim()); }}>
      <input ref={input} type="text" placeholder={placeholder} aria-label={placeholder} enterKeyHint="send" autoComplete="off" readOnly={sending} value={value}
        onChange={(e) => onChange(e.target.value)}
        // 한글을 조합하는 중의 Enter 는 글자를 마치는 것이지 보내는 것이 아니다.
        onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} />
      {value.trim() && <button type="submit" aria-disabled={sending || undefined}>보내기</button>}
    </form>
  );
}
