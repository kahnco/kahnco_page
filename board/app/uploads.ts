import { cleanUploadName, UPLOAD_FILE_NAME, UPLOAD_KEY, UPLOAD_LIMITS, uploadFilePath } from "../model";

// 고객이 「진행해 주실 절차」의 파일 받는 단계에 올리는 파일. 여기는 계산만 한다(올리고 받는 것은 sendUpload.ts).
// 한도와 이름 모양은 규칙(storage.rules · firestore.rules)과 같다. 화면이 먼저 걸러, 규칙에 거절되기 전에 쉬운 말로 알린다.

/** 저장소에 놓을 때의 종류. 무엇을 올리든 이것 하나다(받는 쪽 브라우저가 화면 안에서 열지 않게). */
export const OCTET = "application/octet-stream";

/** 파일 고르기 창에 걸 확장자 목록. */
export const ACCEPT = UPLOAD_LIMITS.exts.map((e) => `.${e}`).join(",");

/** 안내 문구에 쓰는 형식 목록. */
export const KINDS_TEXT = UPLOAD_LIMITS.exts.filter((e) => e !== "jpeg").join(", ");

export type UploadProblem = "empty" | "size" | "type";

/** 확장자(소문자). 없으면 빈 글자. */
export function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** 올릴 수 있는 파일인가. 문제가 없으면 null. */
export function checkUpload(file: { name: string; size: number }): UploadProblem | null {
  if (!(UPLOAD_LIMITS.exts as readonly string[]).includes(extOf(file.name))) return "type";
  if (file.size <= 0) return "empty";
  if (file.size > UPLOAD_LIMITS.bytes) return "size";
  return null;
}

/** 문제를 고객에게 알리는 한 줄. */
export function problemText(name: string, problem: UploadProblem | "failed"): string {
  switch (problem) {
    case "type":
      return `${name} 파일은 받을 수 없는 형식입니다. ${KINDS_TEXT} 파일로 올려 주세요.`;
    case "size":
      return `${name} 파일은 50MB 가 넘어 올릴 수 없습니다. 나누거나 줄여서 올려 주세요.`;
    case "empty":
      return `${name} 파일은 내용이 비어 있습니다.`;
    case "failed":
      return `${name} 파일을 올리지 못했습니다. 잠시 뒤에 다시 해 주세요.`;
  }
}

/** 고객 컴퓨터의 원래 이름을 적어 둘 모양으로(model.ts 의 cleanUploadName — 운영 스크립트와 같은 것). */
export const cleanName = cleanUploadName;

/** 저장소의 파일 이름: 「올린 시각 13자리-영문 숫자 이름.확장자」. 한글 이름은 영문 부분만 남고, 없으면 시각만. */
export function storedName(name: string, now: number): string {
  const ext = extOf(name);
  const base = name
    .slice(0, name.length - ext.length - 1)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `${String(Math.floor(now)).padStart(13, "0").slice(-13)}-${base}.${ext}`;
}

/** 내려받기 머리(Content-Disposition). 원래 이름은 UTF-8 로, 옛 브라우저용 이름은 영문으로. */
export function attachmentHeader(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const utf8 = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

export interface UploadView {
  id: string;
  stepKey: string;
  /** Storage 경로. 이 프로젝트의 그 단계 폴더 안의 것만. */
  path: string;
  name: string;
  size: number;
  byName: string;
  byEmail: string;
  /** 올린 시각(밀리초). 서버 시각을 아직 모르면 화면의 시각. */
  at: number;
}

/** 문서 하나를 화면이 쓰는 모양으로. 모양이 다르면 null(경로를 지어내 다른 파일을 가리키지 못한다). */
export function toUpload(projectId: string, id: string, v: Record<string, unknown>, at: number): UploadView | null {
  const { stepKey, file, name, size } = v;
  if (typeof stepKey !== "string" || !UPLOAD_KEY.test(stepKey)) return null;
  if (typeof file !== "string" || !UPLOAD_FILE_NAME.test(file)) return null;
  if (typeof name !== "string" || name === "" || typeof size !== "number" || !(size > 0)) return null;
  return {
    id,
    stepKey,
    path: uploadFilePath(projectId, stepKey, file),
    name: cleanName(name),
    size,
    byName: typeof v.byName === "string" ? v.byName : "",
    byEmail: typeof v.byEmail === "string" ? v.byEmail : "",
    at,
  };
}

/** 단계마다 모은다. 새로 올린 것이 위로. */
export function uploadsByStep(list: readonly UploadView[]): Record<string, UploadView[]> {
  const out: Record<string, UploadView[]> = {};
  for (const u of [...list].sort((a, b) => b.at - a.at)) (out[u.stepKey] ??= []).push(u);
  return out;
}
