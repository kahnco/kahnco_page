// 로그인 문. Google 로그인 → 허락 명단(cto_readers)에 자기 이메일 자리가 있을 때만 원본 화면(board.js)을 띄운다.
// 그 밖의 계정은 「볼 수 없는 계정입니다」만 보이고, 판 자료(cto_items 등)는 한 번도 읽지 않는다.
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut } from "firebase/auth";
// @ts-expect-error 원본 화면 코드는 그대로 둔 JS 다.
import { startBoard } from "./board.js";
import { ctoDb, isReader, mediaUrl } from "./data.ts";
import { auth } from "./firebase.ts";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const boardParts = () => [$("ask"), document.querySelector(".board") as HTMLElement, document.querySelector(".bar") as HTMLElement];
let started = false;

function gate(msg: string, showLogin: boolean, loginLabel = "Google 로 로그인") {
  boardParts().forEach((n) => (n.hidden = true));
  $("status").textContent = "";
  $("gate").hidden = false;
  $("gate-msg").textContent = msg;
  const b = $("gate-in") as HTMLButtonElement;
  b.hidden = !showLogin;
  b.textContent = loginLabel;
}

async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    if (auth.currentUser) await signOut(auth);
    await signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      gate("로그인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.", true);
    }
  }
}

$("gate-in").addEventListener("click", login);
$("signout").addEventListener("click", async () => { await signOut(auth); location.reload(); });

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    if (started) { location.reload(); return; }
    $("signout").hidden = true;
    gate("CTO 보고판입니다. 허락된 Google 계정으로 로그인해 주세요.", true);
    return;
  }
  $("signout").hidden = false;
  const ok = user.emailVerified && !!user.email && (await isReader(user.email));
  if (!ok) {
    gate("볼 수 없는 계정입니다.", true, "다른 계정으로 로그인");
    return;
  }
  $("gate").hidden = true;
  boardParts().forEach((n) => (n.hidden = false));
  if (!started) {
    started = true;
    startBoard({ db: async () => ctoDb, mediaUrl });
  }
});

// 에뮬레이터 개발 서버에서만: 화면 확인 스크립트가 지어낸 Google 계정으로 들어가는 문. 빌드에서는 통째로 빠진다.
if (__CTO_EMULATOR__) {
  (window as unknown as { __ctoEmuSignIn: (email: string) => Promise<unknown> }).__ctoEmuSignIn = (email: string) =>
    signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: "emu-" + email, email, email_verified: true })));
}
