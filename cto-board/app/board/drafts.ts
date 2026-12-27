// 보내기 전에 적은 글. 이 브라우저에만 남는다(localStorage). 저장을 막은 브라우저에서는 그냥 잊는다.
const KEY = "cto-board-draft";

function all(): Record<string, { note?: unknown }> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function readDraft(id: string): string {
  const note = all()[id]?.note;
  return typeof note === "string" ? note : "";
}
/** 빈 글이면 자리를 비운다. */
export function saveDraft(id: string, note: string) {
  const v = all();
  if (note) v[id] = { note };
  else delete v[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 저장을 막은 브라우저 */
  }
}
