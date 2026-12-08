// 지우기 전에 화면이 묻는 문장. 무엇이 함께 사라지는지를 숫자로 적는다.
// 실제로 막는 것은 규칙(firestore.rules)이고, 여기는 사장님이 읽을 말을 만든다.

/** 프로젝트 아래에 든 것의 수. */
export interface ProjectContents {
  items: number;
  media: number;
  answers: number;
}

/** 프로젝트를 지우기 전에 묻는 문장. 함께 지워지는 것과 접근이 끊기는 사람 수를 적는다. */
export function projectDeleteQuestion(title: string, contents: ProjectContents, members: number): string {
  const parts = [
    contents.items > 0 ? `항목 ${contents.items}개` : "",
    contents.media > 0 ? `그림과 영상 ${contents.media}개` : "",
    contents.answers > 0 ? `답 ${contents.answers}건` : "",
  ].filter(Boolean);
  const what = parts.length > 0 ? `${parts.join(" · ")}${contents.answers > 0 ? "이" : "가"} 함께 지워집니다.` : "아직 올린 내용이 없는 프로젝트입니다.";
  const who = members > 0 ? ` 볼 수 있는 사람 ${members}명은 바로 볼 수 없게 됩니다.` : "";
  return `「${title}」 프로젝트를 지울까요? ${what}${who} 지우면 화면에서는 되돌릴 수 없습니다.`;
}

/** 지운 프로젝트가 어떻게 되는지 한 줄. 화면에서는 바로 사라지고, 서버의 것은 정리할 때 지워진다. */
export const PROJECT_DELETE_NOTE = "지운 프로젝트는 고객 화면과 관리 화면에서 바로 사라집니다. 서버에 남은 파일과 기록은 정리 작업 때 완전히 지워집니다.";

/** 사람을 지우기 전에 묻는 문장. projects 는 그 사람이 배정된 프로젝트의 수. */
export function personDeleteQuestion(name: string, projects: number): string {
  const from = projects > 0 ? `배정된 프로젝트 ${projects}개에서도 빠지고, ` : "";
  return `${name} 님을 지울까요? ${from}이 이메일로는 바로 아무것도 볼 수 없게 됩니다. 이미 보낸 답은 기록에 남습니다. 다시 보게 하려면 사람을 새로 추가해 배정해야 합니다.`;
}

/** 고객사를 지우기 전에 묻는 문장(프로젝트도 사람도 없을 때). */
export function clientDeleteQuestion(name: string): string {
  return `「${name}」 고객사를 지울까요? 남아 있는 프로젝트와 사람이 없습니다. 지우면 되돌릴 수 없습니다.`;
}

/** 프로젝트나 사람이 남아 있어 고객사를 지울 수 없을 때의 문장. 둘 다 없으면 null(지울 수 있다). */
export function clientDeleteBlocked(projects: number, people: number): string | null {
  if (projects === 0 && people === 0) return null;
  const left = [projects > 0 ? `프로젝트 ${projects}개` : "", people > 0 ? `사람 ${people}명` : ""].filter(Boolean).join("와 ");
  const first = [projects > 0 ? "프로젝트" : "", people > 0 ? "사람" : ""].filter(Boolean).join("와 ");
  const particle = people > 0 ? "이" : "가";
  return `${left}${particle} 남아 있어 지울 수 없습니다. 먼저 ${first}${people > 0 ? "을" : "를"} 지워 주세요.`;
}

/** 지우려는 순간 서버에서 다시 읽어 보니 고객사가 비어 있지 않았다. */
export class ClientNotEmpty extends Error {
  readonly projects: number;
  readonly people: number;
  constructor(projects: number, people: number) {
    super(clientDeleteBlocked(projects, people) ?? "");
    this.name = "ClientNotEmpty";
    this.projects = projects;
    this.people = people;
  }
}
