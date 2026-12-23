import type { ProjectView } from "./data";

/** 「6주 가운데 3주차」 */
export function weekLine(week: number, weeksTotal: number): string {
  return `${weeksTotal}주 가운데 ${week}주차`;
}

const seoulDay = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
});

/** 「10월 23일」. 날짜는 서울 기준. */
export function monthDay(date: Date): string {
  const parts = seoulDay.formatToParts(date);
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${month}월 ${day}일`;
}

/** 진행 중인 것이 위, 끝난 것이 아래. 같은 묶음 안에서는 최근에 바뀐 것이 위. */
export function sortProjects(projects: ProjectView[]): ProjectView[] {
  return [...projects].sort((a, b) => {
    const rank = (p: ProjectView) => (p.state === "끝남" ? 1 : 0);
    return rank(a) - rank(b) || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, "ko");
  });
}

/** 목록 제목 아래 줄. 「모퉁이빵집 · 2개」 */
export function listSummary(clientName: string | undefined, count: number): string {
  return clientName ? `${clientName} · ${count}개` : `프로젝트 ${count}개`;
}

const seoulWeekday = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", weekday: "short" });

/** 「11월 20일(금)」. 날짜는 서울 기준. */
export function monthDayWeek(date: Date): string {
  return `${monthDay(date)}(${seoulWeekday.format(date)})`;
}

/** 「2026-12-24」. 서울의 오늘. */
export function seoulDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** 「A안으로」「보기로」. 앞말의 끝소리에 맞춘다. 한글로 끝나지 않으면 「이대로」. */
export function toward(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return "이대로";
  const tail = code % 28;
  return `${word}${tail === 0 || tail === 8 ? "로" : "으로"}`;
}
