/// <reference types="vite/client" />

/**
 * 에뮬레이터 모드(yarn dev:board)에서만 값이 들어온다.
 * 빌드에서는 false 로 박혀 에뮬레이터 연결 코드가 묶음에서 빠진다(board/vite.config.ts).
 */
declare const __BOARD_EMULATOR__:
  | false
  | { projectId: string; auth: string; firestore: { host: string; port: number }; storage: { host: string; port: number } };

interface ImportMetaEnv {
  readonly VITE_BOARD_FIREBASE_API_KEY?: string;
  readonly VITE_BOARD_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_BOARD_FIREBASE_PROJECT_ID?: string;
  readonly VITE_BOARD_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_BOARD_FIREBASE_APP_ID?: string;
}
