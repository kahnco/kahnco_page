import { emailKey, isUsableEmailKey, LIMITS } from "../../model";

// 관리 화면의 양식이 받는 값을 다듬고 확인한다. 같은 확인을 규칙(firestore.rules)이 한 번 더 한다.
// 여기서 걸러 주는 것은 「무엇이 틀렸는지」를 화면의 말로 알려 주기 위해서다.

export type Checked = { ok: true; value: string } | { ok: false; error: string };

function named(raw: string, max: number, empty: string): Checked {
  const value = raw.trim().replace(/\s+/g, " ");
  if (value === "") return { ok: false, error: empty };
  if (value.length > max) return { ok: false, error: `${max}자까지 입력할 수 있습니다.` };
  return { ok: true, value };
}

export const checkClientName = (raw: string) => named(raw, LIMITS.clientName, "고객사 이름을 입력해 주세요.");
export const checkProjectTitle = (raw: string) => named(raw, LIMITS.projectTitle, "프로젝트 이름을 입력해 주세요.");
export const checkPersonName = (raw: string) => named(raw, LIMITS.personName, "이름을 입력해 주세요.");

/** 이메일을 문서 번호 모양(소문자)으로 다듬는다. */
export function checkEmail(raw: string): Checked {
  const value = emailKey(raw);
  if (value === "") return { ok: false, error: "이메일을 입력해 주세요." };
  if (!isUsableEmailKey(value) || value.length > LIMITS.email) {
    return { ok: false, error: "이메일 주소를 확인해 주세요." };
  }
  return { ok: true, value };
}

export interface KnownPerson {
  email: string;
  clientId: string;
  clientName?: string;
}

/** 한 사람은 한 고객사에만 속한다. 다른 고객사에 등록된 이메일일 때 화면에 보여 줄 문장. */
export function otherClientMessage(person: KnownPerson, doing: "배정" | "등록"): string {
  const where = person.clientName ? `다른 고객사(${person.clientName})` : "다른 고객사";
  return doing === "배정"
    ? `이 이메일은 이미 ${where}에 등록되어 있어 배정할 수 없습니다. 한 사람은 한 고객사에만 속합니다.`
    : `이 이메일은 이미 ${where}에 등록되어 있습니다. 한 사람은 한 고객사에만 속합니다.`;
}

export type AssignPlan =
  /** 이미 이 프로젝트를 보고 있다. */
  | { kind: "already" }
  /** 같은 고객사에 등록된 사람이다. 배정만 한다. */
  | { kind: "assign"; email: string }
  /** 처음 보는 이메일이다. 이 고객사의 사람으로 만들고 배정한다. */
  | { kind: "create"; email: string }
  /** 다른 고객사의 사람이다. 배정하지 않는다. */
  | { kind: "refuse"; message: string };

/**
 * 프로젝트에 이메일 하나를 배정하려 할 때 무엇을 할지 정한다.
 * existing 은 그 이메일의 사람 문서(없으면 null). 규칙도 같은 것을 확인하므로 여기서 놓쳐도 서버가 거절한다.
 */
export function planAssignment(
  email: string,
  existing: KnownPerson | null,
  project: { clientId: string; memberEmails: readonly string[] },
): AssignPlan {
  if (project.memberEmails.includes(email)) return { kind: "already" };
  if (!existing) return { kind: "create", email };
  if (existing.clientId !== project.clientId) return { kind: "refuse", message: otherClientMessage(existing, "배정") };
  return { kind: "assign", email };
}

/** 그 고객사의 사람 가운데 아직 이 프로젝트에 배정되지 않은 사람. 중지한 사람은 고르는 목록에서 뺀다. */
export function assignable<T extends { email: string; active: boolean }>(people: readonly T[], memberEmails: readonly string[]): T[] {
  return people.filter((p) => p.active && !memberEmails.includes(p.email));
}
