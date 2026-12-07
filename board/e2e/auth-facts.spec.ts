import { expect, test } from "@playwright/test";
import { patchDocument, readTarget, setEmailPrivacy } from "../scripts/emulator.ts";
import { CLIENT_A, NEW_PASSWORD, PEOPLE, PROJECT_A1, PROJECT_A2 } from "../scripts/fixtures.ts";
import { deactivate, register } from "../scripts/register.ts";
import { seed } from "../scripts/seed.ts";
import {
  authApi,
  claimsOf,
  expectTokenGetsNothing,
  listProjects,
  readStatus,
  tokenFor,
  verifyLinkFor,
} from "./helpers.ts";

// 화면 없이, 진짜 로그인 표(에뮬레이터의 Auth 가 내어 준 것)로 규칙을 확인한다.
// 규칙 시험(yarn test:rules)은 지어낸 표를 쓰므로, 표의 email · email_verified 가
// 실제 가입 · 인증 · 이메일 바꾸기에서 어떻게 달라지는지는 여기서 본다.
test.beforeAll(async () => {
  await seed();
});
test.afterAll(async () => {
  await setEmailPrivacy(readTarget(), false);
});

const target = readTarget();

/** 인증 메일 속 코드를 써서 인증을 마친다(화면의 「인증 완료」가 서버에 보내는 것과 같은 요청). */
async function verifyByMail(email: string) {
  const link = await verifyLinkFor(email);
  const res = await authApi("accounts:update", { oobCode: new URL(link).searchParams.get("oobCode") });
  expect(res.emailVerified).toBe(true);
}

test("(하) 사장님이 이메일을 등록하면 그 이메일로 가입 · 인증한 사람이 바로 본다. 끄면 다음 요청부터 닫힌다", async () => {
  const email = "late@motungi.example.com";
  // 대문자와 빈칸이 섞여 들어와도 등록 스크립트가 소문자로 다듬는다.
  expect(await register(target, { email: " Late@Motungi.Example.com ", name: "늦게 온 사람", clientId: CLIENT_A, projectIds: [PROJECT_A1] })).toBe(email);

  // 가입할 때 대문자를 섞어 적어도 계정의 이메일은 소문자가 된다.
  const made = await authApi("accounts:signUp", { email: "LATE@Motungi.example.com", password: NEW_PASSWORD, returnSecureToken: true });
  expect(made.email).toBe(email);
  expect(claimsOf(made.idToken).email).toBe(email);
  expect(claimsOf(made.idToken).email_verified).toBe(false);
  await expectTokenGetsNothing(made.idToken, { email, clientId: CLIENT_A });

  await authApi("accounts:sendOobCode", { requestType: "VERIFY_EMAIL", idToken: made.idToken });
  await verifyByMail(email);
  // 인증 전에 받은 표는 여전히 아무것도 열지 못한다. 새로 받은 표부터 열린다.
  await expectTokenGetsNothing(made.idToken, { email, clientId: CLIENT_A });
  const token = await tokenFor("Late@MOTUNGI.example.com", NEW_PASSWORD);
  expect(claimsOf(token)).toMatchObject({ email, email_verified: true });
  expect(await readStatus(token, `boardPeople/${email}`)).toBe(200);
  expect(await listProjects(token, email, CLIENT_A)).toEqual([PROJECT_A1]);
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}`)).toBe(200);
  expect(await readStatus(token, `boardProjects/${PROJECT_A2}`)).toBe(403);
  // 질의에 대문자를 섞으면 거절된다.
  expect(await listProjects(token, "Late@Motungi.example.com", CLIENT_A)).toBeNull();

  // 끄면 같은 표로도 다음 요청부터 닫힌다.
  await deactivate(target, email);
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}`)).toBe(403);
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}/items/done-design`)).toBe(403);
  expect(await listProjects(token, email, CLIENT_A)).toBeNull();
  // 자기 사람 문서는 여전히 읽힌다(꺼져 있다는 것을 화면이 알아야 하므로). 프로젝트 자료는 아니다.
  expect(await readStatus(token, `boardPeople/${email}`)).toBe(200);

  // 다시 켜고 프로젝트의 목록에서만 빼도 닫힌다.
  await patchDocument(target, `boardPeople/${email}`, { active: true });
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}`)).toBe(200);
  await patchDocument(target, `boardProjects/${PROJECT_A1}`, {
    memberEmails: [PEOPLE.seojin.email, PEOPLE.dohyun.email],
  });
  expect(await readStatus(token, `boardProjects/${PROJECT_A1}`)).toBe(403);
  expect(await listProjects(token, email, CLIENT_A)).toEqual([]);
});

test("(하-2) 인증을 마친 계정의 이메일을 남의 등록 이메일로 바꾸면 인증이 풀려 아무것도 얻지 못한다", async () => {
  const victim = "victim@motungi.example.com";
  await register(target, { email: victim, name: "아직 가입하지 않은 사람", clientId: CLIENT_A, projectIds: [PROJECT_A1, PROJECT_A2] });

  const mine = "mover@elsewhere.example.com";
  const made = await authApi("accounts:signUp", { email: mine, password: NEW_PASSWORD, returnSecureToken: true });
  await authApi("accounts:sendOobCode", { requestType: "VERIFY_EMAIL", idToken: made.idToken });
  await verifyByMail(mine);
  const verified = await tokenFor(mine, NEW_PASSWORD);
  expect(claimsOf(verified).email_verified).toBe(true);

  // 계정의 이메일을 바꾼다(가입한 사람이 스스로 보낼 수 있는 요청).
  const changed = await authApi("accounts:update", { idToken: verified, email: victim, returnSecureToken: true });
  expect(changed.email).toBe(victim);
  expect(changed.emailVerified).toBe(false);

  // 바꾼 뒤에 받은 표: 이메일은 남의 것이 됐지만 인증은 풀렸다.
  const after = await tokenFor(victim, NEW_PASSWORD);
  expect(claimsOf(after)).toMatchObject({ email: victim, email_verified: false });
  await expectTokenGetsNothing(after, { email: victim, clientId: CLIENT_A });
  await expectTokenGetsNothing(changed.idToken, { email: victim, clientId: CLIENT_A });
  // 바꾸기 전에 받은 표: 인증은 됐지만 이메일이 예전 것(등록되지 않은 것)이라 역시 아무것도 없다.
  expect(claimsOf(verified).email).toBe(mine);
  expect(await readStatus(verified, `boardPeople/${victim}`)).toBe(403);
  expect(await readStatus(verified, `boardProjects/${PROJECT_A1}`)).toBe(403);
  expect(await listProjects(verified, victim, CLIENT_A)).toBeNull();
});

test("(하-3) 「이메일 열거 방지」를 켜면 달라지는 것과 달라지지 않는 것 (에뮬레이터 기준)", async () => {
  const known = PEOPLE.seojin.email;
  const unknown = "no-such-account@elsewhere.example.com";
  const code = async (method: string, body: unknown) => (await authApi(method, body)).error?.message ?? "OK";

  // 꺼져 있을 때(에뮬레이터 기본값): 서버 응답으로 계정이 있는지 알 수 있다.
  await setEmailPrivacy(target, false);
  expect(await code("accounts:signInWithPassword", { email: known, password: "wrong-password-0" })).toBe("INVALID_PASSWORD");
  expect(await code("accounts:signInWithPassword", { email: unknown, password: "wrong-password-0" })).toBe("EMAIL_NOT_FOUND");
  expect(await code("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email: unknown })).toBe("EMAIL_NOT_FOUND");

  // 켜면: 로그인과 비밀번호 찾기는 구분되지 않는다.
  await setEmailPrivacy(target, true);
  const wrongKnown = await code("accounts:signInWithPassword", { email: known, password: "wrong-password-0" });
  const wrongUnknown = await code("accounts:signInWithPassword", { email: unknown, password: "wrong-password-0" });
  expect(wrongKnown).toBe("INVALID_LOGIN_CREDENTIALS");
  expect(wrongUnknown).toBe(wrongKnown);
  expect(await code("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email: unknown })).toBe("OK");
  expect(await code("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email: known })).toBe("OK");

  // 켜도 달라지지 않는 것: 가입은 여전히 「이미 있는 이메일」이라고 답한다.
  expect(await code("accounts:signUp", { email: known, password: NEW_PASSWORD })).toBe("EMAIL_EXISTS");
  await setEmailPrivacy(target, false);
});
