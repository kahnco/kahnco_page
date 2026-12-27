// 판 자료를 읽고 답을 쓰는 자리. 컬렉션 이름(cto_*)과 파일 자리(cto/)는 여기에만 적는다.
import { collection, doc, getDoc, onSnapshot, runTransaction, setDoc, Timestamp } from "firebase/firestore";
import { getBlob, getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "./firebase.ts";
import { joinNote, NOTE_MAX, toAnswer, toEntry, toItem, type Answer, type Entry, type Item } from "./items.ts";

/** 들어갈 수 있는 계정인가: 허락 명단의 자기 자리 하나만 본다(남의 자리 · 판 자료는 읽지 않는다). */
export async function isReader(email: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, "cto_readers", email.toLowerCase()))).exists();
  } catch {
    return false;
  }
}

export interface Status { lastCheck: string; running: string[] }
interface Watch {
  items: (v: Item[]) => void;
  answers: (v: Record<string, Answer>) => void;
  entries: (v: Entry[]) => void;
  /** 항목마다 본 시각. 규칙이 아직 없어 거절되면 빈 채로 부른다(이 기기의 기억만 쓴다). */
  seen: (v: Record<string, number>) => void;
  status: (v: Status) => void;
  failed: () => void;
}
const millis = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : new Date(String(v ?? "")).getTime() || 0);
/** 판 자료를 지켜본다. 바뀌면 다시 부른다. 돌려주는 것을 부르면 멈춘다. */
export function watchBoard(on: Watch): () => void {
  const stops = [
    onSnapshot(collection(db, "cto_items"), (s) => on.items(s.docs.map((d) => toItem(d.id, d.data()))), on.failed),
    onSnapshot(collection(db, "cto_answers"), (s) => on.answers(Object.fromEntries(s.docs.map((d) => [d.id, toAnswer(d.data())]))), on.failed),
    onSnapshot(collection(db, "cto_entries"), (s) => on.entries(s.docs.map((d) => toEntry(d.id, d.data()))), on.failed),
    onSnapshot(collection(db, "cto_seen"), (s) => on.seen(Object.fromEntries(s.docs.map((d) => [d.id, millis(d.get("at"))]))), () => on.seen({})),
    // 상태 한 줄은 없어도 판을 보는 데 지장이 없다.
    onSnapshot(doc(db, "cto_meta", "status"), (s) => {
      const d = s.data() ?? {};
      const run = Array.isArray(d.running) ? d.running : d.running ? [d.running] : [];
      on.status({ lastCheck: String(d.lastCheck ?? ""), running: run.map(String) });
    }, () => {}),
  ];
  return () => stops.forEach((stop) => stop());
}

export class TooLong extends Error {}
/**
 * 답을 보낸다. 필드 넷은 규칙이 정한 모양 그대로다. choice 가 undefined 면 먼저 고른 것을 그대로 둔다(볼 것의 한마디).
 * 서버의 지금 답을 읽고 그 뒤에 이어 쓴다: 다른 기기에서 적은 글을 덮지 않는다.
 * savedAt 은 한 번 보내는 동안 같은 값이다. 끊겼다가 다시 해도 같은 글이 두 번 이어지지 않는다.
 */
export function sendAnswer(id: string, choice: string | undefined, text: string, savedAt: string): Promise<void> {
  const at = doc(db, "cto_answers", id);
  return runTransaction(db, async (t) => {
    const got = await t.get(at);
    const before = toAnswer(got.data() ?? {});
    if (before.savedAt === savedAt) return;
    const note = joinNote(before.note, text);
    if (note.length > NOTE_MAX) throw new TooLong();
    t.set(at, { choice: choice ?? before.choice, note, savedAt, seenByCto: false });
  });
}

/** 봤다고 적는다. 못 적어도 이 기기에는 남아 있으므로 알리지 않는다. */
export const sendSeen = (id: string, at: number): Promise<void> => setDoc(doc(db, "cto_seen", id), { at: Timestamp.fromMillis(at) }).catch(() => {});

export type FileResult = { url: string } | "missing" | "failed";
const cache = new Map<string, Promise<FileResult>>();
/** 저장소 cto/<경로> 의 주소. 받은 주소는 기억하고, 못 받은 것은 다음에 다시 묻는다. */
export function fileUrl(path: string): Promise<FileResult> {
  if (path.startsWith("https://")) return Promise.resolve({ url: path });
  const known = cache.get(path);
  if (known) return known;
  const file = ref(storage, `cto/${path}`);
  const asked = getDownloadURL(file)
    .catch(async (e: { code?: string }) => {
      // 내려받기 표(token) 없이 올라간 파일은 주소가 없다. 로그인한 자격으로 직접 받는다.
      if (e?.code !== "storage/no-download-url") throw e;
      return URL.createObjectURL(await getBlob(file));
    })
    .then(
      (url): FileResult => ({ url }),
      (e: { code?: string }): FileResult => {
        cache.delete(path);
        return e?.code === "storage/object-not-found" ? "missing" : "failed";
      },
    );
  cache.set(path, asked);
  return asked;
}
