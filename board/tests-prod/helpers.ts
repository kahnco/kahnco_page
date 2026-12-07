// 실제용 스크립트를 에뮬레이터에 대고 돌리는 시험의 도우미.
// 붙는 대상은 guard.ts 의 emulatorTestTarget 이 만든다(시험 실행기 안, demo- 이름, 내 컴퓨터 주소일 때만).
// 결과를 들여다볼 때는 에뮬레이터용 도우미(scripts/emulator.ts)의 REST 를 쓴다. 쓰는 쪽(Admin SDK)과 다른 길로 읽는다.

import { baseUrl, bucketOf, listDocuments, readTarget } from "../scripts/emulator.ts";
import { connect, type ProdConnection } from "../scripts/prod/connect.ts";
import { emulatorTestTarget } from "../scripts/prod/guard.ts";

export const emu = readTarget();
export const BUCKET = bucketOf(emu);

export function open(): ProdConnection {
  return connect(emulatorTestTarget(), BUCKET);
}

const STORAGE = `${baseUrl(emu.storage!)}/v0/b/${BUCKET}/o`;
const OWNER = { Authorization: "Bearer owner" };

/** 저장소의 파일들(이름 · 내용의 해시 · 종류 · 크기). prefix 로 시작하는 것만. */
export async function filesUnder(prefix: string): Promise<{ name: string; md5Hash: string; contentType: string; size: string }[]> {
  const names: string[] = [];
  let token = "";
  do {
    const res = await fetch(`${STORAGE}?prefix=${encodeURIComponent(prefix)}&maxResults=500${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, { headers: OWNER });
    const body = (await res.json()) as { items?: { name: string }[]; nextPageToken?: string };
    names.push(...(body.items ?? []).map((i) => i.name));
    token = body.nextPageToken ?? "";
  } while (token);
  const out = [];
  for (const name of names.sort()) {
    const meta = (await (await fetch(`${STORAGE}/${encodeURIComponent(name)}`, { headers: OWNER })).json()) as Record<string, string>;
    out.push({ name, md5Hash: meta.md5Hash, contentType: meta.contentType, size: String(meta.size) });
  }
  return out;
}

const sorted = async (path: string) => (await listDocuments(emu, path)).sort((a, b) => a.id.localeCompare(b.id));

/** 프로젝트 하나의 전부: 프로젝트 문서, 항목, 그림 정보, 답, 열람 기록, 파일. */
export async function projectSnapshot(projectId: string) {
  const base = `boardProjects/${projectId}`;
  return {
    project: (await sorted("boardProjects")).find((d) => d.id === projectId)?.fields ?? null,
    items: await sorted(`${base}/items`),
    media: await sorted(`${base}/media`),
    answers: await sorted(`${base}/answers`),
    events: await sorted(`${base}/events`),
    files: await filesUnder(`${base}/media/`),
  };
}

/** 에뮬레이터에 든 현황판 자료 전부(문서 · 파일 · 계정). 무엇이 남았는지 견줄 때 쓴다. */
export async function wholeSnapshot(conn: ProdConnection) {
  const projects = await sorted("boardProjects");
  const subs: Record<string, unknown> = {};
  for (const p of projects) {
    for (const sub of ["items", "media", "answers", "events"]) subs[`${p.id}/${sub}`] = await sorted(`boardProjects/${p.id}/${sub}`);
  }
  return {
    admins: await sorted("boardAdmins"),
    clients: await sorted("boardClients"),
    people: await sorted("boardPeople"),
    projects,
    subs,
    files: await filesUnder(""),
    users: (await conn.auth.listUsers()).users.map((u) => `${u.uid} ${u.email} ${u.emailVerified}`).sort(),
  };
}
