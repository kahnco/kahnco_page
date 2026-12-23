import { describe, expect, it } from "vitest";
import { UPLOAD_FILE_NAME } from "../model";
import { attachmentHeader, checkUpload, cleanName, extOf, problemText, storedName, toUpload, uploadsByStep } from "./uploads";

const NOW = 1766480000123;

describe("고객이 올리는 파일", () => {
  it("허용한 형식 · 크기만 통과한다(규칙과 같은 한도)", () => {
    for (const n of ["a.pdf", "b.XLSX", "c.xls", "d.csv", "e.docx", "f.hwp", "g.png", "h.JPG", "i.jpeg", "j.svg", "k.ai", "l.eps", "m.zip"]) {
      expect(checkUpload({ name: n, size: 10 })).toBeNull();
    }
    for (const n of ["a.html", "b.exe", "c", ".zip", "d.pdf.js", "e.psd", "f.hwpx"]) expect(checkUpload({ name: n, size: 10 })).toBe("type");
    expect(checkUpload({ name: "a.zip", size: 50 * 1024 * 1024 })).toBeNull();
    expect(checkUpload({ name: "a.zip", size: 50 * 1024 * 1024 + 1 })).toBe("size");
    expect(checkUpload({ name: "a.zip", size: 0 })).toBe("empty");
  });

  it("저장소 이름은 규칙이 받는 모양이다: 시각 13자리-영문 숫자.확장자(소문자)", () => {
    for (const n of ["로고 최종.SVG", "Brand Guide (v2).pdf", "a".repeat(80) + ".zip", "---.png", "사업자등록증.jpeg", "x.y.z.csv"]) {
      const s = storedName(n, NOW);
      expect(s).toMatch(UPLOAD_FILE_NAME);
      expect(s.startsWith("1766480000123-")).toBe(true);
    }
    expect(storedName("Brand Guide (v2).pdf", NOW)).toBe("1766480000123-brand-guide-v2.pdf");
    expect(storedName("로고 최종.SVG", NOW)).toBe("1766480000123-.svg");
  });

  it("원래 이름에서 숨은 글자 · 폴더 구분을 빼고 200자로 줄인다(확장자는 남긴다)", () => {
    expect(cleanName("a/b\\c:로고\u202Egpj.exe.png")).toBe("abc로고gpj.exe.png");
    const long = cleanName("가".repeat(300) + ".pdf");
    expect([long.length, extOf(long)]).toEqual([200, "pdf"]);
    expect(cleanName("\u0000")).toBe("file");
  });

  it("내려받기 머리는 언제나 attachment 이고 한글 이름을 UTF-8 로 싣는다", () => {
    const h = attachmentHeader("로고 \"최종\".svg");
    expect(h).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    expect(decodeURIComponent(h.split("UTF-8''")[1])).toBe("로고 \"최종\".svg");
    expect(h.split(";")[1]).not.toMatch(/[가-힣]/);
  });

  it("문서를 화면 모양으로: 모양이 틀린 것은 버리고, 경로는 그 프로젝트의 그 단계 폴더로만 만든다", () => {
    const ok = toUpload("pidpidpidpidpidpidpi", "u1", { stepKey: "brand-files", file: "1766480000123-logo.svg", name: "로고.svg", size: 5, byName: "한가람" }, NOW);
    expect(ok?.path).toBe("boardProjects/pidpidpidpidpidpidpi/uploads/brand-files/1766480000123-logo.svg");
    expect(toUpload("p", "u", { stepKey: "../media", file: "1766480000123-a.svg", name: "a", size: 1 }, 0)).toBeNull();
    expect(toUpload("p", "u", { stepKey: "s", file: "../../media/a.png", name: "a", size: 1 }, 0)).toBeNull();
    expect(toUpload("p", "u", { stepKey: "s", file: "1766480000123-a.svg", name: "", size: 1 }, 0)).toBeNull();
    expect(toUpload("p", "u", { stepKey: "s", file: "1766480000123-a.svg", name: "a", size: 0 }, 0)).toBeNull();
  });

  it("단계마다 모으고 새것이 위로 온다", () => {
    const u = (id: string, stepKey: string, at: number) => ({ id, stepKey, path: "", name: id, size: 1, byName: "", byEmail: "", at });
    expect(uploadsByStep([u("a", "s1", 1), u("b", "s2", 2), u("c", "s1", 3)])).toEqual({ s1: [u("c", "s1", 3), u("a", "s1", 1)], s2: [u("b", "s2", 2)] });
  });

  it("안내 문구는 쉬운 존댓말이고 낫표 · 이모지가 없다", () => {
    for (const p of ["type", "size", "empty", "failed"] as const) {
      const t = problemText("로고.psd", p);
      expect(t).toMatch(/(니다|세요)\.$/);
      expect(t).not.toMatch(/[「」『』]|\p{Extended_Pictographic}/u);
    }
  });
});
