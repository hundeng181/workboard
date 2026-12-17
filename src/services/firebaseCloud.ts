import { initializeApp, getApps, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type { BoardDatabaseSnapshot } from '../types/board';
import { upgradeSnapshotNonDestructive } from './dataService';

const RUNTIME_FB_CONFIG_KEY = 'compact_workboard_firebase_cfg_v1';

export interface CloudGoogleUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}

/**
 * JSON 문자열뿐만 아니라 Firebase 콘솔의 JS 코드 조각(`const firebaseConfig = { apiKey: "..." };`)도
 * 자동으로 파싱하여 FirebaseOptions 객체로 변환합니다.
 */
export function parseFirebaseConfigInput(raw: string | undefined | null): FirebaseOptions | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();

  // 1. 순수 JSON 파싱 시도
  try {
    const parsed = JSON.parse(trimmed) as Partial<FirebaseOptions>;
    if (parsed && typeof parsed === 'object' && parsed.apiKey && parsed.projectId) {
      return {
        apiKey: String(parsed.apiKey),
        authDomain:
          parsed.authDomain ? String(parsed.authDomain) : `${parsed.projectId}.firebaseapp.com`,
        projectId: String(parsed.projectId),
        storageBucket: parsed.storageBucket ? String(parsed.storageBucket) : undefined,
        messagingSenderId: parsed.messagingSenderId
          ? String(parsed.messagingSenderId)
          : undefined,
        appId: parsed.appId ? String(parsed.appId) : undefined,
      };
    }
  } catch {
    // JS 스니펫 정규식 추출로 폴백
  }

  // 2. Firebase 콘솔 JS 스니펫 (`apiKey: "..."` 또는 `'...'`) 추출
  const extractKey = (key: string): string | undefined => {
    const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
    const match = trimmed.match(re);
    return match?.[1]?.trim();
  };

  const apiKey = extractKey('apiKey');
  const projectId = extractKey('projectId');
  if (!apiKey || !projectId) return null;

  return {
    apiKey,
    authDomain: extractKey('authDomain') || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: extractKey('storageBucket'),
    messagingSenderId: extractKey('messagingSenderId'),
    appId: extractKey('appId'),
  };
}

export function resolveFirebaseConfig(): FirebaseOptions | null {
  // 1순위: 빌드 타임 VITE_FIREBASE_CONFIG_JSON
  const envJson = import.meta.env.VITE_FIREBASE_CONFIG_JSON as string | undefined;
  const fromJson = parseFirebaseConfigInput(envJson);
  if (fromJson) return fromJson;

  // 2순위: 개별 VITE_FIREBASE_* 환경 변수
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  if (envApiKey && envProjectId && !envProjectId.includes('your-project')) {
    const envAuthDomain =
      (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
      `${envProjectId}.firebaseapp.com`;
    const envAppId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;
    return {
      apiKey: envApiKey.trim(),
      authDomain: envAuthDomain.trim(),
      projectId: envProjectId.trim(),
      appId: envAppId?.trim(),
    };
  }

  // 3순위: 런타임 저장 설정
  try {
    const saved = localStorage.getItem(RUNTIME_FB_CONFIG_KEY);
    const fromSaved = parseFirebaseConfigInput(saved);
    if (fromSaved) return fromSaved;
  } catch {
    // ignore
  }

  return null;
}

export function isFirebaseCloudConfigured(): boolean {
  return resolveFirebaseConfig() !== null;
}

let cachedServices: {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
  provider: GoogleAuthProvider;
} | null = null;

function getFirebaseServices() {
  if (cachedServices) return cachedServices;
  const cfg = resolveFirebaseConfig();
  if (!cfg) return null;

  const existing = getApps();
  const app = existing.length > 0 ? existing[0] : initializeApp(cfg);
  const auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});

  const firestore = getFirestore(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  cachedServices = { app, auth, firestore, provider };
  return cachedServices;
}

function getBoardDocId(): string {
  const envId = import.meta.env.VITE_FIREBASE_BOARD_ID as string | undefined;
  return envId && envId.trim() ? envId.trim() : 'main';
}

function toCloudUser(u: FirebaseUser | null): CloudGoogleUser | null {
  if (!u || !u.email) return null;
  return {
    uid: u.uid,
    email: u.email.toLowerCase(),
    displayName: u.displayName || u.email.split('@')[0],
    photoURL: u.photoURL,
  };
}

/**
 * 카카오톡·인스타그램·라인 등 인앱 브라우저 감지
 * (Google OAuth는 인앱 WebView에서 403 disallowed_useragent로 차단되므로 외부 브라우저 전환 지원)
 */
export function detectInAppBrowser(): {
  isInApp: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  isKakaoTalk: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { isInApp: false, isAndroid: false, isIOS: false, isKakaoTalk: false };
  }
  const ua = navigator.userAgent || '';
  const isKakaoTalk = /KAKAOTALK/i.test(ua);
  const isOtherInApp = /Instagram|NAVER\(inapp|Line\/|FBAN|FBAV/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  return {
    isInApp: isKakaoTalk || isOtherInApp,
    isAndroid,
    isIOS,
    isKakaoTalk,
  };
}

export function tryOpenInExternalBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const info = detectInAppBrowser();
  const currentUrl = window.location.href;

  if (info.isKakaoTalk) {
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(currentUrl)}`;
    return true;
  }

  if (info.isAndroid) {
    const noProto = currentUrl.replace(/^https?:\/\//i, '');
    window.location.href = `intent://${noProto}#Intent;scheme=https;package=com.android.chrome;end`;
    return true;
  }

  return false;
}

export function subscribeFirebaseAuth(
  onChange: (user: CloudGoogleUser | null) => void
): () => void {
  const svc = getFirebaseServices();
  if (!svc) {
    onChange(null);
    return () => {};
  }

  getRedirectResult(svc.auth).catch(() => {});

  return onAuthStateChanged(svc.auth, (fbUser) => {
    onChange(toCloudUser(fbUser));
  });
}

export async function signInWithGoogleAccount(): Promise<CloudGoogleUser | null> {
  const svc = getFirebaseServices();
  if (!svc) {
    throw new Error('Firebase 클라우드 설정이 아직 연결되지 않았습니다.');
  }

  try {
    const cred = await signInWithPopup(svc.auth, svc.provider);
    return toCloudUser(cred.user);
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(svc.auth, svc.provider);
      return null;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return null;
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Firebase 콘솔 > Authentication > Settings > 승인된 도메인에 "${window.location.hostname}"을 추가해 주세요.`
      );
    }
    throw err instanceof Error ? err : new Error('Google 로그인 중 오류가 발생했습니다.');
  }
}

export async function signOutGoogleAccount(): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc) return;
  await signOut(svc.auth);
}

/**
 * 클라우드 보드 초기 로드 (문서가 없으면 최초 접속 관리자의 로컬 커스텀 보드를 업로드하여 초기화)
 */
export async function fetchOrInitializeCloudBoard(params: {
  localSnapshot: BoardDatabaseSnapshot;
  googleUser: CloudGoogleUser;
}): Promise<{ snapshot: BoardDatabaseSnapshot; initializedNow: boolean }> {
  const svc = getFirebaseServices();
  if (!svc) {
    return { snapshot: params.localSnapshot, initializedNow: false };
  }

  if (svc.auth.currentUser) {
    await svc.auth.currentUser.getIdToken().catch(() => {});
  }

  const boardRef = doc(svc.firestore, 'workboards', getBoardDocId());
  let snap;
  try {
    snap = await getDoc(boardRef);
  } catch (firstErr: unknown) {
    // 규칙 게시 직후 토큰 갱신 지연 대비 1회 강제 토큰 리프레시 후 재시도
    if (svc.auth.currentUser) {
      await svc.auth.currentUser.getIdToken(true).catch(() => {});
    }
    try {
      snap = await getDoc(boardRef);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'permission-denied' || msg.includes('insufficient permissions')) {
        throw new Error(
          'Firestore 보안 규칙 반영 대기 중이거나 권한이 거부되었습니다. 잠시 후 아래 [클라우드 연결 다시 시도] 또는 새로고침을 눌러주세요.'
        );
      }
      throw firstErr instanceof Error ? firstErr : new Error('클라우드 연결 오류');
    }
  }

  if (snap.exists()) {
    const data = snap.data() as { snapshotJson?: string };
    if (data?.snapshotJson) {
      const parsed = JSON.parse(data.snapshotJson) as BoardDatabaseSnapshot;
      return {
        snapshot: upgradeSnapshotNonDestructive(parsed),
        initializedNow: false,
      };
    }
  }

  // 최초 생성자: 기존 로컬 보드의 커스텀 색상·멤버·일정·종합을 그대로 보존하면서 본인 Google 계정을 관리자에 바인딩
  const { localSnapshot, googleUser } = params;
  let boundOwner = false;
  const boundMembers = localSnapshot.members.map((m) => {
    if (!boundOwner && m.role === 'owner') {
      boundOwner = true;
      return {
        ...m,
        email: googleUser.email,
        googleUid: googleUser.uid,
      };
    }
    return m;
  });

  const initSnapshot: BoardDatabaseSnapshot = {
    ...localSnapshot,
    members: boundMembers,
    exportedAt: new Date().toISOString(),
  };

  await setDoc(boardRef, {
    snapshotJson: JSON.stringify(initSnapshot),
    updatedAtMs: Date.now(),
    updatedByEmail: googleUser.email,
    updatedByUid: googleUser.uid,
  });

  return { snapshot: initSnapshot, initializedNow: true };
}

export function subscribeCloudBoardSnapshot(params: {
  onRemoteSnapshot: (snapshot: BoardDatabaseSnapshot, rawJson: string) => void;
  onError?: (msg: string) => void;
}): () => void {
  const svc = getFirebaseServices();
  if (!svc) return () => {};

  const boardRef = doc(svc.firestore, 'workboards', getBoardDocId());
  return onSnapshot(
    boardRef,
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data() as { snapshotJson?: string };
      if (!data?.snapshotJson) return;
      try {
        const parsed = JSON.parse(data.snapshotJson) as BoardDatabaseSnapshot;
        const upgraded = upgradeSnapshotNonDestructive(parsed);
        params.onRemoteSnapshot(upgraded, data.snapshotJson);
      } catch {
        // ignore malformed remote payload
      }
    },
    (err) => {
      params.onError?.(err.message);
    }
  );
}

export async function pushCloudBoardSnapshot(params: {
  snapshot: BoardDatabaseSnapshot;
  actorEmail?: string;
  actorUid?: string;
}): Promise<string> {
  const svc = getFirebaseServices();
  const payload: BoardDatabaseSnapshot = {
    ...params.snapshot,
    exportedAt: new Date().toISOString(),
  };
  const json = JSON.stringify(payload);
  if (!svc) return json;

  const boardRef = doc(svc.firestore, 'workboards', getBoardDocId());
  await setDoc(boardRef, {
    snapshotJson: json,
    updatedAtMs: Date.now(),
    updatedByEmail: params.actorEmail ?? '',
    updatedByUid: params.actorUid ?? '',
  });
  return json;
}
