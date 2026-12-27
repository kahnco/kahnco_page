// 화면 시험 · 캡처용 예시 자료. 실제 보고판의 필드 모양만 흉내 낸 지어낸 내용이다(그림도 가상의 가게 앱 것).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setDocument, uploadFile, type Plain } from "../../board/scripts/emulator.ts";
import { ctoDir, ensureAccount, target } from "./helpers.ts";

export const READER = "reader@cto.example";
const media = resolve(ctoDir, "../board/examples/motungi-order-app/media");
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();

type Doc = { [key: string]: Plain };
const opt = (key: string, label: string, desc: string, recommended = false) => ({ key, label, desc, recommended });

const LONG = [
  "지금은 첫 판을 시작하면 설명 없이 바로 경기가 열립니다. 처음 온 사람 열 명 가운데 네 명이 첫 회를 넘기지 못하고 나갔습니다.",
  "두 가지를 만들어 봤습니다. 하나는 첫 판에서만 공 고르는 법을 한 줄로 알려 주는 것이고, 다른 하나는 연습 타석을 따로 두는 것입니다. 연습 타석은 눌러야 들어가므로 들어가지 않는 사람에게는 효과가 없습니다.",
  "제 판정: 첫 판 한 줄 안내가 낫습니다. 만드는 데 하루면 되고, 이미 하던 사람에게는 보이지 않습니다.",
  "한 줄 안내는 공이 날아오기 전에 1.5초 보이고 사라집니다. 두 번째 판부터는 나오지 않습니다. 설정에서 다시 켤 수 있습니다.",
  "연습 타석은 메뉴에 단추가 하나 늘고, 상대 투수의 공 세 가지를 따로 만들어야 합니다. 어림잡아 사흘입니다.",
];

/** 고를 것 3 · 볼 것 3 · 진행 중 여럿 · 답 보냄 1 · 끝난 일 여럿 · 옛 보고 둘. */
export const ITEMS: Record<string, Doc> = {
  "ng-first": {
    project: "newgame", status: "doing", rank: 10, ts: at(1), lookAt: at(1), short: "첫 화면 영상", title: "첫 화면 영상", options: [],
    videos: [{ src: "ng-sample/wide.webm", label: "첫 1분" }, { src: "ng-sample/wide-2.webm", label: "섬" }], images: ["ng-sample/after.png"],
  },
  "dg-catch": {
    project: "dugout", status: "done", rank: 11, ts: at(2), doneAt: at(2), lookAt: at(2), short: "놓친 공", title: "놓친 공을 다시 줍는 모습", options: [],
    videos: [{ src: "dg-sample/tall.webm", label: "발이 공보다 먼저 닿습니다" }, { src: "dg-sample/tall-2.webm", label: "다시 줍습니다" }],
  },
  "sr-try": {
    project: "sunrelight", status: "doing", rank: 12, ts: at(30), lookAt: at(30), short: "시험판", title: "시험판", line: "한 판에 10분입니다.", options: [],
    file: { name: "시험판-1.zip", how: "풀어서 나온 것을 오른쪽 클릭하고 「열기」" },
  },
  "dg-first": {
    project: "dugout", status: "waiting", rank: 1, ts: at(2), short: "첫 판 안내", title: "처음 온 사람에게 공 고르는 법을 어떻게 알려 줄까요",
    line: "첫 회에서 나가는 사람을 줄이려는 것입니다.", explain: LONG,
    options: [opt("A", "첫 판에서만 한 줄 안내", "하루. 하던 사람에게는 안 보임", true), opt("B", "연습 타석을 따로", "사흘. 메뉴에 단추 하나 늘어남"), opt("C", "그대로 두기", "")],
    images: ["dg-sample/before.png", "dg-sample/after.png"], videos: [{ src: "dg-sample/play.webm", label: "한 줄 안내가 나오는 모습" }],
  },
  "kc-mail": {
    project: "kahnco", status: "waiting", rank: 2, ts: at(3), short: "답장 메일 문구", title: "문의 답장 메일의 첫 문장을 골라 주세요",
    explain: ["문의가 오면 자동으로 나가는 메일입니다. 본문은 같고 첫 문장만 다릅니다."],
    options: [{ ...opt("A", "문의해 주셔서 감사합니다", ""), image: "cto/kc-sample/mail.png" }, { ...opt("B", "보내 주신 내용을 잘 받았습니다", "", true), image: "kc-sample/screen-1.png" }],
  },
  "fw-night": {
    project: "firewood", status: "waiting", rank: 3, ts: at(6), short: "밤 길이", title: "한 밤을 몇 분으로 할까요", explain: ["지금은 6분입니다. 길면 지루하고 짧으면 장작을 모을 틈이 없습니다."],
    options: [opt("A", "5분", ""), opt("B", "6분 그대로", "", true), opt("C", "8분", "")],
  },
  "kc-board": {
    project: "kahnco", status: "doing", rank: 5, ts: at(1), short: "고객 현황판 배치", title: "고객 현황판을 한 줄 배치로 바꾸는 중", options: [],
    line: "화면은 끝났고 폰에서 확인하는 중입니다.", explain: ["고객이 하실 일을 맨 위로 올렸습니다. 할 일이 없으면 한 줄로 접힙니다."],
    ctoNote: "캡처를 직접 봤습니다. 폰에서 단계 줄이 두 줄로 넘어가는 것만 고치면 됩니다.", images: ["cto/kc-sample/screen-1.png", "kc-sample/screen-2.png", "kc-sample/흐름도 1.png"],
  },
  "dg-sound": { project: "dugout", status: "doing", rank: 6, ts: at(4), short: "타격음 교체", title: "타격음 여섯 가지를 새로 녹음한 것으로 교체", options: [], result: "네 가지를 바꿨고 두 가지가 남았습니다.", explain: ["배트에 맞는 자리마다 소리가 다릅니다."] },
  "pc-push": { project: "peerclub", status: "doing", rank: 7, ts: at(9), short: "모임 알림", title: "모임 하루 전 알림", options: [], result: "안드로이드는 확인했습니다. 아이폰은 인증서를 다시 만드는 중입니다." },
  "wk-map": { project: "walk-quiet", status: "doing", rank: 8, ts: at(120), short: "조용한 길 지도", title: "조용한 길 지도 자료 정리", options: [], result: "공개 자료의 갱신을 기다리고 있습니다." },
  "fw-axe": {
    project: "firewood", status: "waiting", rank: 4, ts: at(20), short: "도끼 그림", title: "도끼 그림 둘 중 하나", explain: ["손잡이 색만 다릅니다."],
    options: [opt("A", "밝은 나무색", "", true), opt("B", "짙은 갈색", "")],
  },
  ...Object.fromEntries(
    [
      ["dugout", "점수판 글자 키움", "폰에서도 읽힙니다. 1.4.2 에 들어갔습니다."],
      ["firewood", "비 오는 밤 추가", "세 번째 밤부터 가끔 비가 옵니다."],
      ["kahnco", "블로그 글 한 편 발행", "검색에 잡히는 것까지 확인했습니다."],
      ["peerclub", "가입 화면 오류 수정", "이메일에 빈칸이 있으면 막히던 것을 고쳤습니다."],
      ["dugout", "교체 선수 목록 정렬", "포지션 순서로 나옵니다."],
      ["kmong", "외주 견적서 보냄", "답을 기다리지 않고 닫습니다."],
      ["firewood", "모닥불 소리 이음새", "반복될 때 끊기던 것이 없어졌습니다."],
      ["lightson", "퍼즐 스무 개 추가", "난이도 순서로 넣었습니다."],
    ].map(([project, title, result], i) => [`done-${i + 1}`, { project, title, result, status: "done", rank: 50, ts: at(30 + i * 9), doneAt: at(28 + i * 9), options: [], ...(i === 0 ? { images: ["dg-sample/after.png", "dg-sample/lost.png"] } : {}) }]),
  ),
};
export const ANSWERS: Record<string, Doc> = { "fw-axe": { choice: "B", note: "눈밭에서 더 잘 보여서요", savedAt: at(12), seenByCto: true } };
export const ENTRIES: Record<string, Doc> = {
  "r-1": { ts: at(40), title: "아침 보고", summary: "밤사이 두 가지가 끝났습니다.", projects: ["dugout", "firewood"], sections: [{ heading: "덕아웃", project: "dugout", lines: ["점수판 글자를 키웠습니다."] }, { heading: "밤지기", project: "firewood", lines: ["비 오는 밤을 넣었습니다."] }] },
  "r-2": { ts: at(90), title: "저녁 보고", summary: "새로 시작한 일은 없습니다.", projects: ["CTO"], sections: [] },
};
const own = resolve(ctoDir, "e2e/media");
const FILES: [string, string][] = [
  ["ng-sample/wide.webm", `${own}/wide.webm`], ["ng-sample/wide-2.webm", `${own}/wide.webm`], ["ng-sample/after.png", "cart-after.png"], ["dg-sample/tall.webm", `${own}/tall.webm`], ["dg-sample/tall-2.webm", `${own}/tall.webm`],
  ["dg-sample/before.png", "cart-before.png"], ["dg-sample/after.png", "cart-after.png"], ["dg-sample/play.webm", "time.webm"], ["kc-sample/mail.png", "flow.png"],
  ["kc-sample/screen-1.png", "menu.png"], ["kc-sample/screen-2.png", "orders.png"], ["kc-sample/흐름도 1.png", "flow.png"],
];

/** 항목 340개짜리 판. 끝난 일이 대부분이고, 올린 시각(lookAt)이 없는 옛 것이다. */
export const MANY: Record<string, Doc> = Object.fromEntries(Array.from({ length: 340 }, (_, i) => {
  const project = ["dugout", "firewood", "newgame", "kahnco", "peerclub", "lightson", "새 기획"][i % 7], doing = i % 40 === 0;
  return [`many-${i}`, { project, status: doing ? "doing" : "done", rank: 60, ts: at(5 + i * 3), title: `옛 일 ${i} 을 이만큼 긴 제목으로 적어 둔 것`, line: `옛 일 ${i} 의 한 줄`, options: [], explain: LONG, images: ["dg-sample/after.png"] }];
}));

export async function seedFiles(): Promise<void> {
  for (const [to, from] of FILES) await uploadFile(target, `cto/${to}`, readFileSync(resolve(media, from)), from.endsWith("webm") ? "video/webm" : "image/png");
}
export const without = (docs: Record<string, Doc>, drop: (id: string, d: Doc) => boolean) => Object.fromEntries(Object.entries(docs).filter(([id, d]) => !drop(id, d)));

export async function seedSample(items: Record<string, Doc> = ITEMS): Promise<void> {
  await ensureAccount(READER);
  await setDocument(target, `cto_readers/${READER}`, {});
  await seedFiles();
  const put = async ([path, d]: [string, Doc]) => setDocument(target, path, d);
  const all = [["cto_items", items], ["cto_answers", ANSWERS], ["cto_entries", ENTRIES]].flatMap(([coll, docs]) => Object.entries(docs as Record<string, Doc>).map(([id, d]): [string, Doc] => [`${coll}/${id}`, d]));
  for (let i = 0; i < all.length; i += 25) await Promise.all(all.slice(i, i + 25).map(put));
  await setDocument(target, "cto_meta/status", { lastCheck: at(0.4), running: ["덕아웃 담당: 타격음 두 가지 녹음", "칸코테크 담당: 현황판 폰 확인"] });
}
