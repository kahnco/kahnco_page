import { addDoc, collection, getDocs, serverTimestamp } from "firebase/firestore/lite";
import { COLLECTIONS, SUBCOLLECTIONS } from "../model";
import { db } from "./firebase";
import { toSubmission, type SubmissionView } from "./submissions";

// 고객이 절차 단계에서 글 · 「다 했습니다」를 보내고, 같은 프로젝트의 사람과 관리자가 읽는 길.

const millis = (value: unknown): number =>
  value && typeof (value as { toMillis?: unknown }).toMillis === "function" ? (value as { toMillis: () => number }).toMillis() : 0;

/** 그 프로젝트에 온 글 · 다 했습니다 전부. */
export async function loadSubmissions(projectId: string): Promise<SubmissionView[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.submissions));
  return snap.docs.flatMap((d) => {
    const v = d.data();
    const s = toSubmission(d.id, v, millis(v.at));
    return s ? [s] : [];
  });
}

/** 하나를 보낸다. 끝나면 화면에 바로 끼워 넣을 것을 돌려준다. */
export async function sendSubmission(
  projectId: string,
  draft: { stepKey: string; kind: "text" | "done"; value: string; note: string },
  by: { uid: string; email: string; name: string },
): Promise<SubmissionView> {
  const made = await addDoc(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.submissions), {
    ...draft,
    byUid: by.uid,
    byEmail: by.email,
    byName: by.name,
    at: serverTimestamp(),
  });
  return { id: made.id, ...draft, byName: by.name, byEmail: by.email, at: Date.now() };
}
