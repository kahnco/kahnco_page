import { describe, expect, it } from "vitest";
import type { ProjectView } from "./data";
import { listSummary, monthDay, sortProjects, weekLine, seoulDate, toward } from "./format";
import { emailKey, isUsableEmailKey } from "../model";
import { confirmProblem, looksLikeEmail, PASSWORD_HINT, PASSWORD_MIN, passwordProblem } from "./password";

const pj = (over: Partial<ProjectView>): ProjectView => ({
  id: "x",
  title: "가",
  state: "진행 중",
  headline: "",
  week: 1,
  weeksTotal: 4,
  askOpen: 0,
  updatedAt: 0,
  deliveredAt: null,
  ...over,
});

describe("글자 만들기", () => {
  it("주차", () => {
    expect(weekLine(3, 6)).toBe("6주 가운데 3주차");
  });

  it("날짜는 서울 기준", () => {
    expect(monthDay(new Date("2026-10-23T09:00:00+09:00"))).toBe("10월 23일");
    // UTC 로는 22일이지만 서울에서는 23일.
    expect(monthDay(new Date("2026-10-22T15:30:00Z"))).toBe("10월 23일");
  });


  it("목록 요약", () => {
    expect(listSummary("모퉁이빵집", 2)).toBe("모퉁이빵집 · 2개");
    expect(listSummary(undefined, 3)).toBe("프로젝트 3개");
  });

  it("끝난 프로젝트는 아래로, 같은 묶음에서는 최근에 바뀐 것이 위", () => {
    const sorted = sortProjects([
      pj({ id: "done", state: "끝남", updatedAt: 900 }),
      pj({ id: "old", updatedAt: 100 }),
      pj({ id: "new", updatedAt: 500 }),
    ]);
    expect(sorted.map((p) => p.id)).toEqual(["new", "old", "done"]);
  });
});

describe("비밀번호 최소 규칙", () => {
  it("10자 이상이면 통과, 글자 종류는 따지지 않는다", () => {
    expect(PASSWORD_MIN).toBe(10);
    expect(PASSWORD_HINT).toBe("10자 이상");
    expect(passwordProblem("a".repeat(9))).toBe("비밀번호는 10자 이상이어야 합니다.");
    expect(passwordProblem("a".repeat(10))).toBeNull();
    expect(passwordProblem("한글도 됩니다 열 글자")).toBeNull();
    expect(passwordProblem("a".repeat(129))).toBe("비밀번호는 128자 이하여야 합니다.");
  });

  it("비밀번호 확인: 아직 적지 않았으면 문제 삼지 않고, 다르면 알린다", () => {
    expect(confirmProblem("long-enough-password", "")).toBeNull();
    expect(confirmProblem("long-enough-password", "long-enough-password")).toBeNull();
    expect(confirmProblem("long-enough-password", "long-enough-passw0rd")).toBe("비밀번호가 일치하지 않습니다.");
  });

  it("이메일 모양", () => {
    expect(looksLikeEmail(" a@b.co ")).toBe(true);
    expect(looksLikeEmail("a@b")).toBe(false);
    expect(looksLikeEmail("")).toBe(false);
  });
});

describe("이메일을 문서 번호로", () => {
  it("앞뒤 빈칸을 떼고 소문자로", () => {
    expect(emailKey("  Mixed.Case@Example.COM ")).toBe("mixed.case@example.com");
    expect(emailKey("plain@example.com")).toBe("plain@example.com");
  });

  it("문서 번호로 쓸 수 없는 값", () => {
    expect(isUsableEmailKey("plain@example.com")).toBe(true);
    expect(isUsableEmailKey("Mixed@example.com")).toBe(false);
    expect(isUsableEmailKey(" plain@example.com")).toBe(false);
    expect(isUsableEmailKey("a/b@example.com")).toBe(false);
    expect(isUsableEmailKey("plain@example")).toBe(false);
    expect(isUsableEmailKey("")).toBe(false);
  });
});

it("서울의 오늘과 「…으로」 조사", () => {
  expect(seoulDate(new Date("2026-12-23T15:30:00Z"))).toBe("2026-12-24");
  expect(["A안", "보기", "서울", "30분 간격", "Type B"].map(toward)).toEqual(["A안으로", "보기로", "서울로", "30분 간격으로", "이대로"]);
});
