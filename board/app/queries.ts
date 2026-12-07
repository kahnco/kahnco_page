import { collection, query, where, type Firestore, type Query } from "firebase/firestore/lite";
import { COLLECTIONS, emailKey } from "../model";

/** 목록 질의의 조건 하나. */
export interface ListConstraint {
  field: "memberEmails" | "clientId";
  op: "array-contains" | "==";
  value: string;
}

/**
 * 「내 프로젝트」 목록 질의의 조건.
 * 규칙은 두 조건이 모두 있어야 목록을 내어 준다:
 *   1) memberEmails 에 내 이메일(소문자)이 들어 있다
 *   2) clientId 가 내 고객사다
 * 하나라도 빠지면 서버가 거절하므로, 값이 비어 있으면 질의를 만들지 않고 멈춘다.
 * 이메일은 언제나 emailKey 로 다듬어 보낸다. 규칙은 소문자로만 견준다.
 */
export function projectListConstraints(email: string, clientId: string): [ListConstraint, ListConstraint] {
  if (typeof email !== "string" || email.trim() === "") {
    throw new Error("목록 질의: 로그인한 사람의 이메일이 없습니다.");
  }
  if (typeof clientId !== "string" || clientId.trim() === "") {
    throw new Error("목록 질의: 고객사 번호가 없습니다.");
  }
  return [
    { field: "memberEmails", op: "array-contains", value: emailKey(email) },
    { field: "clientId", op: "==", value: clientId },
  ];
}

/** 조건 두 개를 단 실제 질의. 목록은 이 함수로만 묻는다. */
export function projectListQuery(db: Firestore, email: string, clientId: string): Query {
  const constraints = projectListConstraints(email, clientId);
  return query(
    collection(db, COLLECTIONS.projects),
    ...constraints.map((c) => where(c.field, c.op, c.value)),
  );
}

/**
 * 관리 화면의 「이 고객사의 사람들」 · 「이 고객사의 프로젝트들」 질의의 조건.
 * 관리자만 통과하는 질의다(규칙). 고객사 번호가 비면 조건 없는 목록이 되므로 질의를 만들지 않고 멈춘다.
 */
export function clientScopeConstraint(clientId: string): ListConstraint {
  if (typeof clientId !== "string" || clientId.trim() === "") {
    throw new Error("관리 질의: 고객사 번호가 없습니다.");
  }
  return { field: "clientId", op: "==", value: clientId };
}

function clientScoped(db: Firestore, name: string, clientId: string): Query {
  const c = clientScopeConstraint(clientId);
  return query(collection(db, name), where(c.field, c.op, c.value));
}

/** 그 고객사에 등록된 사람들. */
export function peopleOfClientQuery(db: Firestore, clientId: string): Query {
  return clientScoped(db, COLLECTIONS.people, clientId);
}

/** 그 고객사의 프로젝트들. */
export function projectsOfClientQuery(db: Firestore, clientId: string): Query {
  return clientScoped(db, COLLECTIONS.projects, clientId);
}
