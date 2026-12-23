import type { ReactNode } from "react";
import { monthDay } from "../format";

interface SentNoteProps {
  at: number;
  byEmail: string;
  byName: string;
  /** 로그인한 사람의 이메일(소문자). 내가 보낸 것인지 가린다. */
  myEmail: string;
  children: ReactNode;
}

/** 이미 보낸 것 한 줄. 다시 보내는 칸 위에 놓여, 지금 무엇이 가 있는지 보인다. */
export function SentNote({ at, byEmail, byName, myEmail, children }: SentNoteProps) {
  const who = byEmail === myEmail || !byName ? "보내신 것" : `${byName} 님이 보낸 것`;
  return (
    <p className="got">
      {[at > 0 && monthDay(new Date(at)), who].filter(Boolean).join(" ")}: {children}
    </p>
  );
}
