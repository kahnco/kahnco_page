// 원본 보고판이 쓰던 claude.ai 저장소(window.claude.use("db"))와 같은 모양의 작은 껍데기.
//   db.collection("items").onSnapshot(next, fail)    → Firestore cto_items
//   db.doc("meta/status").onSnapshot(next, fail)      → cto_meta/status
//   db.doc("answers/<id>").set({...})                 → cto_answers/<id>
// 원본 화면 코드(board.js)는 이 모양만 알면 된다. 이름 앞에 cto_ 를 붙이는 일은 여기서만 한다.
import { collection, doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "./firebase.ts";

const PART = /^[\w-]{1,200}$/;
function ctoPath(path: string): string[] {
  const parts = path.split("/");
  if (!parts.every((p) => PART.test(p))) throw new Error("bad path");
  return ["cto_" + parts[0], ...parts.slice(1)];
}

type Next<T> = (v: T) => void;
interface Snap { docs: { id: string; data: () => Record<string, unknown> }[] }
interface DocSnap { exists: boolean; data: () => Record<string, unknown> | undefined }

export const ctoDb = {
  collection(name: string) {
    const [c] = ctoPath(name);
    return {
      onSnapshot: (next: Next<Snap>, fail: Next<unknown>) =>
        onSnapshot(collection(db, c), (s) => next({ docs: s.docs.map((d) => ({ id: d.id, data: () => d.data() })) }), fail),
    };
  },
  doc(path: string) {
    const [c, ...rest] = ctoPath(path);
    const r = doc(db, c, ...rest);
    return {
      onSnapshot: (next: Next<DocSnap>, fail: Next<unknown>) =>
        onSnapshot(r, (s) => next({ exists: s.exists(), data: () => s.data() }), fail),
      set: (v: Record<string, unknown>) => setDoc(r, v),
    };
  },
};

/** 들어갈 수 있는 계정인가: 허락 명단의 자기 자리 하나만 본다(남의 자리 · 판 자료는 읽지 않는다). */
export async function isReader(email: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, "cto_readers", email.toLowerCase()))).exists();
  } catch {
    return false;
  }
}

export interface MediaResult { url?: string; missing?: boolean }
const cache = new Map<string, Promise<MediaResult>>();
const REL = /^[\w][\w\-./]*$/;

/** 원본의 상대 경로(예: dg31/kr.mp4)를 저장소 cto/<경로> 의 내려받기 주소로. 없는 파일은 missing. */
export function mediaUrl(path: string): Promise<MediaResult> {
  if (!REL.test(path) || path.split("/").includes("..")) return Promise.resolve({ missing: true });
  let p = cache.get(path);
  if (!p) {
    p = getDownloadURL(ref(storage, "cto/" + path)).then(
      (url) => ({ url }),
      (e: { code?: string }) => {
        cache.delete(path);
        return e?.code === "storage/object-not-found" ? { missing: true } : {};
      },
    );
    cache.set(path, p);
  }
  return p;
}
