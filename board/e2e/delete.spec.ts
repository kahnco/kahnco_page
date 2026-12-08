import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "./test.ts";
import { baseUrl, bucketOf, getDocumentFields, listDocuments, readTarget } from "../scripts/emulator.ts";
import { ADMIN, CLIENT_A, NEW_PASSWORD } from "../scripts/fixtures.ts";
import { publishDir } from "../scripts/publish.ts";
import { EXAMPLE_DIR } from "../scripts/seed.ts";
import { listProjects, readStatus, signIn, signUp, tokenFor, verifyLinkFor, waitForQuiet, watch } from "./helpers.ts";

// 관리 화면의 지우기: 프로젝트(지움 표시) · 사람 · 고객사.
// 관리자가 만들고 → 배정하고 → 고객이 보고 → 관리자가 지우면 → 고객이 바로 보지 못한다(글 · 기록 · 그림 파일).

const target = readTarget();
const STORAGE = baseUrl(target.storage!);
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

/** 이 시험이 새로 만들고, 끝나기 전에 전부 지우는 것. 씨앗 자료는 건드리지 않는다. */
const CLIENT = "솔밭목공소";
const P1 = "솔밭목공소 견적 앱";
const P2 = "솔밭목공소 홈페이지";
const NARAE = { email: "narae@solbat.example.com", name: "임나래", password: NEW_PASSWORD };
const DASOM = { email: "dasom@solbat.example.com", name: "오다솜" };

/** 그 로그인 표로 그림 파일을 달라고 했을 때의 응답 상태. */
async function fileStatus(path: string, idToken?: string): Promise<number> {
  const url = `${STORAGE}/v0/b/${bucketOf(target)}/o/${encodeURIComponent(path)}?alt=media`;
  return (await fetch(url, idToken ? { headers: { Authorization: `Firebase ${idToken}` } } : {})).status;
}

async function project(projectId: string): Promise<{ members: string[]; deleted: boolean; title: string } | null> {
  const fields = await getDocumentFields(target, `boardProjects/${projectId}`);
  if (!fields) return null;
  const values = (fields.memberEmails as { arrayValue?: { values?: { stringValue?: string }[] } } | undefined)?.arrayValue?.values ?? [];
  return {
    members: values.map((v) => v.stringValue ?? ""),
    deleted: "deletedAt" in fields && typeof (fields.deletedAt as { timestampValue?: string }).timestampValue === "string",
    title: (fields.title as { stringValue: string }).stringValue,
  };
}

/** 예시 폴더의 판을 그 프로젝트 번호로 올린다(항목 17 · 그림 정보 13 · 파일 14). */
async function publishExampleTo(projectId: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "board-e2e-delete-"));
  cpSync(EXAMPLE_DIR, dir, { recursive: true });
  const board = JSON.parse(readFileSync(join(dir, "board.json"), "utf8"));
  board.projectId = projectId;
  writeFileSync(join(dir, "board.json"), JSON.stringify(board));
  await publishDir(target, dir);
}

async function addProject(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: "프로젝트 추가" }).click();
  await page.getByLabel("프로젝트 이름").fill(title);
  await page.getByLabel("프로젝트 이름").press("Enter");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
}

async function assignNew(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.getByRole("button", { name: "사람 배정" }).click();
  await page.getByLabel("배정할 사람").selectOption("new");
  await page.getByLabel("이메일").fill(who.email);
  await page.getByLabel("이름").fill(who.name);
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(page.locator(`tr[data-email="${who.email}"]`)).toContainText(who.name);
}

test("(어) 관리자가 프로젝트를 지우면 그 고객은 바로 보지 못하고 그림도 받지 못한다. 사람과 고객사도 지운다. 지운 이메일을 다른 고객사에 다시 등록해도 예전 것은 열리지 않는다", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const net = watch(page);
  // 확인은 그 줄 아래에 펼쳐 묻는다. 브라우저의 확인 창은 하나도 뜨지 않아야 한다.
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });

  // ---- 관리자: 고객사 → 프로젝트 둘 → 사람 배정 ----
  await signIn(page, ADMIN);
  await expect(h1(page)).toHaveText("고객사");
  const clientsBefore = await page.getByRole("list", { name: "고객사 목록" }).locator(".nm").allInnerTexts();
  await page.getByRole("button", { name: "고객사 추가" }).click();
  await page.getByLabel("고객사 이름").fill(CLIENT);
  await page.getByLabel("고객사 이름").press("Enter");
  await page.getByRole("link", { name: CLIENT }).click();
  await expect(h1(page)).toHaveText(CLIENT);
  const clientUrl = page.url();
  const clientId = clientUrl.split("/").pop()!;

  await addProject(page, P1);
  await addProject(page, P2);
  await page.getByRole("link", { name: new RegExp(P1) }).click();
  await expect(h1(page)).toHaveText(P1);
  const p1 = page.url().split("/").pop()!;
  await assignNew(page, NARAE);
  await page.goto(clientUrl);
  await page.getByRole("link", { name: new RegExp(P2) }).click();
  await expect(h1(page)).toHaveText(P2);
  const p2 = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "사람 배정" }).click();
  await expect(page.getByLabel("배정할 사람")).toHaveValue(NARAE.email);
  await page.getByRole("button", { name: "배정", exact: true }).click();
  await expect(page.locator(`tr[data-email="${NARAE.email}"]`)).toBeVisible();
  await assignNew(page, DASOM);
  await publishExampleTo(p1);
  const picture = `boardProjects/${p1}/media/m-login.png`;

  // ---- 고객: 가입 · 인증 · 로그인 → 프로젝트 둘, 첫 프로젝트의 그림을 보고 답을 하나 보낸다 ----
  const ctx = await browser.newContext();
  const person = await ctx.newPage();
  const pnet = watch(person);
  const crashes: string[] = [];
  person.on("pageerror", (e) => crashes.push(String(e)));
  await signUp(person, NARAE);
  await person.goto(await verifyLinkFor(NARAE.email));
  await expect(h1(person)).toHaveText("이메일 인증이 완료되었습니다");
  await signIn(person, NARAE);
  await expect(h1(person)).toHaveText("맡기신 프로젝트입니다");
  await expect(person.locator(".pj")).toHaveCount(2);
  await person.locator(".pj", { hasText: P1 }).click();
  await expect(person).toHaveURL(new RegExp(`/p/${p1}$`));
  await expect(person.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  await expect(person.locator(".reel img").first()).toHaveAttribute("src", /^blob:/);
  const slot = person.locator('details[data-item="ask-slot"]');
  await slot.getByRole("radio", { name: /30분 간격/ }).check();
  await slot.getByRole("button", { name: "보내기" }).click();
  await expect(slot.locator(".sent-b")).toContainText("30분 간격");
  await waitForQuiet(ctx);

  const token = await tokenFor(NARAE.email, NARAE.password);
  expect(await readStatus(token, `boardProjects/${p1}`)).toBe(200);
  expect(await fileStatus(picture, token)).toBe(200);
  expect(await listProjects(token, NARAE.email, clientId)).toEqual([p1, p2].sort());

  // ---- 관리자: 프로젝트와 사람이 남은 고객사는 지울 수 없다. 무엇이 남았는지 알려 준다 ----
  await page.goto(clientUrl);
  await expect(h1(page)).toHaveText(CLIENT);
  await page.getByRole("button", { name: "고객사 지우기" }).click();
  const clientAsk = page.getByRole("group", { name: "고객사 지우기" });
  await expect(clientAsk).toContainText("프로젝트 2개와 사람 2명이 남아 있어 지울 수 없습니다. 먼저 프로젝트와 사람을 지워 주세요.");
  await expect(clientAsk.getByRole("button")).toHaveText(["닫기"]);
  await clientAsk.getByRole("button", { name: "닫기" }).click();
  await expect(clientAsk).toHaveCount(0);

  // ---- 관리자: 첫 프로젝트 지우기. 무엇이 함께 지워지는지 숫자로 묻는다 ----
  await page.getByRole("link", { name: new RegExp(P1) }).click();
  await expect(h1(page)).toHaveText(P1);
  await page.getByRole("button", { name: "프로젝트 지우기" }).click();
  const projectAsk = page.getByRole("group", { name: "프로젝트 지우기" });
  await expect(projectAsk).toContainText(
    `「${P1}」 프로젝트를 지울까요? 항목 17개 · 그림과 영상 13개 · 답 1건이 함께 지워집니다. 볼 수 있는 사람 1명은 바로 볼 수 없게 됩니다. 지우면 화면에서는 되돌릴 수 없습니다.`,
  );
  await expect(projectAsk).toContainText("지운 프로젝트는 고객 화면과 관리 화면에서 바로 사라집니다. 서버에 남은 파일과 기록은 정리 작업 때 완전히 지워집니다.");
  // 취소하면 아무것도 바뀌지 않는다.
  await projectAsk.getByRole("button", { name: "취소" }).click();
  await expect(projectAsk).toHaveCount(0);
  expect(await project(p1)).toMatchObject({ members: [NARAE.email], deleted: false });
  await page.getByRole("button", { name: "프로젝트 지우기" }).click();
  await expect(projectAsk).toContainText("답 1건");
  await projectAsk.getByRole("button", { name: "프로젝트 지우기" }).click();
  // 새로 고치지 않아도 고객사 화면으로 돌아와 있고, 목록에 그 프로젝트가 없다.
  await expect(page).toHaveURL(clientUrl);
  await expect(h1(page)).toHaveText(CLIENT);
  await expect(page.getByRole("list", { name: "프로젝트 목록" }).locator(".nm")).toHaveText([P2]);
  // 서버: 지움 표시가 붙고 명단이 비었다. 문서와 그 아래의 것은 정리 전까지 남아 있다.
  expect(await project(p1)).toMatchObject({ members: [], deleted: true, title: P1 });
  expect(await listDocuments(target, `boardProjects/${p1}/items`)).toHaveLength(17);

  // ---- 고객: 같은 로그인 표로 다음 요청부터 전부 거절된다(글 · 기록 · 그림 파일) ----
  expect(await readStatus(token, `boardProjects/${p1}`)).toBe(403);
  expect(await readStatus(token, `boardProjects/${p1}/items/ask-slot`)).toBe(403);
  expect(await readStatus(token, `boardProjects/${p1}/media/m-login`)).toBe(403);
  for (const name of ["m-login.png", "m-cart-after.png", "m-time.webm", "m-time.poster.png"]) {
    expect(await fileStatus(`boardProjects/${p1}/media/${name}`, token), name).toBe(403);
  }
  expect(await listProjects(token, NARAE.email, clientId)).toEqual([p2]);
  // 관리자도 지운 프로젝트의 그림은 받지 못한다. 로그인 없이는 물론이다.
  expect(await fileStatus(picture, await tokenFor(ADMIN.email, ADMIN.password))).toBe(403);
  expect(await fileStatus(picture)).toBe(403);

  // 고객이 현황판을 열어 둔 채였다. 그 화면에서 답을 보내려 하면 다시 보내 달라는 한 문장이 나오고, 아래로 내려가 받으려는 그림은 조용한 빈 자리가 된다.
  const refused: number[] = [];
  person.on("response", (r) => {
    if (r.url().startsWith(STORAGE)) refused.push(r.status());
  });
  const soldout = person.locator('details[data-item="ask-soldout"]');
  if (!(await soldout.evaluate((el) => (el as HTMLDetailsElement).open))) await soldout.locator("summary").click();
  await soldout.getByRole("radio").first().check();
  await soldout.getByRole("button", { name: "보내기" }).click();
  await expect(soldout.getByRole("alert")).toHaveText("보내지 못했습니다. 잠시 후 다시 보내 주세요. 적으신 내용은 그대로 있습니다.");
  await person.locator("#log").scrollIntoViewIfNeeded();
  await person.keyboard.press("End");
  await waitForQuiet(ctx);
  expect(refused.length).toBeGreaterThan(0);
  expect(refused.every((s) => s === 403)).toBe(true);
  // 거절된 그림을 되풀이해 달라고 하지 않는다(파일 하나에 요청 한 번. 올린 파일은 14개다).
  expect(refused.length).toBeLessThanOrEqual(14);
  await expect(person.getByRole("heading", { name: "이번에 만든 화면" })).toBeVisible();
  expect(crashes).toEqual([]);
  expect(pnet.errors.filter((e) => !e.startsWith("Failed to load resource"))).toEqual([]);
  // 새로 고치면 지운 프로젝트의 주소는 찾을 수 없는 주소다(다른 고객의 프로젝트 주소와 똑같은 화면). 「내 프로젝트로」를 누르면 남은 프로젝트 하나로 바로 간다.
  await person.reload();
  await expect(h1(person)).toHaveText("프로젝트를 찾을 수 없습니다");
  await expect(person.getByText(P1)).toHaveCount(0);
  await person.getByRole("link", { name: "내 프로젝트로" }).click();
  await expect(person).toHaveURL(new RegExp(`/p/${p2}$`));
  await expect(h1(person)).toHaveText("프로젝트를 준비하고 있습니다");

  // 관리자에게도 지운 프로젝트는 없는 주소다(관리 화면 · 고객 화면 보기 둘 다).
  await page.goto(`/admin/p/${p1}`);
  await expect(h1(page)).toHaveText("찾을 수 없습니다");
  await page.goto(`/p/${p1}`);
  await expect(h1(page)).toHaveText("프로젝트를 찾을 수 없습니다");

  // ---- 관리자: 배정된 사람 지우기. 배정된 프로젝트에서도 함께 빠진다 ----
  await page.goto(clientUrl);
  await expect(page.getByRole("link", { name: new RegExp(P2) })).toContainText("진행 중 · 2명");
  const dasomRow = page.locator(`tr[data-email="${DASOM.email}"]`);
  await dasomRow.getByRole("button", { name: "지우기" }).click();
  const personAsk = page.getByRole("group", { name: "지우기", exact: true });
  await expect(personAsk).toContainText(
    `${DASOM.name} 님을 지울까요? 배정된 프로젝트 1개에서도 빠지고, 이 이메일로는 바로 아무것도 볼 수 없게 됩니다. 이미 보낸 답은 기록에 남습니다. 다시 보게 하려면 사람을 새로 추가해 배정해야 합니다.`,
  );
  await personAsk.getByRole("button", { name: "취소" }).click();
  expect(await getDocumentFields(target, `boardPeople/${DASOM.email}`)).not.toBeNull();
  await dasomRow.getByRole("button", { name: "지우기" }).click();
  await personAsk.getByRole("button", { name: "지우기" }).click();
  await expect(dasomRow).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(P2) })).toContainText("진행 중 · 1명");
  expect(await getDocumentFields(target, `boardPeople/${DASOM.email}`)).toBeNull();
  expect((await project(p2))?.members).toEqual([NARAE.email]);

  // ---- 관리자: 아직 올린 것이 없는 둘째 프로젝트 지우기 → 고객에게는 남은 프로젝트가 없다 ----
  await page.getByRole("link", { name: new RegExp(P2) }).click();
  await page.getByRole("button", { name: "프로젝트 지우기" }).click();
  await expect(projectAsk).toContainText(`「${P2}」 프로젝트를 지울까요? 아직 올린 내용이 없는 프로젝트입니다. 볼 수 있는 사람 1명은 바로 볼 수 없게 됩니다.`);
  await projectAsk.getByRole("button", { name: "프로젝트 지우기" }).click();
  await expect(page).toHaveURL(clientUrl);
  await expect(page.getByText("아직 프로젝트가 없습니다.")).toBeVisible();
  await person.goto("/");
  await expect(h1(person)).toHaveText("연결된 프로젝트가 없습니다");
  expect(await listProjects(token, NARAE.email, clientId)).toEqual([]);

  // ---- 관리자: 사람이 남아 있으면 고객사는 아직 지울 수 없다 → 사람을 지운다 ----
  await page.getByRole("button", { name: "고객사 지우기" }).click();
  await expect(clientAsk).toContainText("사람 1명이 남아 있어 지울 수 없습니다. 먼저 사람을 지워 주세요.");
  const naraeRow = page.locator(`tr[data-email="${NARAE.email}"]`);
  await naraeRow.getByRole("button", { name: "지우기" }).click();
  // 한 번에 하나만 펼친다.
  await expect(clientAsk).toHaveCount(0);
  await expect(personAsk).toContainText(`${NARAE.name} 님을 지울까요? 이 이메일로는 바로 아무것도 볼 수 없게 됩니다.`);
  await personAsk.getByRole("button", { name: "지우기" }).click();
  await expect(page.getByText("아직 등록된 사람이 없습니다.")).toBeVisible();
  expect(await getDocumentFields(target, `boardPeople/${NARAE.email}`)).toBeNull();
  // 지운 사람: 자기 자리를 물으면 빈 답. 화면은 「연결된 프로젝트가 없습니다」. 로그인 계정 자체는 남아 있다(다시 로그인할 수 있다).
  expect(await readStatus(token, `boardPeople/${NARAE.email}`)).toBe(404);
  await person.reload();
  await expect(h1(person)).toHaveText("연결된 프로젝트가 없습니다");

  // ---- 관리자: 비어 있는 고객사 지우기 → 목록으로 돌아오고, 목록에 없다 ----
  await page.getByRole("button", { name: "고객사 지우기" }).click();
  await expect(clientAsk).toContainText(`「${CLIENT}」 고객사를 지울까요? 남아 있는 프로젝트와 사람이 없습니다. 지우면 되돌릴 수 없습니다.`);
  await clientAsk.getByRole("button", { name: "고객사 지우기" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(h1(page)).toHaveText("고객사");
  await expect(page.getByRole("list", { name: "고객사 목록" }).locator(".nm")).toHaveText(clientsBefore);
  expect(await getDocumentFields(target, `boardClients/${clientId}`)).toBeNull();
  await page.goto(clientUrl);
  await expect(h1(page)).toHaveText("찾을 수 없습니다");

  // ---- 지운 이메일을 다른 고객사(모퉁이빵집)의 사람으로 다시 등록한다. 예전 고객사의 프로젝트는 열리지 않는다 ----
  await page.goto(`/admin/c/${CLIENT_A}`);
  await expect(h1(page)).toHaveText("모퉁이빵집");
  await page.getByRole("button", { name: "사람 추가" }).click();
  await page.getByLabel("이메일").fill(NARAE.email);
  await page.getByLabel("이름").fill(NARAE.name);
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await expect(naraeRow).toContainText("사용");
  const again = await tokenFor(NARAE.email, NARAE.password);
  expect(await readStatus(again, `boardPeople/${NARAE.email}`)).toBe(200);
  for (const pid of [p1, p2]) expect(await readStatus(again, `boardProjects/${pid}`)).toBe(403);
  expect(await fileStatus(picture, again)).toBe(403);
  expect(await listProjects(again, NARAE.email, clientId)).toBeNull();
  expect(await listProjects(again, NARAE.email, CLIENT_A)).toEqual([]);
  await person.reload();
  await expect(h1(person)).toHaveText("연결된 프로젝트가 없습니다");
  // 씨앗 자료를 처음대로 돌려 둔다.
  await naraeRow.getByRole("button", { name: "지우기" }).click();
  await personAsk.getByRole("button", { name: "지우기" }).click();
  await expect(naraeRow).toHaveCount(0);
  expect(await getDocumentFields(target, `boardPeople/${NARAE.email}`)).toBeNull();
  await ctx.close();

  await net.settle();
  expect(dialogs).toEqual([]);
  expect(net.errors).toEqual([]);
});

test("(저) 지우려는 사이에 고객사에 사람이 생겼으면 지우지 않는다(화면에 보이던 목록을 믿지 않고 지우기 직전에 다시 읽는다)", async ({ page }) => {
  const net = watch(page);
  await signIn(page, ADMIN);
  await expect(h1(page)).toHaveText("고객사");
  const name = "잠깐공방";
  await page.getByRole("button", { name: "고객사 추가" }).click();
  await page.getByLabel("고객사 이름").fill(name);
  await page.getByLabel("고객사 이름").press("Enter");
  await page.getByRole("link", { name }).click();
  await expect(h1(page)).toHaveText(name);
  const clientId = page.url().split("/").pop()!;

  await page.getByRole("button", { name: "고객사 지우기" }).click();
  const ask = page.getByRole("group", { name: "고객사 지우기" });
  await expect(ask).toContainText("남아 있는 프로젝트와 사람이 없습니다");

  // 확인 줄을 펼쳐 둔 사이에 다른 창에서 사람을 등록했다(여기서는 관리자의 로그인 표로 서버에 직접 만든다. 규칙을 거친다).
  const late = "late@jamkkan.example.com";
  const token = await tokenFor(ADMIN.email, ADMIN.password);
  const docs = `${baseUrl(target.firestore)}/v1/projects/${target.projectId}/databases/(default)/documents`;
  const res = await fetch(`${docs}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `projects/${target.projectId}/databases/(default)/documents/boardPeople/${late}`,
            fields: {
              email: { stringValue: late },
              name: { stringValue: "늦게온" },
              clientId: { stringValue: clientId },
              clientName: { stringValue: name },
              active: { booleanValue: true },
            },
          },
          updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }],
          currentDocument: { exists: false },
        },
      ],
    }),
  });
  expect(res.status).toBe(200);

  await ask.getByRole("button", { name: "고객사 지우기" }).click();
  // 지우지 않고, 지금의 목록을 다시 읽어 무엇이 남았는지 말한다.
  await expect(ask).toContainText("사람 1명이 남아 있어 지울 수 없습니다. 먼저 사람을 지워 주세요.");
  await expect(ask.getByRole("button")).toHaveText(["닫기"]);
  await expect(page.locator(`tr[data-email="${late}"]`)).toContainText("늦게온");
  expect(await getDocumentFields(target, `boardClients/${clientId}`)).not.toBeNull();

  // 사람을 지우고 나면 지울 수 있다.
  await page.locator(`tr[data-email="${late}"]`).getByRole("button", { name: "지우기" }).click();
  await page.getByRole("group", { name: "지우기", exact: true }).getByRole("button", { name: "지우기" }).click();
  await expect(page.getByText("아직 등록된 사람이 없습니다.")).toBeVisible();
  await page.getByRole("button", { name: "고객사 지우기" }).click();
  await ask.getByRole("button", { name: "고객사 지우기" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  expect(await getDocumentFields(target, `boardClients/${clientId}`)).toBeNull();
  await net.settle();
  expect(net.errors).toEqual([]);
});
