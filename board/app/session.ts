import { onAuthStateChanged, type User } from "firebase/auth";
import { useCallback, useEffect, useState } from "react";
import { loadIsAdmin } from "./admin/data";
import { loadPerson, loadProjects, type PersonView, type ProjectView } from "./data";
import { auth } from "./firebase";
import { sortProjects } from "./format";

export type Session =
  | { status: "loading" }
  | { status: "signedOut" }
  /** 가입은 했지만 이메일 인증을 마치지 않았다. 서버에는 아무것도 묻지 않는다(물어도 전부 거절된다). */
  | { status: "unverified"; email: string }
  /** 인증은 마쳤지만 등록되지 않았거나, 꺼 둔 사람이거나, 열린 프로젝트가 없다. */
  | { status: "noProjects"; email: string }
  | { status: "failed" }
  /** 관리자 명단에 있는 이메일의, 인증을 마친 계정. 관리 화면으로 간다. */
  | { status: "admin"; email: string }
  | { status: "ready"; person: PersonView; email: string; projects: ProjectView[] };

/**
 * 이메일 인증을 마쳤는지. 규칙이 보는 것은 로그인 표(토큰)의 email_verified 이므로,
 * 계정은 인증됐는데 표가 예전 것이면 표를 새로 받는다.
 */
async function verifiedToken(user: User): Promise<boolean> {
  if (!user.emailVerified) {
    // 다른 창이나 다른 기기에서 메일의 링크를 눌렀을 수 있다.
    await user.reload().catch(() => undefined);
    if (!user.emailVerified) return false;
  }
  const token = await user.getIdTokenResult();
  if (token.claims.email_verified === true) return true;
  const fresh = await user.getIdTokenResult(true);
  return fresh.claims.email_verified === true;
}

async function resolve(user: User): Promise<Session> {
  const email = user.email ?? "";
  try {
    if (!(await verifiedToken(user))) return { status: "unverified", email };
    // 관리자인지는 자기 이메일의 자리 하나만 물어서 안다. 관리자가 아니면 빈 답이 오고, 관리 자료는 묻지 않는다.
    if (await loadIsAdmin(email)) return { status: "admin", email };
    const person = await loadPerson(email);
    if (!person) return { status: "noProjects", email };
    const projects = sortProjects(await loadProjects(person));
    if (projects.length === 0) return { status: "noProjects", email };
    return { status: "ready", person, email, projects };
  } catch {
    return { status: "failed" };
  }
}

/** 로그인 상태 → 이메일 인증 → 관리자인가 → 내 사람 문서 → 내 프로젝트 목록. */
export function useSession(): {
  session: Session;
  retry: () => void;
  /** 목록에 든 프로젝트의 「확인해 주실 것 N건」을 고친다(현황판이 방금 센 값으로). 서버에는 아무것도 묻지 않는다. */
  setAskOpen: (projectId: string, askOpen: number) => void;
} {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const stop = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setSession({ status: "signedOut" });
        return;
      }
      setSession({ status: "loading" });
      resolve(user).then((next) => {
        // 그 사이에 로그아웃했거나 다른 사람으로 바뀌었으면 버린다.
        if (alive && auth.currentUser?.uid === user.uid) setSession(next);
      });
    });
    return () => {
      alive = false;
      stop();
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const setAskOpen = useCallback((projectId: string, askOpen: number) => {
    setSession((now) => {
      if (now.status !== "ready") return now;
      const hit = now.projects.find((p) => p.id === projectId);
      if (!hit || hit.askOpen === askOpen) return now;
      return { ...now, projects: now.projects.map((p) => (p.id === projectId ? { ...p, askOpen } : p)) };
    });
  }, []);
  return { session, retry, setAskOpen };
}
