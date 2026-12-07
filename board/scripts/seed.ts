// 에뮬레이터에 지어낸 고객 2곳 · 사람 4명(+등록 안 된 계정 1개) · 프로젝트 3개를 넣는다.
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
import { CLIENTS, PEOPLE, PROJECTS, STRANGER } from "./fixtures.ts";

export async function seed(target: EmulatorTarget = readTarget()): Promise<void> {
  await assertEmulatorsRunning(target);
  await clearAll(target);

  const now = new Date();

  for (const c of CLIENTS) {
    await setDocument(target, `boardClients/${c.id}`, { name: c.name, active: true, createdAt: now });
  }

  for (const p of Object.values(PEOPLE)) {
    await createAccount(target, p);
    await setDocument(target, `boardPeople/${p.uid}`, {
      email: p.email,
      name: p.name,
      clientId: p.clientId,
      clientName: p.clientName,
      active: p.active,
      createdAt: now,
    });
  }
  // 계정만 있고 사람 문서는 없다.
  await createAccount(target, STRANGER);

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
      memberUids: pj.memberUids,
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
      console.log(`  ${STRANGER.email}  /  ${STRANGER.password}  (등록 안 된 계정)`);
    },
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
