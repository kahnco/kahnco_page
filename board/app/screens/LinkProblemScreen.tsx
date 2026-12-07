import { useNavigate } from "react-router-dom";
import type { ActionCodeProblem } from "../authErrors";
import { AuthShell } from "../components/AuthShell";

interface LinkProblemScreenProps {
  problem: ActionCodeProblem;
  /** 어느 메일의 링크였나. 모르는 종류면 other. */
  kind: "reset" | "verify" | "other";
}

const TITLE: Record<ActionCodeProblem, string> = {
  expired: "링크가 만료되었습니다",
  invalid: "사용할 수 없는 링크입니다",
  later: "지금은 연결할 수 없습니다",
};

/** 메일 속 링크가 통하지 않을 때: 시간이 지남 / 이미 썼거나 잘못된 링크 / 연결 문제. */
export function LinkProblemScreen({ problem, kind }: LinkProblemScreenProps) {
  const navigate = useNavigate();
  const say =
    problem === "later"
      ? "잠시 후 메일의 링크를 다시 눌러 주세요."
      : kind === "reset"
        ? `${problem === "expired" ? "링크의 유효 시간이 지났습니다." : "이미 사용했거나 올바르지 않은 링크입니다."} 비밀번호 찾기에서 메일을 다시 받아 주세요.`
        : kind === "verify"
          ? `${problem === "expired" ? "링크의 유효 시간이 지났습니다." : "이미 사용했거나 올바르지 않은 링크입니다."} 이미 인증을 마치셨다면 바로 로그인하실 수 있습니다. 아니라면 로그인한 뒤 인증 메일을 다시 받아 주세요.`
          : "이미 사용했거나 올바르지 않은 링크입니다.";
  const toForgot = kind === "reset" && problem !== "later";

  return (
    <AuthShell>
      <h1>{TITLE[problem]}</h1>
      <p className="say">{say}</p>
      <button type="button" className="btn" onClick={() => navigate(toForgot ? "/forgot" : "/login", { replace: true })}>
        {toForgot ? "비밀번호 찾기" : "로그인"}
      </button>
    </AuthShell>
  );
}
