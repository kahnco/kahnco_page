import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIVE_COUNT, LIVE_SERVICES, SERVICES, UPCOMING_SERVICES } from "./services";
import { PORTFOLIO, PORTFOLIO_COUNT } from "./portfolio";
import { careerYears, STORY, WAYS, LAYERS, STEPS, BOARD_ITEMS, BOARD_SHOTS, PROGRESS_EXAMPLE_HREF } from "./home";

const all = PORTFOLIO.flatMap((g) => g.items);

describe("services", () => {
  it("lists five services in story order", () => {
    expect(SERVICES.map((s) => s.name)).toEqual([
      "그래서요", "사주쿠키", "Atomic Demolition", "베라페이블", "더그아웃",
    ]);
  });
  it("splits live and upcoming", () => {
    expect(LIVE_COUNT).toBe(3);
    expect(LIVE_SERVICES.every((s) => s.status === "live")).toBe(true);
    expect(UPCOMING_SERVICES.map((s) => s.statusLabel)).toEqual(["비공개 베타 모집 중", "개발 중"]);
  });
  it("every screenshot exists in public/", () => {
    for (const s of SERVICES) {
      if (s.shot) expect(existsSync(join(__dirname, "../../public", s.shot.src)), s.shot.src).toBe(true);
    }
  });
});

describe("portfolio", () => {
  it("has 12 items including 쿠펀", () => {
    expect(PORTFOLIO_COUNT).toBe(12);
    const coufun = all.find((i) => i.title.startsWith("쿠펀"));
    expect(coufun?.period).toBe("의뢰 · 약 8개월 (실작업 약 2개월)");
  });
  it("축신 shows handover", () => {
    expect(all.find((i) => i.title === "축신")?.period).toBe("2024.12 ~ 2026.04 · 인수인계 완료");
  });
});

describe("home", () => {
  it("counts career years from 2021-08", () => {
    expect(careerYears(new Date(2026, 9, 19))).toBe(5);
    expect(careerYears(new Date(2026, 6, 31))).toBe(4);
    expect(careerYears(new Date(2026, 7, 1))).toBe(5);
  });
  it("has three story years, four layers, four ways", () => {
    expect(STORY.map((s) => s.year)).toEqual(["2021", "2024", "2026"]);
    expect(LAYERS.map((l) => l.name)).toEqual(["앱", "웹", "서버", "인프라"]);
    expect(WAYS).toHaveLength(4);
  });
});

describe("progress board", () => {
  const pub = join(__dirname, "../../public");
  it("has six steps and four board items", () => {
    expect(STEPS.map((s) => s.title)).toEqual([
      "상담", "견적과 범위 확정", "현황판으로 진행 보기", "확인 요청에 답하기", "중간 검수", "납품과 인수인계",
    ]);
    expect(BOARD_ITEMS.map((b) => b.name)).toEqual(["한 일", "하는 중", "확인해 주실 것", "남은 일"]);
  });
  it("preview shots exist in public/", () => {
    for (const s of Object.values(BOARD_SHOTS)) expect(existsSync(join(pub, s.src)), s.src).toBe(true);
  });
  it("example page is a static file that says it is invented and stays out of search", () => {
    const html = readFileSync(join(pub, PROGRESS_EXAMPLE_HREF), "utf8");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("가상의 「모퉁이빵집 예약 주문 앱」으로 꾸민 예시입니다. 실제 고객이 아니며");
    expect(html).toContain("실제 현황판은 등록하신 이메일로 로그인한 분만 볼 수 있습니다.");
    expect(html).not.toContain("시안");
    expect(html).not.toContain("화요일과 금요일");
  });
});
