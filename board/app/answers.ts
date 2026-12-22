// 답을 다루는 계산. 화면 · 서버와 떨어져 있어 단위 시험으로 본다.
// 답은 고치거나 지울 수 없다. 답을 바꾸면 새 답이 하나 더 쌓이고,
// 질문마다 가장 나중 답이 「지금의 답」이며 예전 답은 기록에 그대로 남는다.

import { ANSWER_LIMITS } from "../model";

export interface AnswerView {
  id: string;
  itemId: string;
  /** 고른 선택지의 이름. 고르지 않았으면 빈 글자. */
  choice: string;
  memo: string;
  byName: string;
  byEmail: string;
  /** 서버가 적은 시각(밀리초). 이 화면에서 방금 보낸 답은 화면의 시각. */
  at: number;
  /** 이 화면에서 방금 보낸 답. 기록에 「방금」으로 보인다. */
  fresh?: boolean;
}

/** 계산에 필요한 만큼의 항목. */
export interface AskLike {
  id: string;
  kind: string;
  title: string;
  short?: string;
  closed?: boolean;
}

/** 지금 답을 받고 있는 질문들(끝낸 질문 제외), 놓인 순서 그대로. */
export function openQuestions<T extends AskLike>(items: readonly T[]): T[] {
  return items.filter((it) => it.kind === "ask" && it.closed !== true);
}

/** 질문마다 가장 나중 답. 시각이 같으면 목록에서 뒤에 있는 것이 나중이다. */
export function currentAnswers(answers: readonly AnswerView[]): Record<string, AnswerView> {
  const latest: Record<string, AnswerView> = {};
  for (const a of answers) {
    const seen = latest[a.itemId];
    if (!seen || a.at >= seen.at) latest[a.itemId] = a;
  }
  return latest;
}

/** 아직 아무도 답하지 않은 질문의 수. 「결정해 주실 사항 N건」의 N. */
export function unansweredCount(items: readonly AskLike[], answers: readonly AnswerView[]): number {
  const answered = new Set(answers.map((a) => a.itemId));
  return openQuestions(items).filter((q) => !answered.has(q.id)).length;
}

/**
 * 목록의 건수를 다시 세어야 하는 프로젝트인가.
 * 프로젝트 문서의 askOpen 은 판을 올릴 때 센 값이다. 그 뒤로 답이 오면 줄기만 한다(답은 지워지지 않고, 질문은 판을 올릴 때만 늘어난다).
 * 그래서 askOpen 이 0 이거나 끝난 프로젝트는 다시 셀 것이 없다. 읽는 문서를 그만큼 아낀다.
 */
export function needsRecount(project: { state: string; askOpen: number }): boolean {
  return project.state !== "끝남" && project.askOpen > 0;
}

/** 선택지 없이 메모만 보낸 답을 기록 · 확인 화면에 적는 글자. */
export const MEMO_ONLY = "선택지 대신 메모로 답함";

/** 선택지가 있는 모든 질문의 맨 끝에 화면이 붙이는 선택지. 답에는 이 이름이 choice 로, 직접 적은 글이 memo 로 남는다. */
export const OTHER = "다른 의견";

/** 「다른 의견」과 하는 일이 같은 선택지의 이름. 「기타」 뒤에 덧붙인 말(「기타(직접 입력)」, 「기타 · 메모」)까지만 본다. */
const SAME_AS_OTHER = /^(다른 의견|직접 입력|기타(\s*[(·:,].*)?)$/;

/** 화면에 그릴 선택지. 판에 적힌 「기타」 같은 것은 빼고, 그 자리는 화면이 붙이는 「다른 의견」이 맡는다. */
export function ownOptions<T extends { label: string }>(options: readonly T[]): T[] {
  return options.filter((o) => !SAME_AS_OTHER.test(o.label.trim()));
}

/** 기록의 한 줄. 「30분 간격 · 메모: 주말에는 1시간 간격」, 「다른 의견: …」, 메모만 보냈으면 「메모: …」. */
export function answerLine(a: Pick<AnswerView, "choice" | "memo">): string {
  if (a.choice === OTHER && a.memo) return `${OTHER}: ${a.memo}`;
  if (!a.choice) return a.memo ? `메모: ${a.memo}` : MEMO_ONLY;
  return a.memo ? `${a.choice} · 메모: ${a.memo}` : a.choice;
}

export interface RecordLine {
  id: string;
  /** 질문의 짧은 이름. 질문이 판에서 사라졌으면 빈 글자. */
  label: string;
  text: string;
  byName: string;
  at: number;
  fresh: boolean;
}

/** 「정한 것 기록」의 줄. 답 전부를 나중 것부터. 바뀌기 전의 답도 빠지지 않는다. */
export function recordLines(items: readonly AskLike[], answers: readonly AnswerView[]): RecordLine[] {
  const names = new Map(items.filter((it) => it.kind === "ask").map((it) => [it.id, it.short || it.title]));
  return answers
    .map((a, i) => ({ a, i }))
    .sort((x, y) => y.a.at - x.a.at || y.i - x.i)
    .map(({ a }) => ({
      id: a.id,
      label: names.get(a.itemId) ?? "",
      text: answerLine(a),
      byName: a.byName,
      at: a.at,
      fresh: a.fresh === true,
    }));
}

export type DraftProblem = "empty" | "long";

/** 보내기 전에 보는 것. 선택지나 메모 가운데 하나는 있어야 하고, 길이 한도 안(규칙과 같다). 「다른 의견」은 글도 있어야 한다(화면만 본다). */
export function draftProblem(choice: string, memo: string): DraftProblem | null {
  if ((choice === "" || choice === OTHER) && memo.trim() === "") return "empty";
  if (choice.length > ANSWER_LIMITS.choice || memo.trim().length > ANSWER_LIMITS.memo) return "long";
  return null;
}

/** 이 화면에서 방금 보낸 답의 시각. 이미 받은 어떤 답보다도 나중이어야 「지금의 답」이 된다. */
export function freshAt(answers: readonly AnswerView[], now: number): number {
  return answers.reduce((m, a) => Math.max(m, a.at + 1), now);
}
