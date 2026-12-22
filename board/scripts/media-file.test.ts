import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkMedia, SIZE_LIMIT } from "./media-file.ts";
import { solidPng } from "./png.ts";
import { EXAMPLE_DIR } from "./seed.ts";

const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");

/** PNG 의 IEND 앞에 덩이 하나를 끼워 넣는다. */
function withPngChunk(png: Uint8Array, type: string, data: string): Uint8Array {
  const body = Buffer.from(data, "latin1");
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
  const cut = png.length - 12;
  return Buffer.concat([png.subarray(0, cut), head, body, tail, png.subarray(cut)]);
}

function segment(marker: number, data: string): Buffer {
  const body = Buffer.from(data, "latin1");
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/** 가장 작은 JPEG 모양: 머리, 부가 정보 덩이들, 크기 덩이, 그림 자료. */
function jpegWith(extra: Buffer[]): Buffer {
  const sof = Buffer.concat([Buffer.from([0xff, 0xc0, 0, 11, 8]), Buffer.from([0x03, 0x48, 0x01, 0x90]), Buffer.from([1, 1, 0x11, 0])]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0"),
    ...extra,
    sof,
    Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]),
  ]);
}

function riffChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(type, 0, "ascii");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);
}

function webpWith(chunks: Buffer[]): Buffer {
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "ascii");
  head.writeUInt32LE(4 + body.length, 4);
  head.write("WEBP", 8, "ascii");
  return Buffer.concat([head, body]);
}

describe("그림의 부가 정보 지우기", () => {
  it("PNG: 글자 정보 · EXIF · 고친 시각을 지우고, 그림과 크기는 그대로", () => {
    const clean = solidPng(40, 84, [1, 2, 3]);
    let dirty = withPngChunk(clean, "tEXt", "Comment\0찍은 곳: secret-place");
    dirty = withPngChunk(dirty, "eXIf", "GPS secret-place");
    dirty = withPngChunk(dirty, "iTXt", "XML:com.adobe.xmp\0secret-place");
    dirty = withPngChunk(dirty, "tIME", "\x07\xea\x0b\x14\x0a\x00\x00");
    expect(text(dirty)).toContain("secret-place");

    const out = checkMedia("shot.png", dirty);
    expect(text(out.bytes)).not.toContain("secret-place");
    expect(Buffer.from(out.bytes).equals(Buffer.from(clean))).toBe(true);
    expect([out.w, out.h, out.kind, out.contentType]).toEqual([40, 84, "image", "image/png"]);
    expect(out.stripped).toBe(dirty.length - clean.length);
  });

  it("PNG: 색 정보 덩이(gAMA)는 지우지 않는다", () => {
    const withGamma = withPngChunk(solidPng(2, 2, [0, 0, 0]), "gAMA", "\0\0\xb1\x8f");
    const out = checkMedia("a.png", withGamma);
    expect(text(out.bytes)).toContain("gAMA");
    expect(out.stripped).toBe(0);
  });

  it("JPEG: EXIF · XMP(APP1), IPTC(APP13), 주석을 지우고 크기를 읽는다", () => {
    const dirty = jpegWith([segment(0xe1, "Exif\0\0GPS secret-place"), segment(0xed, "Photoshop secret-place"), segment(0xfe, "secret-place")]);
    const out = checkMedia("photo.JPG", dirty);
    expect(text(out.bytes)).not.toContain("secret-place");
    expect(Buffer.from(out.bytes).equals(jpegWith([]))).toBe(true);
    expect([out.w, out.h, out.contentType]).toEqual([400, 840, "image/jpeg"]);
  });

  it("WebP: EXIF · XMP 덩이를 지우고, 머리의 「있음」 표시를 끄고, 전체 크기를 다시 적는다", () => {
    const vp8x = Buffer.from([0x0c | 0x10, 0, 0, 0, 0x8f, 0x01, 0, 0x47, 0x03, 0]); // 400 x 840
    const dirty = webpWith([
      riffChunk("VP8X", vp8x),
      riffChunk("VP8 ", Buffer.from("그림 자료")),
      riffChunk("EXIF", Buffer.from("GPS secret-place")),
      riffChunk("XMP ", Buffer.from("<x>secret-place</x>")),
    ]);
    const out = checkMedia("shot.webp", dirty);
    expect(text(out.bytes)).not.toContain("secret-place");
    expect([out.w, out.h]).toEqual([400, 840]);
    expect(out.bytes[20] & 0x0c).toBe(0);
    expect(out.bytes[20] & 0x10).toBe(0x10);
    expect(Buffer.from(out.bytes).readUInt32LE(4)).toBe(out.bytes.length - 8);
  });
});

describe("받지 않는 파일", () => {
  it.each(["a.svg", "a.gif", "a.mov", "a.heic", "a.html", "a", "a.png.exe", "a.js", "a.apk", "a.xlsm", "a.docm", "a.doc", "a.pdf.exe"])("종류가 다른 %s", (name) => {
    expect(() => checkMedia(name, solidPng(1, 1, [0, 0, 0]))).toThrow(/받지 않는 파일 종류입니다/);
  });

  it("한도를 넘는 그림(2MB) · 영상(20MB)", () => {
    expect(() => checkMedia("big.png", new Uint8Array(SIZE_LIMIT.image + 1))).toThrow(/파일이 너무 큽니다.*그림은 2MB 까지/);
    expect(() => checkMedia("big.mp4", new Uint8Array(SIZE_LIMIT.video + 1))).toThrow(/파일이 너무 큽니다.*영상은 20MB 까지/);
  });

  it("이름과 내용이 다른 파일: png 라는 이름의 다른 것, 영상이라는 이름의 그림", () => {
    expect(() => checkMedia("a.png", Buffer.from("<svg onload=alert(1)>".padEnd(64)))).toThrow(/PNG 파일이 아닙니다/);
    expect(() => checkMedia("a.jpg", solidPng(1, 1, [0, 0, 0]))).toThrow(/JPEG 파일이 아닙니다/);
    expect(() => checkMedia("a.webp", solidPng(1, 1, [0, 0, 0]))).toThrow(/WebP 파일이 아닙니다/);
    expect(() => checkMedia("a.mp4", solidPng(1, 1, [0, 0, 0]))).toThrow(/mp4 영상 파일이 아닙니다/);
    expect(() => checkMedia("a.webm", solidPng(1, 1, [0, 0, 0]))).toThrow(/webm 영상 파일이 아닙니다/);
  });

  it("빈 파일 · 잘린 파일", () => {
    expect(() => checkMedia("a.png", new Uint8Array(0))).toThrow(/빈 파일입니다/);
    expect(() => checkMedia("a.png", solidPng(4, 4, [0, 0, 0]).subarray(0, 50))).toThrow(/중간에 잘렸습니다/);
  });
});

describe("첨부 파일", () => {
  const pdf = Buffer.from("%PDF-1.4\n%%EOF");
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2]);

  it("PDF 와 그 밖의 파일을 종류에 맞게, 바이트는 그대로 받는다", () => {
    expect(checkMedia("a.PDF", pdf)).toEqual({ kind: "pdf", contentType: "application/pdf", bytes: pdf, stripped: 0 });
    for (const name of ["a.zip", "a.xlsx", "a.docx", "a.pptx", "a.hwpx"]) expect(checkMedia(name, zip), name).toMatchObject({ kind: "file", bytes: zip });
    expect(checkMedia("a.hwp", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])).kind).toBe("file");
    expect(checkMedia("a.csv", Buffer.from("이름,수\n빵,3")).contentType).toBe("text/csv");
  });

  it("이름만 바꾼 파일과 한도(20MB)를 넘는 파일은 받지 않는다", () => {
    expect(() => checkMedia("a.pdf", zip)).toThrow(/pdf 파일이 아닙니다/);
    for (const name of ["a.zip", "a.docx", "a.hwp"]) expect(() => checkMedia(name, pdf), name).toThrow(/내용이 확장자와 다릅니다/);
    expect(() => checkMedia("a.txt", Buffer.from([0x4d, 0x5a, 0, 1]))).toThrow(/txt 파일이 아닙니다/);
    expect(() => checkMedia("a.pdf", new Uint8Array(SIZE_LIMIT.pdf + 1))).toThrow(/PDF는 20MB 까지/);
    expect(() => checkMedia("a.zip", new Uint8Array(SIZE_LIMIT.file + 1))).toThrow(/첨부 파일은 20MB 까지/);
  });
});

describe("예시 폴더의 파일", () => {
  const dir = resolve(EXAMPLE_DIR, "media");

  it("전부 받는 종류이고 한도 안이며, 그림에는 지울 부가 정보가 없다", () => {
    const names = readdirSync(dir);
    expect(names.length).toBeGreaterThanOrEqual(14);
    for (const name of names) {
      const out = checkMedia(name, readFileSync(resolve(dir, name)));
      if (out.kind === "image") expect(out.stripped, name).toBe(0);
    }
  });

  it("영상은 그대로 올린다(부가 정보를 지우지 않는다)", () => {
    const bytes = readFileSync(resolve(dir, "time.webm"));
    const out = checkMedia("time.webm", bytes);
    expect([out.kind, out.contentType, out.stripped, out.bytes.length]).toEqual(["video", "video/webm", 0, bytes.length]);
  });
});
