/// <reference types="vite/client" />
declare const __CTO_EMULATOR__:
  | false
  | { projectId: string; auth: string; firestore: { host: string; port: number }; storage: { host: string; port: number } };
interface ImportMetaEnv {
  readonly VITE_CTO_FIREBASE_API_KEY: string;
  readonly VITE_CTO_FIREBASE_AUTH_DOMAIN: string;
  readonly VITE_CTO_FIREBASE_PROJECT_ID: string;
  readonly VITE_CTO_FIREBASE_STORAGE_BUCKET: string;
}
