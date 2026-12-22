// 올릴 그림 · 영상 · 첨부 파일을 살핀다: 종류, 크기 한도, 가로 · 세로, 그리고 그림에 묻어 있는 부가 정보 지우기.
// 새 의존성 없이 파일의 바이트를 직접 읽는다.
//
// 지우는 것 — 찍은 기기 · 위치 · 시각 · 편집 프로그램 같은 부가 정보
//   PNG : tEXt · zTXt · iTXt(글자 정보, XMP), eXIf(EXIF), tIME(고친 시각)
//   JPEG: APP1(EXIF · XMP), APP13(IPTC · 포토샵), COM(주석)
//   WebP: EXIF, XMP 덩이(그리고 머리 덩이의 「있음」 표시)
// 지우지 않는 것 — 색 정보(ICC, gAMA 등)와 그림 자체. 그림을 다시 그리거나 줄이지는 않는다.
// 영상(mp4 · webm)의 부가 정보는 지우지 않는다. 화면 녹화가 아닌 영상(휴대폰으로 찍은 것)은 올리지 않는다.
// PDF · 문서 · 압축 파일의 부가 정보(문서 제목 · 지은이 등)도 지우지 않는다. 받는 사람에게 그대로 보이므로 올리기 전에 살핀다.
// JPEG 의 EXIF 를 지우면 「돌려서 보여 주라」는 표시도 함께 사라진다. 화면 캡처에는 그 표시가 없다.

export type MediaKind = "image" | "video" | "pdf" | "file";

export interface MediaFormat {
  kind: MediaKind;
  contentType: string;
}

/**
 * 받는 파일 종류. 이 밖의 확장자(svg · gif · mov · heic …)는 받지 않는다.
 * 첨부도 정해 둔 것만 받는다. 열면 코드가 도는 것(html · svg · js · exe · apk, 매크로가 든 xlsm · docm)과 옛 문서(doc · xls · ppt)는 받지 않는다.
 */
export const FORMATS: Record<string, MediaFormat> = {
  png: { kind: "image", contentType: "image/png" },
  jpg: { kind: "image", contentType: "image/jpeg" },
  jpeg: { kind: "image", contentType: "image/jpeg" },
  webp: { kind: "image", contentType: "image/webp" },
  mp4: { kind: "video", contentType: "video/mp4" },
  webm: { kind: "video", contentType: "video/webm" },
  pdf: { kind: "pdf", contentType: "application/pdf" },
  zip: { kind: "file", contentType: "application/zip" },
  xlsx: { kind: "file", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  docx: { kind: "file", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  pptx: { kind: "file", contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  hwp: { kind: "file", contentType: "application/x-hwp" },
  hwpx: { kind: "file", contentType: "application/hwp+zip" },
  csv: { kind: "file", contentType: "text/csv" },
  txt: { kind: "file", contentType: "text/plain" },
};

/** 「받지 않는 파일 종류입니다」 뒤에 붙는 말. */
export const ACCEPTED = "그림은 png · jpg · webp, 영상은 mp4 · webm, 첨부는 pdf · zip · xlsx · docx · pptx · hwp · hwpx · csv · txt 만 받습니다.";
const KIND_NAME: Record<MediaKind, string> = { image: "그림은", video: "영상은", pdf: "PDF는", file: "첨부 파일은" };

/** 파일 하나의 크기 한도(바이트). */
export const SIZE_LIMIT: Record<MediaKind, number> = {
  image: 2 * 1024 * 1024,
  video: 20 * 1024 * 1024,
  pdf: 20 * 1024 * 1024,
  file: 20 * 1024 * 1024,
};

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

export interface CheckedMedia {
  kind: MediaKind;
  contentType: string;
  /** 올릴 바이트. 그림은 부가 정보를 지운 것, 나머지는 그대로. */
  bytes: Uint8Array;
  /** 그림의 가로 · 세로(픽셀). 영상은 읽지 않는다(board.json 에 적는다). 첨부에는 없다. */
  w?: number;
  h?: number;
  /** 지운 부가 정보의 바이트 수. */
  stripped: number;
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const u32be = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const u16be = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function png(b: Uint8Array) {
  if (b.length < 33 || PNG_SIG.some((v, i) => b[i] !== v) || ascii(b, 12, 4) !== "IHDR") {
    throw new Error("PNG 파일이 아닙니다(머리 부분이 다릅니다).");
  }
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  let at = 8;
  let ended = false;
  while (at + 12 <= b.length) {
    const len = u32be(b, at);
    const type = ascii(b, at + 4, 4);
    const end = at + 12 + len;
    if (end > b.length) throw new Error("PNG 파일이 중간에 잘렸습니다.");
    if (!PNG_DROP.has(type)) keep.push(b.subarray(at, end));
    at = end;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended) throw new Error("PNG 파일이 중간에 잘렸습니다.");
  return { bytes: concat(keep), w: u32be(b, 16), h: u32be(b, 20) };
}

function jpeg(b: Uint8Array) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) throw new Error("JPEG 파일이 아닙니다(머리 부분이 다릅니다).");
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let at = 2;
  let w = 0;
  let h = 0;
  for (;;) {
    if (at + 4 > b.length || b[at] !== 0xff) throw new Error("JPEG 파일을 읽을 수 없습니다.");
    const marker = b[at + 1];
    if (marker === 0xda) {
      // 그림 자료의 시작. 여기부터 끝까지는 그대로 둔다.
      keep.push(b.subarray(at));
      break;
    }
    const len = u16be(b, at + 2);
    const end = at + 2 + len;
    if (len < 2 || end > b.length) throw new Error("JPEG 파일이 중간에 잘렸습니다.");
    const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof && len >= 7) {
      h = u16be(b, at + 5);
      w = u16be(b, at + 7);
    }
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!drop) keep.push(b.subarray(at, end));
    at = end;
  }
  if (w === 0 || h === 0) throw new Error("JPEG 파일에서 크기를 읽을 수 없습니다.");
  return { bytes: concat(keep), w, h };
}

function webp(b: Uint8Array) {
  if (b.length < 20 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") {
    throw new Error("WebP 파일이 아닙니다(머리 부분이 다릅니다).");
  }
  const keep: Uint8Array[] = [];
  let at = 12;
  let w = 0;
  let h = 0;
  while (at + 8 <= b.length) {
    const type = ascii(b, at, 4);
    const len = u32le(b, at + 4);
    const end = at + 8 + len + (len % 2);
    if (at + 8 + len > b.length) throw new Error("WebP 파일이 중간에 잘렸습니다.");
    const data = at + 8;
    if (type === "VP8X" && len >= 10) {
      w = 1 + (b[data + 4] | (b[data + 5] << 8) | (b[data + 6] << 16));
      h = 1 + (b[data + 7] | (b[data + 8] << 8) | (b[data + 9] << 16));
      const chunk = b.slice(at, Math.min(end, b.length));
      // EXIF(0x08) · XMP(0x04) 가 「있음」이라는 표시를 끈다.
      chunk[8] &= ~0x0c;
      keep.push(chunk);
    } else if (type === "EXIF" || type === "XMP ") {
      // 버린다.
    } else {
      if (type === "VP8 " && w === 0 && len >= 10) {
        w = (b[data + 6] | (b[data + 7] << 8)) & 0x3fff;
        h = (b[data + 8] | (b[data + 9] << 8)) & 0x3fff;
      }
      if (type === "VP8L" && w === 0 && len >= 5 && b[data] === 0x2f) {
        const bits = u32le(b, data + 1);
        w = 1 + (bits & 0x3fff);
        h = 1 + ((bits >> 14) & 0x3fff);
      }
      keep.push(b.subarray(at, Math.min(end, b.length)));
    }
    at = end;
  }
  if (w === 0 || h === 0) throw new Error("WebP 파일에서 크기를 읽을 수 없습니다.");
  const body = concat(keep);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  const size = 4 + body.length;
  head[4] = size & 0xff;
  head[5] = (size >> 8) & 0xff;
  head[6] = (size >> 16) & 0xff;
  head[7] = (size >>> 24) & 0xff;
  return { bytes: concat([head, body]), w, h };
}

function video(b: Uint8Array, ext: string): void {
  const ok =
    ext === "mp4"
      ? b.length >= 12 && ascii(b, 4, 4) === "ftyp"
      : b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  if (!ok) throw new Error(`${ext} 영상 파일이 아닙니다(머리 부분이 다릅니다).`);
}

const startsWith = (b: Uint8Array, sig: number[]) => b.length >= sig.length && sig.every((v, i) => b[i] === v);

/** 첨부의 머리 부분이 확장자와 맞는가. 이름만 바꾼 파일을 거른다. */
function attachment(b: Uint8Array, ext: string): void {
  let ok: boolean;
  if (ext === "pdf") ok = startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
  else if (ext === "hwp") ok = startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  else if (ext === "csv" || ext === "txt") ok = !b.includes(0); // 글자 파일에는 0 바이트가 없다
  else ok = startsWith(b, [0x50, 0x4b, 0x03, 0x04]); // zip 과, 속이 zip 인 문서들
  if (!ok) throw new Error(`${ext} 파일이 아닙니다(내용이 확장자와 다릅니다).`);
}

/**
 * 파일 하나를 살핀다. 받지 않는 종류 · 한도를 넘는 크기 · 이름과 내용이 다른 파일이면 예외(한국어 문장).
 * 그림이면 부가 정보를 지운 바이트와 가로 · 세로를 돌려준다.
 */
export function checkMedia(fileName: string, bytes: Uint8Array): CheckedMedia {
  const ext = extensionOf(fileName);
  const format = FORMATS[ext];
  if (!format) {
    throw new Error(`받지 않는 파일 종류입니다(.${ext || "확장자 없음"}). ${ACCEPTED}`);
  }
  const limit = SIZE_LIMIT[format.kind];
  if (bytes.length > limit) {
    throw new Error(
      `파일이 너무 큽니다(${(bytes.length / 1024 / 1024).toFixed(1)}MB). ${KIND_NAME[format.kind]} ${limit / 1024 / 1024}MB 까지입니다.`,
    );
  }
  if (bytes.length === 0) throw new Error("빈 파일입니다.");
  if (format.kind === "video") {
    video(bytes, ext);
    return { ...format, bytes, stripped: 0 };
  }
  if (format.kind !== "image") {
    attachment(bytes, ext);
    return { ...format, bytes, stripped: 0 };
  }
  const out = ext === "png" ? png(bytes) : ext === "webp" ? webp(bytes) : jpeg(bytes);
  return { ...format, bytes: out.bytes, w: out.w, h: out.h, stripped: bytes.length - out.bytes.length };
}
