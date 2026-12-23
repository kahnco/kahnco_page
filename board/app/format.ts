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

/** 파일 크기. 482760 → 「471KB」, 3500000 → 「3.3MB」. */
export function fileSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb < 1024 ? `${kb}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

/** 영상 길이. 12 → 「0:12」, 75 → 「1:15」. */
export function clipLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const seoulTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** 「12월 24일 14:05」. 서울 기준. */
export function monthDayTime(date: Date): string {
  const parts = seoulTime.formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value;
  const m = parts.find((p) => p.type === "minute")?.value;
  return `${monthDay(date)} ${h}:${m}`;
}
