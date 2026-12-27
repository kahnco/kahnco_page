// 이 기기가 기억하는 본 시각. 자료(cto_seen)에 적지 못해도(규칙이 아직 없거나 연결이 끊김) 여기에는 남는다.
const KEY = "cto-board-looked";

export function readSeen(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter((e): e is [string, number] => typeof e[1] === "number"));
  } catch {
    return {};
  }
}
export function saveSeen(v: Record<string, number>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 저장을 막은 브라우저 */
  }
}
/** 둘 가운데 늦은 쪽. */
export function laterOf(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [id, at] of Object.entries(b)) out[id] = Math.max(out[id] ?? 0, at);
  return out;
}
