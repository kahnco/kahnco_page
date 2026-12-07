import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore/lite";
import { COLLECTIONS, emailKey, NEW_PROJECT_HEADLINE, type ProjectState } from "../../model";
import { db } from "../firebase";
import { peopleOfClientQuery, projectsOfClientQuery } from "../queries";

// 관리 화면이 읽고 쓰는 것. 전부 규칙(firestore.rules)의 관리자 조건을 거친다.
// 쓰는 모양은 규칙이 받는 모양 그대로다. 모양을 바꾸면 규칙 · 규칙 시험과 함께 바꾼다.

export interface ClientRow {
  id: string;
  name: string;
}

export interface PersonRow {
  email: string;
  name: string;
  clientId: string;
  clientName?: string;
  active: boolean;
}

export interface ProjectRow {
  id: string;
  clientId: string;
  title: string;
  state: ProjectState;
  memberEmails: string[];
}

/** 로그인한 이메일이 관리자 명단에 있는가. 규칙상 자기 이메일의 자리 하나만 물어볼 수 있다. */
export async function loadIsAdmin(email: string): Promise<boolean> {
  const key = emailKey(email);
  if (key === "") return false;
  return (await getDoc(doc(db, COLLECTIONS.admins, key))).exists();
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ko");

function toPerson(id: string, d: DocumentData): PersonRow {
  return {
    email: id,
    name: String(d.name ?? ""),
    clientId: String(d.clientId ?? ""),
    clientName: typeof d.clientName === "string" && d.clientName ? d.clientName : undefined,
    active: d.active === true,
  };
}

function toProject(id: string, d: DocumentData): ProjectRow {
  return {
    id,
    clientId: String(d.clientId ?? ""),
    title: String(d.title ?? ""),
    state: d.state === "끝남" ? "끝남" : "진행 중",
    memberEmails: Array.isArray(d.memberEmails) ? d.memberEmails.map(String) : [],
  };
}

export async function listClients(): Promise<ClientRow[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.clients));
  return snap.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? "") })).sort(byName);
}

export async function getClient(clientId: string): Promise<ClientRow | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.clients, clientId));
  return snap.exists() ? { id: snap.id, name: String(snap.data().name ?? "") } : null;
}

export async function listPeople(clientId: string): Promise<PersonRow[]> {
  const snap = await getDocs(peopleOfClientQuery(db, clientId));
  return snap.docs.map((d) => toPerson(d.id, d.data())).sort(byName);
}

export async function listProjects(clientId: string): Promise<ProjectRow[]> {
  const snap = await getDocs(projectsOfClientQuery(db, clientId));
  return snap.docs
    .map((d) => toProject(d.id, d.data()))
    .sort((a, b) => (a.state === b.state ? a.title.localeCompare(b.title, "ko") : a.state === "끝남" ? 1 : -1));
}

export async function getProject(projectId: string): Promise<ProjectRow | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.projects, projectId));
  return snap.exists() ? toProject(snap.id, snap.data()) : null;
}

/** 그 이메일의 사람 문서. 없으면 null. */
export async function getPerson(email: string): Promise<PersonRow | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.people, email));
  return snap.exists() ? toPerson(snap.id, snap.data()) : null;
}

export async function createClient(name: string): Promise<string> {
  const ref = await addDoc(collection(db, COLLECTIONS.clients), { name, active: true, createdAt: serverTimestamp() });
  return ref.id;
}

function personData(email: string, name: string, client: ClientRow) {
  return { email, name, clientId: client.id, clientName: client.name, active: true, createdAt: serverTimestamp() };
}

/** 사람을 그 고객사에 등록한다. 이미 있는 이메일이면 규칙이 거절한다(덮어쓰지 못한다). */
export async function createPerson(email: string, name: string, client: ClientRow): Promise<void> {
  await setDoc(doc(db, COLLECTIONS.people, email), personData(email, name, client));
}

/** 새 프로젝트. 번호는 SDK 가 지어 주는 무작위 20자, 볼 수 있는 사람은 빈 목록으로 시작한다. */
export async function createProject(title: string, clientId: string): Promise<string> {
  const ref = doc(collection(db, COLLECTIONS.projects));
  await setDoc(ref, {
    clientId,
    title,
    state: "진행 중",
    headline: NEW_PROJECT_HEADLINE,
    week: 0,
    weeksTotal: 0,
    askOpen: 0,
    updatedAt: serverTimestamp(),
    deliveredAt: null,
    memberEmails: [],
  });
  return ref.id;
}

/** 프로젝트에 한 명을 배정한다. 다른 고객사의 사람이면 규칙이 거절한다. */
export async function assignMember(projectId: string, email: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.projects, projectId), { memberEmails: arrayUnion(email) });
}

/** 새 사람을 만들고 같은 묶음에서 배정한다. 둘 다 되거나 둘 다 안 된다. */
export async function createAndAssign(projectId: string, email: string, name: string, client: ClientRow): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, COLLECTIONS.people, email), personData(email, name, client));
  batch.update(doc(db, COLLECTIONS.projects, projectId), { memberEmails: arrayUnion(email) });
  await batch.commit();
}

export async function unassignMember(projectId: string, email: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.projects, projectId), { memberEmails: arrayRemove(email) });
}

/** 사람을 중지하거나 다시 사용한다. 중지하면 그 사람의 모든 접근이 다음 요청부터 끊긴다. */
export async function setPersonActive(email: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.people, email), { active });
}

/** 저장에 실패했을 때 화면에 보여 줄 문장. */
export function saveErrorMessage(err: unknown): string {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  return code === "permission-denied"
    ? "저장할 수 없습니다. 권한이 없거나 허용되지 않는 변경입니다."
    : "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}
