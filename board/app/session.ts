import { onAuthStateChanged, type User } from "firebase/auth";
import { useCallback, useEffect, useState } from "react";
import { loadPerson, loadProjects, type PersonView, type ProjectView } from "./data";
import { auth } from "./firebase";
import { sortProjects } from "./format";

export type Session =
  | { status: "loading" }
  | { status: "signedOut" }
  /** 로그인은 됐지만 현황판에 등록되지 않았거나 꺼 둔 사람. 프로젝트 자료는 묻지도 않는다. */
  | { status: "notRegistered"; email: string }
  | { status: "failed" }
  | { status: "ready"; person: PersonView; email: string; projects: ProjectView[] };

async function resolve(user: User): Promise<Session> {
  const email = user.email ?? "";
  try {
    const person = await loadPerson(user.uid);
    if (!person) return { status: "notRegistered", email };
    const projects = sortProjects(await loadProjects(person));
    return { status: "ready", person, email, projects };
  } catch {
    return { status: "failed" };
  }
}

/** 로그인 상태 → 내 사람 문서 → 내 프로젝트 목록. */
export function useSession(): { session: Session; retry: () => void } {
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
  return { session, retry };
}
