import { describe, expect, it } from "vitest";
import { looksSecret } from "../model";
import { checkFree, checkText, sentLabel, submissionsByKey, textProblem, toSubmission, type TextField } from "./submissions";

const duns: TextField = { kind: "text", key: "duns", label: "D-U-N-S 번호", format: "duns" };
const mail: TextField = { kind: "text", key: "mail", label: "회사 메일", format: "email" };
const free: TextField = { kind: "text", key: "name", label: "앱 이름" };

describe("받으면 안 되는 것 막기", () => {
  it("카드 번호 · 주민번호 · 계좌처럼 13자리 넘는 숫자와 비밀번호 낱말을 알아본다", () => {
    for (const t of ["4111111111111111", "4111 1111 1111 1111", "4111-1111-1111-1111", "5500.0000.0000.0004", "900101-1234567", "110-123-4567890-1"]) expect(looksSecret(t)).toBe("card");
    for (const t of ["비밀번호는 1234", "비밀 번호 abc", "비번 qwer", "패스워드", "PASSWORD: x", "pw: abc"]) expect(looksSecret(t)).toBe("password");
    for (const t of ["123456789", "12-345-6789", "010-1234-5678", "123-45-67890", "애플 계정 만들었습니다", "2026-12-24 신청"]) expect(looksSecret(t)).toBeNull();
  });
  it("메모도 같이 막고, 200자를 넘으면 길다고 알린다", () => {
    expect(checkFree("")).toBeNull();
    expect(checkFree("가".repeat(201))).toBe("long");
    expect(checkFree("카드 4111111111111111")).toBe("card");
  });
});

describe("글 칸 형식 검사", () => {
  it("D-U-N-S 는 띄어쓰기 · 붙임표를 빼고 9자리 숫자만 받는다", () => {
    expect(checkText(duns, " 12-345-6789 ")).toEqual({ value: "123456789" });
    expect(checkText(duns, "123 456 789")).toEqual({ value: "123456789" });
    for (const t of ["12345678", "1234567890", "12345678a"]) expect(checkText(duns, t)).toEqual({ problem: "duns" });
    expect(checkText(duns, "")).toEqual({ problem: "empty" });
    expect(checkText(duns, "4111 1111 1111 1111")).toEqual({ problem: "card" });
  });
  it("이메일은 주소 모양만, 소문자로", () => {
    expect(checkText(mail, "Dev@Archcare.CO.KR")).toEqual({ value: "dev@archcare.co.kr" });
    for (const t of ["dev", "dev@", "dev@archcare", "a b@c.com", "@c.com"]) expect(checkText(mail, t)).toEqual({ problem: "email" });
  });
  it("형식이 없는 칸은 앞뒤 빈칸만 지우고, 비밀번호 낱말 · 긴 글은 막는다", () => {
    expect(checkText(free, "  아치케어  ")).toEqual({ value: "아치케어" });
    expect(checkText(free, "비밀번호 1234")).toEqual({ problem: "password" });
    expect(checkText(free, "가".repeat(201))).toEqual({ problem: "long" });
  });
  it("문제마다 쉬운 말 한 줄", () => {
    expect(textProblem("D-U-N-S 번호", "empty")).toBe("D-U-N-S 번호 칸이 비어 있습니다.");
    expect(textProblem("", "duns")).toBe("D-U-N-S 번호는 숫자 9자리입니다. 예: 123456789");
    expect(textProblem("", "card")).toMatch(/^카드 번호/);
    expect(textProblem("", "password")).toMatch(/^비밀번호는 여기에 적지 마세요/);
  });
});

describe("보낸 것 읽기", () => {
  it("모양이 맞는 것만 옮기고, 칸마다 새것이 위로 모은다", () => {
    expect(toSubmission("a", { stepKey: "duns", kind: "text", value: "123456789", note: "", byName: "김", byEmail: "k@x.com" }, 5)).toEqual({
      id: "a", stepKey: "duns", kind: "text", value: "123456789", note: "", byName: "김", byEmail: "k@x.com", at: 5,
    });
    for (const v of [{ stepKey: "../x", kind: "text", value: "1" }, { stepKey: "a", kind: "file", value: "1" }, { stepKey: "a", kind: "text", value: "" }, { stepKey: "a", kind: "done" }]) {
      expect(toSubmission("x", v, 0)).toBeNull();
    }
    const one = (id: string, stepKey: string, at: number) => toSubmission(id, { stepKey, kind: "done", value: "" }, at)!;
    expect(submissionsByKey([one("1", "a", 1), one("2", "b", 2), one("3", "a", 3)])).toEqual({ a: [one("3", "a", 3), one("1", "a", 1)], b: [one("2", "b", 2)] });
  });
  it("「보내 주신 내용」 한 줄: 칸 이름 · 값, 다 했습니다는 버튼 글 · 메모", () => {
    const s = (kind: "text" | "done", value: string, note = "") => ({ id: "1", stepKey: "k", kind, value, note, byName: "", byEmail: "", at: 0 });
    expect(sentLabel(duns, s("text", "123456789"))).toBe("D-U-N-S 번호 · 123456789");
    expect(sentLabel({ kind: "done", key: "k" }, s("done", "", "12월 20일에 신청"))).toBe("다 했습니다 · 12월 20일에 신청");
    expect(sentLabel({ kind: "done", key: "k", label: "초대를 보냈습니다" }, s("done", ""))).toBe("초대를 보냈습니다");
  });
});
