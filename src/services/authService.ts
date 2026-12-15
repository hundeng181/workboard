import type { Member, UserRole } from '../types/board';

/**
 * 실제 본인 인증된 세션 키 (새 기기에서는 절대 기본 관리자 ID로 자동 로그인하지 않음)
 * 이전 프로토타입 키(v1)는 자동으로 관리자(m-1)를 저장했으므로 새 인증 키(v2)로 분리해
 * 모든 기기에서 본인 인증을 거치도록 보장합니다.
 */
const AUTH_STORAGE_KEY = 'compact_workboard_verified_auth_v2';
const ROOT_OWNER_SESSION_KEY = 'compact_workboard_owner_session_v2';

export function loadSavedMemberId(): string | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw || raw === '__LOGGED_OUT__') return null;
    return raw;
  } catch {
    return null;
  }
}

export function saveAuthMemberId(memberId: string | null): void {
  try {
    if (!memberId) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, memberId);
    }
  } catch {
    // ignore
  }
}

/**
 * 실제 로그인한 루트 계정 ID 저장 (관리자가 권한 테스트용으로 다른 멤버 화면을 볼 때도
 * 원래 세션이 관리자였음을 식별하여 다시 복귀할 수 있게 합니다. 일반 멤버 로그인 시에는 본인 ID만 기록됨)
 */
export function loadRootAuthenticatedId(): string | null {
  try {
    const raw = localStorage.getItem(ROOT_OWNER_SESSION_KEY);
    return raw || null;
  } catch {
    return null;
  }
}

export function saveRootAuthenticatedId(memberId: string | null): void {
  try {
    if (!memberId) {
      localStorage.removeItem(ROOT_OWNER_SESSION_KEY);
    } else {
      localStorage.setItem(ROOT_OWNER_SESSION_KEY, memberId);
    }
  } catch {
    // ignore
  }
}

export function isPlaceholderEmail(email: string | undefined): boolean {
  if (!email) return true;
  const lower = email.trim().toLowerCase();
  return !lower || lower.endsWith('@example.com');
}

export function getRoleDisplayName(role: UserRole): string {
  switch (role) {
    case 'owner':
      return '관리자';
    case 'sub_admin':
      return '매니저';
    case 'member':
      return '멤버';
  }
}

export function canEditSchedules(user: Member | null): boolean {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'sub_admin') return user.permissions?.canEditSchedules !== false;
  return false;
}

export function canManagePolls(user: Member | null): boolean {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'sub_admin') return user.permissions?.canManagePolls !== false;
  return false;
}

export function canExportReports(user: Member | null): boolean {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'sub_admin') return user.permissions?.canExportReports !== false;
  return false;
}

export function canSendReminders(user: Member | null): boolean {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'sub_admin') return Boolean(user.permissions?.canSendReminders);
  return false;
}

export function canManageMembers(user: Member | null): boolean {
  if (!user) return false;
  return user.role === 'owner';
}
