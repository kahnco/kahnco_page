import { collection, query, where, type Firestore, type Query } from "firebase/firestore/lite";
import { COLLECTIONS } from "../model";

/** 목록 질의의 조건 하나. */
export interface ListConstraint {
  field: "memberUids" | "clientId";
  op: "array-contains" | "==";
  value: string;
}

/**
 * 「내 프로젝트」 목록 질의의 조건.
 * 규칙은 두 조건이 모두 있어야 목록을 내어 준다:
 *   1) memberUids 에 내 고유 번호가 들어 있다
 *   2) clientId 가 내 고객사다
 * 하나라도 빠지면 서버가 거절하므로, 값이 비어 있으면 질의를 만들지 않고 멈춘다.
 */
export function projectListConstraints(uid: string, clientId: string): [ListConstraint, ListConstraint] {
  if (typeof uid !== "string" || uid.trim() === "") {
    throw new Error("목록 질의: 로그인한 사람의 고유 번호가 없습니다.");
  }
  if (typeof clientId !== "string" || clientId.trim() === "") {
    throw new Error("목록 질의: 고객사 번호가 없습니다.");
  }
  return [
    { field: "memberUids", op: "array-contains", value: uid },
    { field: "clientId", op: "==", value: clientId },
  ];
}

/** 조건 두 개를 단 실제 질의. 목록은 이 함수로만 묻는다. */
export function projectListQuery(db: Firestore, uid: string, clientId: string): Query {
  const constraints = projectListConstraints(uid, clientId);
  return query(
    collection(db, COLLECTIONS.projects),
    ...constraints.map((c) => where(c.field, c.op, c.value)),
  );
}
