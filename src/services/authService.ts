import type { Member, UserRole } from '../types/board';

const AUTH_STORAGE_KEY = 'compact_workboard_auth_v1';

export interface DataProviderStatus {
  mode: 'mock' | 'supabase' | 'firebase';
  isCloudConfigured: boolean;
  label: string;
}

export function getProviderStatus(): DataProviderStatus {
  const provider = (import.meta.env.VITE_DATA_PROVIDER as string | undefined) ?? 'mock';
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const firebaseProject = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;

  if (provider === 'supabase' && supabaseUrl && !supabaseUrl.includes('your-project-id')) {
    return {
      mode: 'supabase',
      isCloudConfigured: true,
      label: 'Supabase Cloud (Google 로그인)',
    };
  }
  if (provider === 'firebase' && firebaseProject) {
    return {
      mode: 'firebase',
      isCloudConfigured: true,
      label: 'Firebase Cloud (Google 로그인)',
    };
  }
  return {
    mode: 'mock',
    isCloudConfigured: false,
    label: '로컬 모드 (.env 연결 시 클라우드 전환)',
  };
}

export function loadSavedMemberId(defaultId = 'm-1'): string | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw === '__LOGGED_OUT__') return null;
    return raw || defaultId;
  } catch {
    return defaultId;
  }
}

export function saveAuthMemberId(memberId: string | null): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, memberId ?? '__LOGGED_OUT__');
  } catch {
    // ignore
  }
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
