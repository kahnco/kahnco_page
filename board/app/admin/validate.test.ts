import { describe, expect, it } from "vitest";
import {
  assignable,
  checkClientName,
  checkEmail,
  checkPersonName,
  checkProjectTitle,
  otherClientMessage,
  planAssignment,
} from "./validate";

describe("관리 양식의 값 확인", () => {
  it("이름은 앞뒤 빈칸을 떼고, 비면 무엇이 비었는지 말한다", () => {
    expect(checkClientName("  달빛   공방 ")).toEqual({ ok: true, value: "달빛 공방" });
    expect(checkClientName("   ")).toEqual({ ok: false, error: "고객사 이름을 입력해 주세요." });
    expect(checkProjectTitle("")).toEqual({ ok: false, error: "프로젝트 이름을 입력해 주세요." });
    expect(checkPersonName(" ")).toEqual({ ok: false, error: "이름을 입력해 주세요." });
  });

  it("길이 한도는 규칙과 같다(고객사 · 사람 60자, 프로젝트 80자)", () => {
    expect(checkClientName("가".repeat(60)).ok).toBe(true);
    expect(checkClientName("가".repeat(61))).toEqual({ ok: false, error: "60자까지 입력할 수 있습니다." });
    expect(checkPersonName("가".repeat(61)).ok).toBe(false);
    expect(checkProjectTitle("가".repeat(80)).ok).toBe(true);
    expect(checkProjectTitle("가".repeat(81))).toEqual({ ok: false, error: "80자까지 입력할 수 있습니다." });
  });

  it("이메일은 소문자로 다듬고, 모양이 아니면 받지 않는다", () => {
    expect(checkEmail("  New@Motungi.Example.com ")).toEqual({ ok: true, value: "new@motungi.example.com" });
    expect(checkEmail("")).toEqual({ ok: false, error: "이메일을 입력해 주세요." });
    for (const bad of ["new", "new@motungi", "a b@motungi.example.com", "a/b@motungi.example.com", "@x.example"]) {
      expect(checkEmail(bad)).toEqual({ ok: false, error: "이메일 주소를 확인해 주세요." });
    }
    expect(checkEmail(`${"a".repeat(200)}@x.example`).ok).toBe(false);
  });
});

describe("배정 계획", () => {
  const project = { clientId: "client-a", memberEmails: ["in@a.example"] };

  it("이미 배정된 이메일은 아무것도 하지 않는다", () => {
    expect(planAssignment("in@a.example", { email: "in@a.example", clientId: "client-a" }, project)).toEqual({ kind: "already" });
  });

  it("같은 고객사에 등록된 사람은 배정만 한다", () => {
    expect(planAssignment("p@a.example", { email: "p@a.example", clientId: "client-a" }, project)).toEqual({
      kind: "assign",
      email: "p@a.example",
    });
  });

  it("처음 보는 이메일은 이 고객사의 사람으로 만들고 배정한다", () => {
    expect(planAssignment("new@a.example", null, project)).toEqual({ kind: "create", email: "new@a.example" });
  });

  it("다른 고객사의 사람은 배정하지 않고, 이유를 고객사 이름과 함께 말한다", () => {
    const plan = planAssignment("b@b.example", { email: "b@b.example", clientId: "client-b", clientName: "느루서점" }, project);
    expect(plan).toEqual({
      kind: "refuse",
      message: "이 이메일은 이미 다른 고객사(느루서점)에 등록되어 있어 배정할 수 없습니다. 한 사람은 한 고객사에만 속합니다.",
    });
    expect(planAssignment("b@b.example", { email: "b@b.example", clientId: "client-b" }, project)).toEqual({
      kind: "refuse",
      message: "이 이메일은 이미 다른 고객사에 등록되어 있어 배정할 수 없습니다. 한 사람은 한 고객사에만 속합니다.",
    });
  });

  it("사람을 등록할 때의 문장", () => {
    expect(otherClientMessage({ email: "b@b.example", clientId: "client-b", clientName: "느루서점" }, "등록")).toBe(
      "이 이메일은 이미 다른 고객사(느루서점)에 등록되어 있습니다. 한 사람은 한 고객사에만 속합니다.",
    );
  });

  it("고르는 목록에는 아직 배정되지 않은, 사용 중인 사람만 나온다", () => {
    const people = [
      { email: "in@a.example", active: true },
      { email: "free@a.example", active: true },
      { email: "off@a.example", active: false },
    ];
    expect(assignable(people, project.memberEmails).map((p) => p.email)).toEqual(["free@a.example"]);
    expect(assignable(people, [])).toHaveLength(2);
  });
});
