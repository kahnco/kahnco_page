// 보내기 전에 고른 것 · 적은 글. 이 브라우저에만 남는다(localStorage). 저장을 막은 브라우저에서는 그냥 잊는다.
export interface Draft { choice: string; note: string }
export const OTHER = "다른 의견";
const KEY = "cto-board-draft";

function all(): Record<string, Partial<Draft>> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function keep(v: Record<string, Partial<Draft>>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 저장을 막은 브라우저 */
  }
}
export function readDraft(id: string): Draft {
  const d = all()[id];
  return { choice: typeof d?.choice === "string" ? d.choice : "", note: typeof d?.note === "string" ? d.note : "" };
}
export const saveDraft = (id: string, d: Draft) => keep({ ...all(), [id]: d });
export function clearDraft(id: string) {
  const v = all();
  delete v[id];
  keep(v);
}
