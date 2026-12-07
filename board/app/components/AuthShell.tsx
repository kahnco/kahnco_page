import type { ReactNode } from "react";

/**
 * 로그인 · 회원가입 · 비밀번호 찾기가 함께 쓰는 틀.
 * 흔히 보는 로그인 화면의 모양이다: 가운데 좁은 한 칸, 맨 위에 서비스 이름, 그 아래 제목과 양식.
 */
export function AuthShell({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <main className="auth" aria-busy={busy || undefined}>
      <div className="auth-col">
        <p className="auth-brand">칸코테크 현황판</p>
        {children}
      </div>
    </main>
  );
}
