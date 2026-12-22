import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { arrayRemove, doc, updateDoc } from "firebase/firestore";
import {
  deleteObject,
  getBytes,
  getMetadata,
  listAll,
  ref,
  updateMetadata,
  uploadBytes,
} from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLLECTIONS, mediaFilePath } from "../model";
import {
  ADMIN,
  ALL_PROJECTS,
  asAdmin,
  createEnv,
  MEDIA_FILE,
  PEOPLE,
  PROJECT_A1,
  PROJECT_A2,
  PROJECT_B1,
  seedFirestore,
  seedStorage,
  storageAnon,
  storageAs,
  STRANGER,
} from "./helpers";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
  await seedStorage(env);
});
beforeEach(async () => {
  // 멤버 여부는 Firestore 에서 읽으므로 시험마다 Firestore 를 처음 상태로 돌린다.
  await seedFirestore(env);
});
afterAll(async () => {
  await env.clearStorage();
  await env.cleanup();
});

const bytes = new Uint8Array([1, 2, 3]);
const file = (pid: string) => mediaFilePath(pid, MEDIA_FILE);

describe("6. 그림 · 영상은 그 프로젝트를 볼 수 있는 사람만 받는다", () => {
  it("자기 프로젝트의 파일을 받는다", async () => {
    const a1 = storageAs(env, PEOPLE.a1);
    const got = await assertSucceeds(getBytes(ref(a1, file(PROJECT_A1))));
    expect(got.byteLength).toBe(8);
    await assertSucceeds(getBytes(ref(a1, file(PROJECT_A2))));
    await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.b1), file(PROJECT_B1))));
  });

  it("로그인하지 않으면 어떤 파일도 받지 못한다", async () => {
    const anon = storageAnon(env);
    for (const pid of ALL_PROJECTS) {
      await assertFails(getBytes(ref(anon, file(pid))));
      await assertFails(getMetadata(ref(anon, file(pid))));
    }
    await assertFails(getBytes(ref(anon, "public/open.png")));
  });

  it("파일 주소를 로그인 없이 직접 열면 거절된다(공개 읽기 없음)", async () => {
    const r = ref(storageAnon(env), file(PROJECT_A1));
    const host = env.emulators.storage!;
    const url = `http://${host.host}:${host.port}/v0/b/${r.bucket}/o/${encodeURIComponent(r.fullPath)}`;
    const media = await fetch(`${url}?alt=media`);
    expect(media.status).toBe(403);
    const meta = await fetch(url);
    expect(meta.status).toBe(403);
  });

  it("다른 고객사 프로젝트의 파일은 받지 못한다", async () => {
    const a1 = storageAs(env, PEOPLE.a1);
    await assertFails(getBytes(ref(a1, file(PROJECT_B1))));
    await assertFails(getMetadata(ref(a1, file(PROJECT_B1))));
    await assertFails(getBytes(ref(storageAs(env, PEOPLE.b1), file(PROJECT_A1))));
  });

  it("첨부(PDF · 압축 파일)도 그림과 같다: 배정된 고객과 관리자만 받고, 다른 고객사 · 등록되지 않은 사람 · 로그인 없음은 거절된다", async () => {
    for (const [name, contentType] of [["f-contract.pdf", "application/pdf"], ["f-source.zip", "application/zip"]]) {
      const path = mediaFilePath(PROJECT_A1, name);
      await env.withSecurityRulesDisabled(async (ctx) => {
        await uploadBytes(ref(ctx.storage(), path), bytes, { contentType });
      });
      await assertSucceeds(getBytes(ref(storageAs(env, PEOPLE.a1), path)));
      await assertSucceeds(getBytes(ref(storageAs(env, ADMIN), path)));
      for (const s of [storageAs(env, PEOPLE.b1), storageAs(env, STRANGER), storageAnon(env)]) {
        await assertFails(getBytes(ref(s, path)));
        await assertFails(getMetadata(ref(s, path)));
      }
    }
  });

  it("같은 고객사여도 목록에 없는 프로젝트의 파일은 받지 못한다", async () => {
    await assertFails(getBytes(ref(storageAs(env, PEOPLE.a2), file(PROJECT_A2))));
  });

  it("등록되지 않은 사람은 받지 못한다", async () => {
    const s = storageAs(env, STRANGER);
    for (const pid of ALL_PROJECTS) {
      await assertFails(getBytes(ref(s, file(pid))));
    }
  });

  it("목록에서 빠지면 같은 로그인으로도 바로 받지 못한다", async () => {
    const a2 = storageAs(env, PEOPLE.a2);
    await assertSucceeds(getBytes(ref(a2, file(PROJECT_A1))));
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.projects, PROJECT_A1), {
        memberEmails: arrayRemove(PEOPLE.a2.email),
      });
    });
    await assertFails(getBytes(ref(a2, file(PROJECT_A1))));
  });

  it("사람을 잠그면(active=false) 받지 못한다", async () => {
    const a1 = storageAs(env, PEOPLE.a1);
    await assertSucceeds(getBytes(ref(a1, file(PROJECT_A1))));
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.people, PEOPLE.a1.email), { active: false });
    });
    await assertFails(getBytes(ref(a1, file(PROJECT_A1))));
  });

  it("실수로 다른 고객사 사람을 목록에 넣어도 고객사가 다르면 받지 못한다", async () => {
    await asAdmin(env, async (admin) => {
      await updateDoc(doc(admin, COLLECTIONS.projects, PROJECT_B1), {
        memberEmails: [PEOPLE.b1.email, PEOPLE.a1.email],
      });
    });
    await assertFails(getBytes(ref(storageAs(env, PEOPLE.a1), file(PROJECT_B1))));
  });

  it("폴더 목록은 자기 프로젝트여도 볼 수 없다", async () => {
    const a1 = storageAs(env, PEOPLE.a1);
    await assertFails(listAll(ref(a1, `${COLLECTIONS.projects}/${PROJECT_A1}/media`)));
    await assertFails(listAll(ref(a1, COLLECTIONS.projects)));
    await assertFails(listAll(ref(a1)));
  });

  it("고객은 파일을 올리거나 덮어쓰거나 고치거나 지울 수 없다", async () => {
    const a1 = storageAs(env, PEOPLE.a1);
    await assertFails(uploadBytes(ref(a1, mediaFilePath(PROJECT_A1, "new.png")), bytes));
    await assertFails(uploadBytes(ref(a1, file(PROJECT_A1)), bytes));
    await assertFails(updateMetadata(ref(a1, file(PROJECT_A1)), { contentType: "text/html" }));
    await assertFails(deleteObject(ref(a1, file(PROJECT_A1))));
    await assertFails(uploadBytes(ref(a1, mediaFilePath(PROJECT_B1, "new.png")), bytes));
    await assertFails(deleteObject(ref(a1, file(PROJECT_B1))));
    const anon = storageAnon(env);
    await assertFails(uploadBytes(ref(anon, mediaFilePath(PROJECT_A1, "new.png")), bytes));
    await assertFails(deleteObject(ref(anon, file(PROJECT_A1))));
    // 파일은 그대로 있다.
    expect((await getBytes(ref(a1, file(PROJECT_A1)))).byteLength).toBe(8);
  });

  it("규칙에 없는 경로는 누구도 읽거나 쓸 수 없다", async () => {
    for (const s of [
      storageAnon(env),
      storageAs(env, PEOPLE.a1),
      storageAs(env, STRANGER),
    ]) {
      await assertFails(getBytes(ref(s, "public/open.png")));
      await assertFails(uploadBytes(ref(s, "public/new.png"), bytes));
      await assertFails(uploadBytes(ref(s, "anything.txt"), bytes));
      await assertFails(
        getBytes(ref(s, `${COLLECTIONS.projects}/${PROJECT_A1}/other/${MEDIA_FILE}`)),
      );
      await assertFails(
        getBytes(ref(s, `${COLLECTIONS.projects}/${PROJECT_A1}/media/sub/${MEDIA_FILE}`)),
      );
    }
  });
});
