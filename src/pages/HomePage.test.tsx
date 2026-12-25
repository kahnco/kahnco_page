import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import HomePage from "./HomePage";
import { BLOG_POST_COUNT } from "../data/posts";

const html = renderToString(
  <StaticRouter location="/">
    <HomePage />
  </StaticRouter>,
);
const text = html.replace(/<!-- -->/g, "");

describe("HomePage", () => {
  it("greets as a person, not a product", () => {
    expect(text).toContain("이현준입니다.");
    expect(text).toContain("혼자서 끝까지");
    expect(text).toContain("1인 회사");
  });
  it("tells the 2021 → 2024 → 2026 story", () => {
    for (const y of ["2021", "2024", "2026"]) expect(text).toContain(`>${y}<`);
  });
  it("computes numbers from data", () => {
    expect(text).toContain("12건");
    expect(text).toContain(`${BLOG_POST_COUNT}편`);
    expect(text).toMatch(/지금 운영 중<\/dt><dd[^>]*>3</);
  });
  it("shows all five products with real screenshots", () => {
    for (const n of ["그래서요", "사주쿠키", "Atomic Demolition", "베라페이블", "더그아웃"]) expect(text).toContain(n);
    expect(text).toContain('src="/shots/sowhat.png"');
  });
  it("explains how work proceeds right below the way-of-work list", () => {
    const way = text.indexOf("이렇게 일합니다");
    const proc = text.indexOf('id="process"');
    const rail = text.indexOf("만든 것");
    expect(way).toBeGreaterThan(-1);
    expect(proc).toBeGreaterThan(way);
    expect(rail).toBeGreaterThan(proc);
    expect(text.match(/<li class="reveal"><span class="n tnum">/g)).toHaveLength(6);
    for (const n of ["한 일", "하는 중", "확인해 주실 것", "남은 일"]) expect(text).toContain(`<dt>${n}</dt>`);
  });
  it("links the example board as a plain static link and says it is invented", () => {
    expect(text).toMatch(/<a class="lk" href="\/progress-example\/index\.html">예시 현황판 열어 보기<\/a>/);
    expect(text).toContain("가상의 가게이며 실제 고객이 아닙니다.");
  });
  it("says the board opens by email sign-in, shows only the client's own projects, and others cannot see it", () => {
    const sec = text.slice(text.indexOf('id="process"'), text.indexOf("만든 것"));
    expect(sec).toContain("등록하신 이메일로 로그인하시면 맡기신 프로젝트만 보이고, 프로젝트마다 현황판이 있습니다.");
    expect(sec).toContain("메일로 받은 링크를 누르면");
    expect(sec).toContain("다른 분은 볼 수 없고");
    expect(sec).toContain("새로 시작하는 프로젝트부터");
    for (const w of ["현황판 주소를 하나", "주소 하나를 열면"]) expect(sec).not.toContain(w);
  });
  it("does not promise what is not decided yet", () => {
    const sec = text.slice(text.indexOf('id="process"'), text.indexOf("만든 것"));
    for (const w of ["화요일", "금요일", "매일", "비밀번호", "선금", "잔금", "시간 안에"]) expect(sec).not.toContain(w);
  });
  it("has exactly one filled button and no quotes", () => {
    expect(text.match(/class="btn"/g)).toHaveLength(1);
    expect(text).not.toContain("<blockquote");
  });
});
