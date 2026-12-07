import { sendEmailVerification } from "firebase/auth";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AdminClientScreen } from "./admin/AdminClientScreen";
import { AdminClientsScreen } from "./admin/AdminClientsScreen";
import { AdminProjectScreen } from "./admin/AdminProjectScreen";
import { resetRequestOutcome } from "./authErrors";
import { auth } from "./firebase";
import { BoardScreen } from "./screens/BoardScreen";
import { FailedScreen } from "./screens/FailedScreen";
import { FindPasswordScreen } from "./screens/FindPasswordScreen";
import { LinkProblemScreen } from "./screens/LinkProblemScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { NoProjectsScreen } from "./screens/NoProjectsScreen";
import { ProjectsScreen } from "./screens/ProjectsScreen";
import { ResetSetScreen } from "./screens/ResetSetScreen";
import { SignupScreen } from "./screens/SignupScreen";
import { VerifyEmailScreen } from "./screens/VerifyEmailScreen";
import { VerifyNoticeScreen } from "./screens/VerifyNoticeScreen";
import { sendWithContinue } from "./sendMail";
import { useSession } from "./session";
import { useSignOut } from "./useSignOut";

/** 인증 메일을 다시 보낸다. 연결 문제(너무 잦은 요청 포함)면 false. */
async function resendVerification(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    await sendWithContinue((settings) => sendEmailVerification(user, settings));
    return true;
  } catch (err) {
    return resetRequestOutcome(err) === "sent";
  }
}

/**
 * 주소
 *   /login       로그인 (로그인하지 않았으면 다른 어느 주소로 와도 이 화면)
 *   /signup      회원가입
 *   /forgot      비밀번호 찾기
 *   /reset?mode=resetPassword&oobCode=…   새 비밀번호 정하기  ┐ 지금 메일의 링크는 이 주소로 오지 않는다.
 *   /reset?mode=verifyEmail&oobCode=…     이메일 인증         ┘ Firebase 의 기본 화면에서 열린다(README 「메일의 링크」).
 *   /            내 프로젝트(하나뿐이면 바로 현황판)
 *   /p/{번호}    현황판
 *   /admin, /admin/c/{고객사 번호}, /admin/p/{프로젝트 번호}   관리 (관리자만. 다른 사람에게는 없는 주소다)
 * 무엇을 보여 줄지는 주소가 아니라 로그인 상태가 정한다.
 */
export function App() {
  const location = useLocation();
  const { session, retry, setAskOpen } = useSession();
  const toLogin = useSignOut(false);

  // 메일 속 코드를 이 앱에서 처리하는 화면. 지금 실제 메일의 링크는 Firebase 의 기본 화면으로 가므로 여기로 오지 않는다
  // (메일의 링크 주소를 바꾸는 설정을 Google 이 막아 두었다). 막힘이 풀리면 다시 쓸 수 있게 남겨 둔다.
  // 로그인 상태와 상관없이 먼저 처리한다.
  if (location.pathname === "/reset") {
    const params = new URLSearchParams(location.search);
    const code = params.get("oobCode");
    const mode = params.get("mode");
    if (code && mode === "resetPassword") return <ResetSetScreen code={code} />;
    if (code && mode === "verifyEmail") return <VerifyEmailScreen code={code} />;
    if (code || mode) return <LinkProblemScreen problem="invalid" kind="other" />;
  }

  switch (session.status) {
    case "loading":
      return <main aria-busy="true" />;
    case "signedOut":
      if (location.pathname === "/signup") return <SignupScreen />;
      if (location.pathname === "/forgot") return <FindPasswordScreen />;
      return <LoginScreen signedOut={(location.state as { out?: boolean } | null)?.out === true} />;
    case "unverified":
      return <VerifyNoticeScreen email={session.email} onResend={resendVerification} onLogin={toLogin} />;
    case "noProjects":
      return <NoProjectsScreen email={session.email} />;
    case "failed":
      return <FailedScreen onRetry={retry} />;
    case "admin": {
      const { email } = session;
      return (
        <Routes>
          <Route path="/admin" element={<AdminClientsScreen email={email} onRetry={retry} />} />
          <Route path="/admin/c/:clientId" element={<AdminClientScreen email={email} onRetry={retry} />} />
          <Route path="/admin/p/:projectId" element={<AdminProjectScreen email={email} onRetry={retry} />} />
          <Route path="/p/:projectId" element={<BoardScreen who="관리자" email={email} single admin />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      );
    }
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
            element={<BoardScreen who={person.name} email={email} single={projects.length === 1} onWaiting={setAskOpen} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      );
    }
  }
}
