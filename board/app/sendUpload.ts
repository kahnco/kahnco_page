import { addDoc, collection, getDocs, serverTimestamp } from "firebase/firestore/lite";
import { getBlob, ref, uploadBytesResumable } from "firebase/storage";
import { COLLECTIONS, SUBCOLLECTIONS, uploadFilePath } from "../model";
import { db, storage } from "./firebase";
import { attachmentHeader, cleanName, OCTET, storedName, toUpload, type UploadView } from "./uploads";

// 고객이 파일을 올리고, 같은 프로젝트의 사람과 관리자가 받는 길.
// 1) 파일을 Storage 의 그 단계 폴더에 올린다(종류는 언제나 octet-stream, 받기는 언제나 내려받기).
// 2) 다 올라가면 Firestore 에 정보(누가 · 언제 · 이름 · 크기 · 단계)를 하나 만든다. 목록은 이것으로 그린다.
// 2가 실패하면 파일만 남는다. 운영 스크립트(board:prod:uploads)는 저장소를 기준으로 보므로 그런 파일도 놓치지 않는다.

const millis = (value: unknown): number =>
  value && typeof (value as { toMillis?: unknown }).toMillis === "function" ? (value as { toMillis: () => number }).toMillis() : 0;

/** 그 프로젝트에 올라온 파일의 정보 전부. */
export async function loadUploads(projectId: string): Promise<UploadView[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.uploads));
  return snap.docs.flatMap((d) => {
    const v = d.data();
    const u = toUpload(projectId, d.id, v, millis(v.at));
    return u ? [u] : [];
  });
}

/** 파일 하나를 올린다. progress 는 0~1. 끝나면 화면에 바로 끼워 넣을 정보를 돌려준다. */
export async function sendUpload(
  projectId: string,
  stepKey: string,
  file: File,
  by: { uid: string; email: string; name: string },
  progress: (ratio: number) => void,
): Promise<UploadView> {
  const name = cleanName(file.name);
  const stored = storedName(file.name, Date.now());
  const path = uploadFilePath(projectId, stepKey, stored);
  const task = uploadBytesResumable(ref(storage, path), file, {
    contentType: OCTET,
    contentDisposition: attachmentHeader(name),
    customMetadata: { name, byUid: by.uid },
  });
  await new Promise<void>((resolve, reject) => {
    task.on("state_changed", (s) => progress(s.totalBytes > 0 ? s.bytesTransferred / s.totalBytes : 0), reject, resolve);
  });
  const made = await addDoc(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.uploads), {
    stepKey,
    file: stored,
    name,
    size: file.size,
    byUid: by.uid,
    byEmail: by.email,
    byName: by.name,
    at: serverTimestamp(),
  });
  return { id: made.id, stepKey, path, name, size: file.size, byName: by.name, byEmail: by.email, at: Date.now() };
}

/**
 * 올라온 파일을 이 기기에 내려받는다. 화면 안에서 열지 않는다:
 * 받은 내용의 종류를 octet-stream 으로 바꾼 뒤 이름을 붙여 저장하게 하고, 주소는 바로 놓는다.
 */
export async function saveUpload(path: string, name: string): Promise<void> {
  const blob = await getBlob(ref(storage, path));
  const url = URL.createObjectURL(new Blob([blob], { type: OCTET }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
