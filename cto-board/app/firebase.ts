// CTO 보고판의 Firebase 연결. 고객 현황판과 같은 프로젝트, 다른 자료(cto_*) · 다른 파일 자리(cto/).
import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const config = __CTO_EMULATOR__
  ? {
      apiKey: "demo-api-key",
      authDomain: "127.0.0.1",
      projectId: __CTO_EMULATOR__.projectId,
      storageBucket: `${__CTO_EMULATOR__.projectId}.appspot.com`,
    }
  : {
      apiKey: import.meta.env.VITE_CTO_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_CTO_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_CTO_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_CTO_FIREBASE_STORAGE_BUCKET,
    };

// 고객 현황판과 같은 브라우저에서 열려도 로그인이 섞이지 않게 앱 이름을 따로 둔다(주소도 다르다).
export const app = initializeApp(config, "cto-board");
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
auth.languageCode = "ko";
export const db = getFirestore(app);
export const storage = getStorage(app);
storage.maxOperationRetryTime = 8_000;

if (__CTO_EMULATOR__) {
  connectAuthEmulator(auth, __CTO_EMULATOR__.auth, { disableWarnings: true });
  connectFirestoreEmulator(db, __CTO_EMULATOR__.firestore.host, __CTO_EMULATOR__.firestore.port);
  connectStorageEmulator(storage, __CTO_EMULATOR__.storage.host, __CTO_EMULATOR__.storage.port);
}
