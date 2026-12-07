import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc, setLogLevel, Timestamp, type Firestore } from "firebase/firestore";
import { ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { COLLECTIONS, emailKey, mediaFilePath, SUBCOLLECTIONS } from "../model";

// 거절될 때마다 SDK 가 찍는 경고는 시험 결과를 가리므로 끈다.
setLogLevel("error");

const boardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// 포트는 board/firebase.json 한 곳에만 적는다.
const emulators = JSON.parse(
  readFileSync(resolve(boardDir, "firebase.json"), "utf8"),
).emulators as Record<string, { host: string; port: number }>;

/** demo- 로 시작하는 이름은 에뮬레이터 전용이라 실제 프로젝트에 닿지 않는다. */
export const PROJECT_ID = process.env.GCLOUD_PROJECT ?? "demo-kahnco-board";

/** 규칙 파일을 매번 디스크에서 읽어 에뮬레이터에 올린다. */
export async function createEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(boardDir, "firestore.rules"), "utf8"),
      host: emulators.firestore.host,
      port: emulators.firestore.port,
    },
    storage: {
      rules: readFileSync(resolve(boardDir, "storage.rules"), "utf8"),
      host: emulators.storage.host,
      port: emulators.storage.port,
    },
  });
}

// ---- 지어낸 시험 자료. 실제 고객이 아니다. ----

export const CLIENT_A = "client-saebyeok";
export const CLIENT_B = "client-neuru";

export const PEOPLE = {
  /** 고객 A. 프로젝트 A1, A2 둘 다 본다. */
  a1: { uid: "uid-a1", email: "a1@saebyeok.example.com", name: "한가람", clientId: CLIENT_A },
  /** 고객 A. 프로젝트 A1 만 본다. */
  a2: { uid: "uid-a2", email: "a2@saebyeok.example.com", name: "도하늘", clientId: CLIENT_A },
  /** 고객 B. 프로젝트 B1 만 본다. */
  b1: { uid: "uid-b1", email: "b1@neuru.example.com", name: "서마루", clientId: CLIENT_B },
} as const;

/** 가입하고 이메일 인증까지 마쳤지만 등록되지 않은 사람. boardPeople 문서가 없다. */
export const STRANGER = { uid: "uid-stranger", email: "stranger@nowhere.example.com" };

/**
 * 사장님이 이메일로 미리 등록해 두었고 아직 가입하지 않은 사람. 프로젝트 A1 의 멤버.
 * 누가 이 이메일로 가입하든 계정의 고유 번호는 미리 알 수 없다.
 */
export const INVITED = {
  email: "invited@saebyeok.example.com",
  name: "민소라",
  clientId: CLIENT_A,
} as const;

/** 관리자. boardAdmins 에 이 이메일의 문서가 있다. 고객 명단(boardPeople)에는 없다. */
export const ADMIN = { uid: "uid-admin", email: "admin@studio.example" };

export const PROJECT_A1 = "projA1aaaaaaaaaaaaaa";
export const PROJECT_A2 = "projA2aaaaaaaaaaaaaa";
export const PROJECT_B1 = "projB1bbbbbbbbbbbbbb";

export const ASK_ITEM = "item-ask";
export const DONE_ITEM = "item-done";
export const MEDIA_ID = "media-1";
export const MEDIA_FILE = "media-1.png";
export const SEEDED_ANSWER = "answer-seeded";
export const SEEDED_EVENT = "event-seeded";

export const ALL_PROJECTS = [PROJECT_A1, PROJECT_A2, PROJECT_B1] as const;

const projectSeed: Record<
  string,
  { clientId: string; title: string; memberEmails: string[]; firstUid: string }
> = {
  [PROJECT_A1]: {
    clientId: CLIENT_A,
    title: "새벽꽃집 주문 앱",
    memberEmails: [PEOPLE.a1.email, PEOPLE.a2.email, INVITED.email],
    firstUid: PEOPLE.a1.uid,
  },
  [PROJECT_A2]: {
    clientId: CLIENT_A,
    title: "새벽꽃집 소개 홈페이지",
    memberEmails: [PEOPLE.a1.email],
    firstUid: PEOPLE.a1.uid,
  },
  [PROJECT_B1]: {
    clientId: CLIENT_B,
    title: "느루서점 예약 앱",
    memberEmails: [PEOPLE.b1.email],
    firstUid: PEOPLE.b1.uid,
  },
};

// rules-unit-testing 은 옛 방식(compat) 형을 돌려주지만 실제 객체는 새 방식 함수에 그대로 쓸 수 있다.
// 형만 맞춰 준다.

export interface Who {
  uid: string;
  email: string;
  /** 이메일 인증을 마쳤는가. 적지 않으면 마친 것으로 친다. */
  verified?: boolean;
}

function tokenOf(who: Who) {
  return { email: who.email, email_verified: who.verified ?? true };
}

/** 로그인한 사람의 화면 쪽 Firestore. 이메일과 인증 여부는 로그인 표에 실린다. */
export function dbAs(env: RulesTestEnvironment, who: Who) {
  return env.authenticatedContext(who.uid, tokenOf(who)).firestore() as unknown as Firestore;
}

/** 로그인 표에 이메일이 아예 없는 계정(익명 로그인 따위). */
export function dbNoEmail(env: RulesTestEnvironment, uid: string) {
  return env.authenticatedContext(uid, {}).firestore() as unknown as Firestore;
}

/** 로그인하지 않은 사람의 Firestore. */
export function dbAnon(env: RulesTestEnvironment) {
  return env.unauthenticatedContext().firestore() as unknown as Firestore;
}

export function storageAs(env: RulesTestEnvironment, who: Who) {
  return env.authenticatedContext(who.uid, tokenOf(who)).storage() as unknown as FirebaseStorage;
}

/** 로그인하지 않은 사람의 Storage. */
export function storageAnon(env: RulesTestEnvironment) {
  return env.unauthenticatedContext().storage() as unknown as FirebaseStorage;
}

/** 규칙을 끈 관리자 권한으로 Firestore 를 고친다. */
export async function asAdmin(
  env: RulesTestEnvironment,
  work: (db: Firestore) => Promise<void>,
) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await work(ctx.firestore() as unknown as Firestore);
  });
}

/** Firestore 를 비우고 고객 2곳 · 사람 3명(+아직 가입하지 않은 등록자 1명) · 프로젝트 3개를 넣는다. */
export async function seedFirestore(env: RulesTestEnvironment) {
  await env.clearFirestore();
  await asAdmin(env, async (db) => {
    const now = Timestamp.now();

    await setDoc(doc(db, COLLECTIONS.clients, CLIENT_A), {
      name: "새벽꽃집",
      active: true,
      createdAt: now,
    });
    await setDoc(doc(db, COLLECTIONS.clients, CLIENT_B), {
      name: "느루서점",
      active: true,
      createdAt: now,
    });

    await setDoc(doc(db, COLLECTIONS.admins, ADMIN.email), { email: ADMIN.email, createdAt: now });

    // 사람 문서의 번호는 이메일이다. 계정의 고유 번호는 어디에도 적지 않는다.
    for (const p of [...Object.values(PEOPLE), INVITED]) {
      await setDoc(doc(db, COLLECTIONS.people, emailKey(p.email)), {
        email: p.email,
        name: p.name,
        clientId: p.clientId,
        active: true,
        createdAt: now,
      });
    }

    for (const [pid, { firstUid, ...seed }] of Object.entries(projectSeed)) {
      const base = `${COLLECTIONS.projects}/${pid}`;
      await setDoc(doc(db, base), {
        ...seed,
        state: "진행 중",
        headline: "지금은 주문 화면을 만들고 있습니다",
        week: 3,
        weeksTotal: 6,
        askOpen: 1,
        updatedAt: now,
        deliveredAt: null,
      });
      await setDoc(doc(db, base, SUBCOLLECTIONS.items, ASK_ITEM), {
        kind: "ask",
        title: "받으러 오는 시간을 몇 분 간격으로 고르게 할까요?",
        body: "",
        when: "3주차",
        order: 1,
        mediaIds: [],
        why: "시간 고르기 화면을 만들고 있습니다.",
        options: [
          { label: "30분 간격", desc: "고르기 쉽습니다.", recommended: true },
          { label: "1시간 간격", desc: "화면이 단순합니다.", recommended: false },
        ],
        due: "11월 24일",
      });
      await setDoc(doc(db, base, SUBCOLLECTIONS.items, DONE_ITEM), {
        kind: "done",
        title: "간편 로그인",
        body: "",
        when: "11월 20일",
        order: 2,
        mediaIds: [MEDIA_ID],
      });
      await setDoc(doc(db, base, SUBCOLLECTIONS.media, MEDIA_ID), {
        path: mediaFilePath(pid, MEDIA_FILE),
        type: "image",
        w: 390,
        h: 844,
        caption: "간편 로그인 화면",
      });
      await setDoc(doc(db, base, SUBCOLLECTIONS.answers, SEEDED_ANSWER), {
        itemId: ASK_ITEM,
        choice: "30분 간격",
        memo: "",
        byUid: firstUid,
        byEmail: "seeded@example.com",
        byName: "미리 넣은 답",
        at: now,
      });
      await setDoc(doc(db, base, SUBCOLLECTIONS.events, SEEDED_EVENT), {
        type: "view",
        byUid: firstUid,
        at: now,
      });
    }

    // 예전 수집기 자료 흉내.
    for (const name of ["community_keywords", "news_keywords", "raw_news", "raw_posts"]) {
      await setDoc(doc(db, name, "legacy-1"), { keyword: "옛 자료" });
    }
    // 규칙에 없는 경로.
    await setDoc(doc(db, "somethingElse", "x"), { v: 1 });
  });
}

/** Storage 를 비우고 프로젝트마다 그림 파일 하나, 그리고 엉뚱한 경로에 파일 하나를 넣는다. */
export async function seedStorage(env: RulesTestEnvironment) {
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const storage = ctx.storage() as unknown as FirebaseStorage;
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    for (const pid of ALL_PROJECTS) {
      await uploadBytes(ref(storage, mediaFilePath(pid, MEDIA_FILE)), bytes, {
        contentType: "image/png",
      });
    }
    await uploadBytes(ref(storage, "public/open.png"), bytes, { contentType: "image/png" });
  });
}
