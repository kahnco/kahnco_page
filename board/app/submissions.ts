import { looksSecret, SUBMIT_LIMITS, UPLOAD_KEY, type SubmitField } from "../model";

// 고객이 「진행해 주실 절차」의 단계에서 바로 보내는 글 · 「다 했습니다」. 여기는 계산만 한다(보내고 읽는 것은 sendSubmission.ts).
// 한도는 규칙(firestore.rules)과 같다. 화면이 먼저 걸러, 규칙에 거절되기 전에 쉬운 말로 알린다.

export type TextField = Extract<SubmitField, { kind: "text" }>;

/** 입력칸 아래에 늘 붙는 안내. */
export const NO_SECRET_TEXT = "비밀번호나 카드 번호는 적지 마세요. 계좌 · 주민번호 · 인증 코드도 받지 않습니다.";

export type TextProblem = "empty" | "long" | "duns" | "email" | "card" | "password";

/** 받으면 안 되는 것이 들었는가. 문제가 없으면 null. 메모에도 쓴다. */
export function checkFree(text: string): "long" | "card" | "password" | null {
  return looksSecret(text) ?? (text.length > SUBMIT_LIMITS.value ? "long" : null);
}

/** 글 칸에 적은 것을 보낼 모양으로. D-U-N-S 는 띄어쓰기 · 붙임표를 빼고 9자리 숫자로, 이메일은 소문자로. */
export function checkText(field: TextField, raw: string): { value: string } | { problem: TextProblem } {
  const text = raw.trim();
  if (text === "") return { problem: "empty" };
  const free = checkFree(text);
  if (free) return { problem: free };
  if (field.format === "duns") {
    const digits = text.replace(/[\s-]/g, "");
    return /^[0-9]{9}$/.test(digits) ? { value: digits } : { problem: "duns" };
  }
  if (field.format === "email") {
    return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(text) ? { value: text.toLowerCase() } : { problem: "email" };
  }
  return { value: text };
}

/** 문제를 고객에게 알리는 한 줄. */
export function textProblem(label: string, problem: TextProblem | "failed"): string {
  switch (problem) {
    case "empty":
      return `${label} 칸이 비어 있습니다.`;
    case "long":
      return `${SUBMIT_LIMITS.value}자까지 적으실 수 있습니다.`;
    case "duns":
      return "D-U-N-S 번호는 숫자 9자리입니다. 예: 123456789";
    case "email":
      return "이메일 주소 모양이 아닙니다. 예: name@company.com";
    case "card":
      return "카드 번호 · 계좌 · 주민번호처럼 보이는 긴 숫자는 보낼 수 없습니다. 이런 정보는 받지 않습니다.";
    case "password":
      return "비밀번호는 여기에 적지 마세요. 비밀번호는 받지 않습니다.";
    case "failed":
      return "보내지 못했습니다. 잠시 뒤에 다시 해 주세요.";
  }
}

export interface SubmissionView {
  id: string;
  stepKey: string;
  kind: "text" | "done";
  value: string;
  note: string;
  byName: string;
  byEmail: string;
  /** 보낸 시각(밀리초). 서버 시각을 아직 모르면 화면의 시각. */
  at: number;
}

/** 문서 하나를 화면이 쓰는 모양으로. 모양이 다르면 null. */
export function toSubmission(id: string, v: Record<string, unknown>, at: number): SubmissionView | null {
  const { stepKey, kind, value, note } = v;
  if (typeof stepKey !== "string" || !UPLOAD_KEY.test(stepKey)) return null;
  if (kind !== "text" && kind !== "done") return null;
  if (typeof value !== "string" || (kind === "text" && value === "")) return null;
  return {
    id,
    stepKey,
    kind,
    value,
    note: typeof note === "string" ? note : "",
    byName: typeof v.byName === "string" ? v.byName : "",
    byEmail: typeof v.byEmail === "string" ? v.byEmail : "",
    at,
  };
}

/** 칸마다 모은다. 새로 보낸 것이 위로. */
export function submissionsByKey(list: readonly SubmissionView[]): Record<string, SubmissionView[]> {
  const out: Record<string, SubmissionView[]> = {};
  for (const s of [...list].sort((a, b) => b.at - a.at)) (out[s.stepKey] ??= []).push(s);
  return out;
}

/** 「보내 주신 내용」 한 줄의 앞부분: 칸 이름과 값. */
export function sentLabel(field: SubmitField | undefined, s: SubmissionView): string {
  if (s.kind === "done") return [field?.label ?? "다 했습니다", s.note].filter(Boolean).join(" · ");
  return `${field?.label ?? "보낸 글"} · ${s.value}`;
}
