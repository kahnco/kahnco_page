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
