// 에뮬레이터에 지어낸 관리자 1명 · 고객 2곳 · 등록된 사람 6명(계정이 있는 4명 + 아직 가입하지 않은 2명)
// · 등록 안 된 계정 1개 · 프로젝트 3개를 넣는다.
// 쓰는 법: 에뮬레이터를 띄운 뒤(yarn board:emulators) yarn board:seed
// 에뮬레이터가 아니면 아무것도 하지 않고 멈춘다(emulator.ts 의 잠금 장치).

import { fileURLToPath, pathToFileURL } from "node:url";
import {
  assertEmulatorsRunning,
  assertStorageRunning,
  clearAll,
  createAccount,
  readTarget,
  setDocument,
  uploadFileIfChanged,
  type EmulatorTarget,
} from "./emulator.ts";
import { emailKey, mediaFilePath } from "../model.ts";
import {
  ADMIN,
  CLIENTS,
  EXAMPLE_PUBLISHED_AT,
  INVITED,
  INVITED_B,
  PAST_ANSWERS,
  PEOPLE,
  PROJECT_A1,
  PROJECTS,
  STRANGER,
} from "./fixtures.ts";
import { solidPng } from "./png.ts";
import { publishDir } from "./publish.ts";

/** 예시 프로젝트 폴더(판 파일 + 그림). 씨앗은 이 폴더를 「판 올리기」로 올린다. */
export const EXAMPLE_DIR = fileURLToPath(new URL("../examples/motungi-order-app", import.meta.url));
const EXAMPLE_PROJECT = PROJECT_A1;

export async function seed(target: EmulatorTarget = readTarget()): Promise<void> {
  await assertEmulatorsRunning(target);
  await assertStorageRunning(target);
  await clearAll(target);
  // 저장소의 파일은 지우지 않는다. 같은 경로에 다시 올리면 바뀌고, 문서가 가리키지 않는 파일은 화면에 나오지 않는다.
  // (Storage 에뮬레이터는 받고 있는 파일이 그 사이에 지워지면 통째로 멈춘다. 15.5.1 에서 겪음.)

  const now = new Date();

  for (const c of CLIENTS) {
    await setDocument(target, `boardClients/${c.id}`, { name: c.name, active: true, createdAt: now });
  }

  // 등록: 사람 문서의 번호는 이메일이다. 계정이 있든 없든 등록은 같은 모양이다.
  for (const p of [...Object.values(PEOPLE), INVITED, INVITED_B]) {
    const key = emailKey(p.email);
    await setDocument(target, `boardPeople/${key}`, {
      email: key,
      name: p.name,
      clientId: p.clientId,
      clientName: p.clientName,
      active: p.active,
      createdAt: now,
    });
  }

  // 로그인 계정(이메일 인증을 마친 상태). INVITED 두 사람은 계정을 만들지 않는다.
  for (const p of Object.values(PEOPLE)) await createAccount(target, p);
  // 계정만 있고 등록은 없다.
  await createAccount(target, STRANGER);
  // 관리자: 계정(인증됨) + 관리자 명단의 문서. 고객 명단(boardPeople)에는 넣지 않는다.
  await createAccount(target, ADMIN);
  await setDocument(target, `boardAdmins/${emailKey(ADMIN.email)}`, { email: emailKey(ADMIN.email), createdAt: now });

  for (const pj of PROJECTS) {
    const base = `boardProjects/${pj.id}`;
    await setDocument(target, base, {
      clientId: pj.clientId,
      title: pj.title,
      state: pj.state,
      headline: pj.headline,
      week: pj.week,
      weeksTotal: pj.weeksTotal,
      askOpen: pj.askOpen,
      updatedAt: now,
      deliveredAt: pj.deliveredAt ? new Date(pj.deliveredAt) : null,
      memberEmails: pj.memberEmails.map(emailKey),
    });
    // 예시 폴더가 있는 프로젝트의 항목 · 그림은 아래에서 판 올리기로 넣는다.
    if (pj.id === EXAMPLE_PROJECT) continue;
    for (const it of pj.items) {
      await setDocument(target, `${base}/items/${it.id}`, {
        kind: it.kind,
        title: it.title,
        body: "",
        when: it.when,
        order: it.order,
        mediaIds: it.mediaIds ?? [],
        before: it.before,
        after: it.after,
        why: it.why,
        options: it.options,
        due: it.due,
      });
    }
    for (const m of pj.media) {
      // 그림 자리: 한 색으로 채운 작은 그림.
      const path = mediaFilePath(pj.id, `${m.id}.png`);
      await uploadFileIfChanged(target, path, solidPng(200, 420, [232, 232, 237]), "image/png");
      await setDocument(target, `${base}/media/${m.id}`, {
        path,
        type: "image",
        w: 200,
        h: 420,
        caption: m.caption,
      });
    }
  }

  // 예시 프로젝트(모퉁이빵집 예약 주문 앱)는 판 올리기로 채운다. 실제로 판을 올리는 길과 같은 길이다.
  await publishDir(target, EXAMPLE_DIR, { now: new Date(EXAMPLE_PUBLISHED_AT) });

  // 예전에 받아 둔 답(「끝난 일」에 보인다). 답은 고객이 만드는 것이라 판 올리기는 쓰지 않는다. 씨앗만 지어내어 넣는다.
  for (const a of PAST_ANSWERS) {
    await setDocument(target, `boardProjects/${a.projectId}/answers/${a.id}`, {
      itemId: a.itemId,
      choice: a.choice,
      memo: a.memo,
      byUid: a.by.uid,
      byEmail: emailKey(a.by.email),
      byName: a.by.name,
      at: new Date(a.at),
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = readTarget();
  seed(target).then(
    () => {
      console.log(`에뮬레이터(${target.projectId})에 지어낸 자료를 넣었습니다.`);
      for (const p of Object.values(PEOPLE)) {
        console.log(`  ${p.email}  /  ${p.password}  (${p.name}${p.active ? "" : ", 꺼 둔 사람"})`);
      }
      console.log(`  ${STRANGER.email}  /  ${STRANGER.password}  (가입은 했지만 등록되지 않은 계정)`);
      console.log(`  ${ADMIN.email}  /  ${ADMIN.password}  (관리자)`);
      console.log("등록만 해 두고 아직 가입하지 않은 이메일 (화면에서 회원가입해 보세요)");
      for (const p of [INVITED, INVITED_B]) console.log(`  ${p.email}  (${p.name}, ${p.clientName})`);
    },
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
