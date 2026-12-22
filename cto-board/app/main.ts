// 로그인 문. 이메일 · 비밀번호 로그인 → 이메일 인증을 마쳤고 → 허락 명단(cto_readers)에 자기 이메일 자리가 있을 때만
// 원본 화면(board.js)을 띄운다. 그 밖의 계정에게는 안내만 보이고, 판 자료(cto_items 등)는 한 번도 읽지 않는다.
// 가입 화면은 없다. 계정은 고객 현황판(board.kahnco.me)에서 만든 것을 그대로 쓴다(같은 Firebase 프로젝트).
import {
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { MSG_LATER, resetRequestOutcome, signInMessage } from "../../board/app/authErrors.ts";
import { sendWithContinue } from "../../board/app/sendMail.ts";
// @ts-expect-error 원본 화면 코드는 그대로 둔 JS 다.
import { startBoard } from "./board.js";
import { ctoDb, isReader, mediaUrl } from "./data.ts";
import { auth } from "./firebase.ts";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const emailBox = $("gate-email") as HTMLInputElement;
const passwordBox = $("gate-password") as HTMLInputElement;
const mainButton = $("gate-in") as HTMLButtonElement;
const altButton = $("gate-alt") as HTMLButtonElement;
const boardParts = () => [$("ask"), document.querySelector(".board") as HTMLElement, document.querySelector(".bar") as HTMLElement];
/** 메일의 링크를 처리한 뒤 돌아올 주소: 지금 열려 있는 보고판. */
const backHere = { url: `${window.location.origin}/` };
let started = false;

type Mode = "login" | "forgot" | "sent" | "verify" | "denied" | "later";
let mode: Mode = "login";

/** 문의 모습. main 은 큰 단추, alt 는 그 아래 작은 단추. */
const LOOK: Record<Mode, { msg: (email: string) => string; main: string; alt?: string }> = {
  login: {
    msg: () => "CTO 보고판입니다. board.kahnco.me 에서 만든 계정으로 로그인해 주세요.",
    main: "로그인",
    alt: "비밀번호를 잊었어요",
  },
  forgot: {
    msg: () => "이메일을 적어 주시면 비밀번호를 다시 정하는 메일을 보내 드립니다.",
    main: "재설정 메일 받기",
    alt: "로그인 화면으로",
  },
  // 가입된 이메일이든 아니든 글자 하나 다르지 않다.
  sent: {
    msg: (email) =>
      `${email} 주소로 만든 계정이 있으면 비밀번호 재설정 메일이 갑니다. 메일에서 비밀번호를 다시 정한 뒤 로그인해 주세요. 메일이 오지 않으면 스팸함을 확인해 주세요.`,
    main: "로그인 화면으로",
  },
  verify: {
    msg: (email) => `이메일 인증을 마쳐 주세요. ${email} 주소로 받은 인증 메일의 링크를 누른 뒤 다시 로그인해 주세요.`,
    main: "로그인 화면으로",
    alt: "인증 메일 다시 받기",
  },
  denied: { msg: () => "볼 수 없는 계정입니다.", main: "다른 계정으로 로그인" },
  later: { msg: () => MSG_LATER, main: "다시 시도" },
};

function note(text: string, bad = false) {
  $("gate-note").textContent = text;
  $("gate-note").classList.toggle("bad", bad);
}

function gate(next: Mode, email = "") {
  mode = next;
  const look = LOOK[next];
  boardParts().forEach((n) => (n.hidden = true));
  $("status").textContent = "";
  $("gate").hidden = false;
  $("gate-msg").textContent = look.msg(email);
  $("gate-email-row").hidden = emailBox.disabled = next !== "login" && next !== "forgot";
  $("gate-password-row").hidden = passwordBox.disabled = next !== "login";
  passwordBox.value = "";
  mainButton.textContent = look.main;
  altButton.hidden = !look.alt;
  altButton.textContent = look.alt ?? "";
  note("");
}

/** 누른 일이 끝날 때까지 두 단추를 잠근다. */
async function busy(work: () => Promise<void>) {
  mainButton.disabled = altButton.disabled = true;
  note("");
  try {
    await work();
  } finally {
    mainButton.disabled = altButton.disabled = false;
  }
}

async function toLogin() {
  if (auth.currentUser) await signOut(auth);
  gate("login");
}

async function login() {
  try {
    await signInWithEmailAndPassword(auth, emailBox.value.trim(), passwordBox.value);
  } catch (e) {
    note(signInMessage(e), true);
  }
}

async function requestReset() {
  const email = emailBox.value.trim();
  try {
    await sendWithContinue((s) => sendPasswordResetEmail(auth, email, s), backHere);
  } catch (e) {
    // 계정이 없어서 거절된 것은 드러내지 않는다. 연결 문제만 알린다.
    if (resetRequestOutcome(e) === "later") return note(MSG_LATER, true);
  }
  gate("sent", email);
}

async function resendVerification() {
  const user = auth.currentUser;
  if (!user) return gate("login");
  try {
    await sendWithContinue((s) => sendEmailVerification(user, s), backHere);
    note("인증 메일을 보냈습니다. 메일이 오지 않으면 스팸함을 확인해 주세요.");
  } catch {
    note(MSG_LATER, true);
  }
}

$("gate-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (mode === "later") return window.location.reload();
  void busy(mode === "login" ? login : mode === "forgot" ? requestReset : toLogin);
});
altButton.addEventListener("click", () => {
  if (mode === "login") {
    gate("forgot");
    emailBox.focus();
  } else void busy(mode === "verify" ? resendVerification : toLogin);
});
$("signout").addEventListener("click", async () => { await signOut(auth); location.reload(); });

/**
 * 이메일 인증을 마쳤나. 로그인한 뒤에 메일의 링크를 눌렀으면 이 브라우저는 아직 모르므로 서버에 다시 묻고,
 * 규칙이 보는 로그인 표(email_verified)도 예전 것이면 새로 받는다.
 */
async function isVerified(user: User): Promise<boolean> {
  if (!user.emailVerified) await user.reload();
  if (!user.emailVerified) return false;
  if ((await user.getIdTokenResult()).claims.email_verified !== true) await user.getIdToken(true);
  return true;
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    if (started) { location.reload(); return; }
    $("signout").hidden = true;
    gate("login");
    return;
  }
  let next: Mode | "board";
  try {
    if (!(await isVerified(user))) next = "verify";
    else next = user.email && (await isReader(user.email)) ? "board" : "denied";
  } catch {
    next = "later";
  }
  if (auth.currentUser !== user) return; // 기다리는 사이 로그아웃했거나 다른 계정으로 바뀌었다
  if (next !== "board") {
    $("signout").hidden = true; // 문의 큰 단추가 로그아웃을 겸한다
    gate(next, user.email ?? "");
    return;
  }
  $("signout").hidden = false;
  passwordBox.value = "";
  $("gate").hidden = true;
  boardParts().forEach((n) => (n.hidden = false));
  if (!started) {
    started = true;
    startBoard({ db: async () => ctoDb, mediaUrl });
  }
});
