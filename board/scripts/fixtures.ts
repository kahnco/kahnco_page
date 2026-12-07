// 에뮬레이터에 넣는 지어낸 자료. 실제 고객이 아니다.
// 씨앗 스크립트(seed.ts)와 화면 시험(e2e)이 같은 값을 쓴다.
// 비밀번호도 지어낸 것이며 에뮬레이터 밖에서는 쓰이지 않는다.

export const CLIENT_A = "client-motungi";
export const CLIENT_B = "client-neuru";

export const CLIENTS = [
  { id: CLIENT_A, name: "모퉁이빵집" },
  { id: CLIENT_B, name: "느루서점" },
] as const;

export const PROJECT_A1 = "pjMotungiOrderApp001";
export const PROJECT_A2 = "pjMotungiHomepage002";
export const PROJECT_B1 = "pjNeuruBookingApp003";

// 사람은 이메일로 등록한다(boardPeople/{이메일}). 계정의 고유 번호는 등록에 쓰이지 않는다.
// 아래 네 사람은 씨앗 스크립트가 로그인 계정까지 만들어 둔다(이메일 인증을 마친 상태).
export const PEOPLE = {
  /** 고객 A. 프로젝트 둘을 모두 본다. */
  seojin: {
    uid: "uid-seojin",
    email: "seojin@motungi.example.com",
    password: "motungi-seojin-2026",
    name: "윤서진",
    clientId: CLIENT_A,
    clientName: "모퉁이빵집",
    active: true,
  },
  /** 고객 A 의 두 번째 사람. 진행 중인 프로젝트 하나만 본다. */
  dohyun: {
    uid: "uid-dohyun",
    email: "dohyun@motungi.example.com",
    password: "motungi-dohyun-2026",
    name: "한도현",
    clientId: CLIENT_A,
    clientName: "모퉁이빵집",
    active: true,
  },
  /** 고객 B. 프로젝트 하나. */
  maru: {
    uid: "uid-maru",
    email: "maru@neuru.example.com",
    password: "neuru-maru-2026",
    name: "서마루",
    clientId: CLIENT_B,
    clientName: "느루서점",
    active: true,
  },
  /** 등록은 되어 있지만 꺼 둔 사람. memberEmails 에는 남아 있어도 규칙이 막는다. */
  former: {
    uid: "uid-former",
    email: "former@motungi.example.com",
    password: "motungi-former-2026",
    name: "전하람",
    clientId: CLIENT_A,
    clientName: "모퉁이빵집",
    active: false,
  },
} as const;

/**
 * 관리자. 씨앗 스크립트가 로그인 계정(이메일 인증을 마친 상태)을 만들고 관리자 명단(boardAdmins)에 넣는다.
 * 지어낸 주소다. 실제 관리자의 이메일은 이 리포 어디에도 적지 않는다(명단은 코드가 아니라 자료다).
 */
export const ADMIN = {
  uid: "uid-admin",
  email: "admin@studio.example",
  password: "studio-admin-2026",
  name: "관리자",
} as const;

/**
 * 사장님이 이메일만으로 미리 등록해 둔 사람. 아직 가입하지 않았다(로그인 계정이 없다).
 * 이 이메일로 가입하고 인증을 마치면 고객 A 의 프로젝트 둘이 보여야 한다.
 */
export const INVITED = {
  email: "sora@motungi.example.com",
  name: "민소라",
  clientId: CLIENT_A,
  clientName: "모퉁이빵집",
  active: true,
} as const;

/** 미리 등록해 둔 또 한 사람(고객 B, 프로젝트 하나). 「남이 먼저 가입」 시험에 쓴다. */
export const INVITED_B = {
  email: "bom@neuru.example.com",
  name: "유봄",
  clientId: CLIENT_B,
  clientName: "느루서점",
  active: true,
} as const;

/** 가입하고 이메일 인증까지 마쳤지만 현황판에 등록되지 않은 사람. boardPeople 문서가 없다. */
export const STRANGER = {
  uid: "uid-stranger",
  email: "stranger@nowhere.example.com",
  password: "nowhere-stranger-2026",
};

/** 계정도 등록도 없는 이메일. */
export const NOBODY_EMAIL = "nobody@nowhere.example.com";

/** 시험에서 새로 가입할 때 쓰는 비밀번호. */
export const NEW_PASSWORD = "sign-up-password-2026";

export interface SeedItem {
  id: string;
  kind: "done" | "doing" | "ask" | "todo";
  title: string;
  when: string;
  order: number;
  mediaIds?: string[];
  before?: string;
  after?: string;
  why?: string;
  options?: { label: string; desc: string; recommended: boolean }[];
  due?: string;
}

export interface SeedMedia {
  id: string;
  caption: string;
  type: "image" | "video";
  seconds?: number;
}

export interface SeedProject {
  id: string;
  clientId: string;
  title: string;
  state: "진행 중" | "끝남";
  headline: string;
  week: number;
  weeksTotal: number;
  askOpen: number;
  /** ISO 날짜. null 이면 아직 넘기지 않음. */
  deliveredAt: string | null;
  memberEmails: string[];
  items: SeedItem[];
  media: SeedMedia[];
}

// order 는 일이 벌어진 순서다. 작을수록 먼저 한 일.
export const PROJECTS: SeedProject[] = [
  {
    id: PROJECT_A1,
    clientId: CLIENT_A,
    title: "모퉁이빵집 예약 주문 앱",
    state: "진행 중",
    headline: "지금은 예약 시간을 고르는 화면을 만들고 있습니다",
    week: 3,
    weeksTotal: 6,
    askOpen: 2,
    deliveredAt: null,
    memberEmails: [PEOPLE.seojin.email, PEOPLE.dohyun.email, PEOPLE.former.email, INVITED.email],
    items: [
      { id: "done-design", kind: "done", title: "화면 설계를 확정했습니다", when: "11월 6일", order: 1 },
      { id: "done-menu", kind: "done", title: "메뉴 목록 화면", when: "11월 10일", order: 2 },
      { id: "done-detail", kind: "done", title: "빵 상세 화면", when: "11월 13일", order: 3 },
      {
        id: "done-cart",
        kind: "done",
        title: "장바구니 수량 버튼을 키웠습니다",
        when: "11월 17일",
        order: 4,
        before: "m-cart-before",
        after: "m-cart-after",
      },
      { id: "done-login", kind: "done", title: "간편 로그인", when: "11월 20일", order: 5, mediaIds: ["m-login"] },
      { id: "doing-time", kind: "doing", title: "받으러 올 시간 고르기", when: "3주차", order: 6, mediaIds: ["m-time"] },
      { id: "doing-orders", kind: "doing", title: "주문 내역 화면", when: "3주차", order: 7, mediaIds: ["m-orders"] },
      { id: "doing-soldout", kind: "doing", title: "다 팔린 빵 표시", when: "3주차", order: 8, mediaIds: ["m-soldout"] },
      {
        id: "ask-slot",
        kind: "ask",
        title: "받으러 오는 시간을 몇 분 간격으로 고르게 할까요?",
        when: "3주차",
        order: 9,
        why: "「받으러 올 시간 고르기」 화면을 만들고 있어서, 이 값이 정해져야 마무리할 수 있습니다.",
        options: [
          { label: "30분 간격", desc: "손님이 고르기 쉽고, 한 시간대에 주문이 몰리는 것을 나눌 수 있습니다.", recommended: true },
          { label: "1시간 간격", desc: "칸이 적어 화면이 단순합니다. 대신 같은 시간에 주문이 몰릴 수 있습니다.", recommended: false },
          { label: "다른 방식", desc: "원하시는 방식을 아래 메모에 적어 주세요.", recommended: false },
        ],
        due: "11월 24일(화)",
      },
      {
        id: "ask-soldout",
        kind: "ask",
        title: "다 팔린 빵은 목록에서 어떻게 보여 드릴까요?",
        when: "3주차",
        order: 10,
        why: "「다 팔린 빵 표시」를 만들고 있습니다. 어느 쪽이든 만드는 시간은 같습니다.",
        options: [
          { label: "흐리게 두고 「품절」로 표시", desc: "어떤 빵을 파는 가게인지 계속 보입니다.", recommended: true },
          { label: "목록에서 숨기기", desc: "살 수 있는 빵만 보여 깔끔합니다. 대신 메뉴가 적어 보일 수 있습니다.", recommended: false },
        ],
        due: "11월 24일(화)",
      },
      { id: "todo-pay", kind: "todo", title: "결제 붙이기", when: "4주차", order: 11 },
      { id: "todo-push", kind: "todo", title: "주문 알림", when: "4주차", order: 12 },
      { id: "todo-shop", kind: "todo", title: "가게용 주문 확인 화면", when: "5주차", order: 13 },
      { id: "todo-store", kind: "todo", title: "스토어 등록과 인수인계", when: "6주차", order: 14 },
    ],
    media: [
      { id: "m-cart-before", caption: "장바구니 수량 버튼", type: "image" },
      { id: "m-cart-after", caption: "장바구니 수량 버튼", type: "image" },
      { id: "m-login", caption: "간편 로그인", type: "image" },
      { id: "m-time", caption: "시간 고르기", type: "video", seconds: 12 },
      { id: "m-orders", caption: "주문 내역", type: "image" },
      { id: "m-soldout", caption: "다 팔린 빵 표시", type: "image" },
    ],
  },
  {
    id: PROJECT_A2,
    clientId: CLIENT_A,
    title: "모퉁이빵집 소개 홈페이지",
    state: "끝남",
    headline: "소개 홈페이지를 넘겨 드렸습니다",
    week: 4,
    weeksTotal: 4,
    askOpen: 0,
    deliveredAt: "2026-10-23T09:00:00+09:00",
    memberEmails: [PEOPLE.seojin.email, INVITED.email],
    items: [
      { id: "done-pages", kind: "done", title: "소개 · 메뉴 · 오시는 길 화면", when: "10월 16일", order: 1 },
      { id: "done-handover", kind: "done", title: "도메인 연결과 인수인계", when: "10월 23일", order: 2 },
    ],
    media: [],
  },
  {
    id: PROJECT_B1,
    clientId: CLIENT_B,
    title: "느루서점 예약 앱",
    state: "진행 중",
    headline: "지금은 책 예약 화면을 만들고 있습니다",
    week: 2,
    weeksTotal: 5,
    askOpen: 0,
    deliveredAt: null,
    memberEmails: [PEOPLE.maru.email, INVITED_B.email],
    items: [
      { id: "done-shelf", kind: "done", title: "책장 화면", when: "11월 18일", order: 1, mediaIds: ["m-shelf"] },
      { id: "doing-reserve", kind: "doing", title: "책 예약 화면", when: "2주차", order: 2, mediaIds: ["m-reserve"] },
      { id: "todo-notice", kind: "todo", title: "입고 알림", when: "3주차", order: 3 },
    ],
    media: [
      { id: "m-shelf", caption: "책장", type: "image" },
      { id: "m-reserve", caption: "책 예약", type: "image" },
    ],
  },
];

/** 예시 판을 올린 것으로 치는 시각. 화면 아래의 「마지막 갱신은 11월 20일(금)입니다」가 된다. */
export const EXAMPLE_PUBLISHED_AT = "2026-11-20T10:00:00+09:00";

/**
 * 예전에 받아 둔 답. 이미 답대로 작업을 마친 질문(예시 판의 closed 질문)에 달려 있고, 「정한 것 기록」에 보인다.
 * 지어낸 것이다.
 */
export const PAST_ANSWERS = [
  {
    id: "past-design",
    projectId: PROJECT_A1,
    itemId: "ask-design",
    choice: "화면 9장 흐름 그대로 진행",
    memo: "",
    by: PEOPLE.seojin,
    at: "2026-11-06T14:00:00+09:00",
  },
  {
    id: "past-login",
    projectId: PROJECT_A1,
    itemId: "ask-login",
    choice: "간편 로그인 하나로 시작",
    memo: "",
    by: PEOPLE.seojin,
    at: "2026-11-10T11:30:00+09:00",
  },
  {
    id: "past-cart",
    projectId: PROJECT_A1,
    itemId: "ask-cart",
    choice: "",
    memo: "버튼이 작아 누르기 어렵다",
    by: PEOPLE.dohyun,
    at: "2026-11-13T16:20:00+09:00",
  },
] as const;

/** 고객 B 의 것이라 고객 A 의 화면과 응답 어디에도 나오면 안 되는 글자들. */
export const CLIENT_B_MARKERS = [
  PROJECT_B1,
  CLIENT_B,
  "느루서점",
  "책 예약 화면",
  "책장 화면",
  PEOPLE.maru.email,
  PEOPLE.maru.name,
  INVITED_B.email,
  INVITED_B.name,
];
