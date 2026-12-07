import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Header } from "./components/Header";
import { BoardScreen } from "./screens/BoardScreen";
import { FailedScreen } from "./screens/FailedScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { NotRegisteredScreen } from "./screens/NotRegisteredScreen";
import { ProjectsScreen } from "./screens/ProjectsScreen";
import { ResetRequestScreen } from "./screens/ResetRequestScreen";
import { ResetSetScreen } from "./screens/ResetSetScreen";
import { useSession } from "./session";

/**
 * 주소
 *   /            로그인 전: 로그인 / 로그인 후: 내 프로젝트(하나뿐이면 바로 현황판)
 *   /forgot      비밀번호 설정 메일 요청
 *   /reset?mode=resetPassword&oobCode=…   메일 속 링크. 새 비밀번호 정하기
 *   /p/{번호}    현황판
 * 무엇을 보여 줄지는 주소가 아니라 로그인 상태가 정한다. 로그인하지 않았으면
 * 어느 주소로 와도 로그인 화면이다.
 */
export function App() {
  const location = useLocation();
  const { session, retry } = useSession();

  const params = new URLSearchParams(location.search);
  const code = params.get("oobCode");
  if (location.pathname === "/reset" && params.get("mode") === "resetPassword" && code) {
    return <ResetSetScreen code={code} />;
  }

  switch (session.status) {
    case "loading":
      return (
        <>
          <Header />
          <main aria-busy="true" />
        </>
      );
    case "signedOut":
      if (location.pathname === "/forgot") return <ResetRequestScreen variant="enter" />;
      return <LoginScreen signedOut={(location.state as { out?: boolean } | null)?.out === true} />;
    case "notRegistered":
      return <NotRegisteredScreen email={session.email} />;
    case "failed":
      return <FailedScreen onRetry={retry} />;
    case "ready": {
      const { person, email, projects } = session;
      return (
        <Routes>
          <Route
            path="/"
            element={
              projects.length === 1 ? (
                <Navigate to={`/p/${projects[0].id}`} replace />
              ) : (
                <ProjectsScreen person={person} email={email} projects={projects} />
              )
            }
          />
          <Route
            path="/p/:projectId"
            element={<BoardScreen person={person} email={email} single={projects.length === 1} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      );
    }
  }
}
