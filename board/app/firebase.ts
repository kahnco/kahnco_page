import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore/lite";

// Firestore 는 가벼운 판(lite)을 쓴다. 현황판은 실시간 구독이 필요 없고,
// 요청 하나에 응답 하나라서 무엇을 묻고 받았는지 살펴보기 쉽다.

const config = __BOARD_EMULATOR__
  ? {
      apiKey: "demo-api-key",
      authDomain: "127.0.0.1",
      projectId: __BOARD_EMULATOR__.projectId,
    }
  : {
      apiKey: import.meta.env.VITE_BOARD_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_BOARD_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_BOARD_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_BOARD_FIREBASE_STORAGE_BUCKET,
      appId: import.meta.env.VITE_BOARD_FIREBASE_APP_ID,
    };

export const app = initializeApp(config);
// 로그인 유지는 기본값과 같다(창을 닫아도 그 브라우저에서는 로그아웃할 때까지 유지).
// getAuth 대신 필요한 것만 골라 넣어, 쓰지 않는 팝업 · 리다이렉트 로그인 코드를 묶음에서 뺀다.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});
export const db = getFirestore(app);

// 메일(이메일 인증 · 비밀번호 재설정)이 한국어로 나가게 한다.
auth.languageCode = "ko";

// 개발 서버(yarn dev:board)에서만. 빌드에서는 이 블록이 통째로 빠진다.
if (__BOARD_EMULATOR__) {
  connectAuthEmulator(auth, __BOARD_EMULATOR__.auth, { disableWarnings: true });
  connectFirestoreEmulator(db, __BOARD_EMULATOR__.firestore.host, __BOARD_EMULATOR__.firestore.port);
}
