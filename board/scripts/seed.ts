// 에뮬레이터에 지어낸 관리자 1명 · 고객 2곳 · 등록된 사람 6명(계정이 있는 4명 + 아직 가입하지 않은 2명)
// · 등록 안 된 계정 1개 · 프로젝트 3개를 넣는다.
// 쓰는 법: 에뮬레이터를 띄운 뒤(yarn board:emulators) yarn board:seed
// 에뮬레이터가 아니면 아무것도 하지 않고 멈춘다(emulator.ts 의 잠금 장치).

import { pathToFileURL } from "node:url";
import {
  assertEmulatorsRunning,
  clearAll,
  createAccount,
  readTarget,
  setDocument,
  type EmulatorTarget,
} from "./emulator.ts";
import { emailKey } from "../model.ts";
import { ADMIN, CLIENTS, INVITED, INVITED_B, PEOPLE, PROJECTS, STRANGER } from "./fixtures.ts";

export async function seed(target: EmulatorTarget = readTarget()): Promise<void> {
  await assertEmulatorsRunning(target);
  await clearAll(target);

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
      await setDocument(target, `${base}/media/${m.id}`, {
        path: `${base}/media/${m.id}.png`,
        type: m.type,
        w: 390,
        h: 844,
        caption: m.caption,
        seconds: m.seconds,
      });
    }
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
