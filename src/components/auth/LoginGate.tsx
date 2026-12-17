import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Lock,
  LogIn,
  LogOut,
  RotateCcw,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { Member } from '../../types/board';
import { getRoleDisplayName, isPlaceholderEmail } from '../../services/authService';
import {
  detectInAppBrowser,
  tryOpenInExternalBrowser,
  type CloudGoogleUser,
} from '../../services/firebaseCloud';

interface LoginGateProps {
  boardName: string;
  members: Member[];
  isCloudConfigured: boolean;
  isCloudHydrated: boolean;
  isAuthLoading: boolean;
  cloudUser: CloudGoogleUser | null;
  authError: string | null;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onRetryCloudSync: () => void;
  onClaimExistingMember: (memberId: string) => void;
  onRegisterNewGoogleMember: (name: string) => void;
  onLocalSelectLogin: (memberId: string) => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  boardName,
  members,
  isCloudConfigured,
  isCloudHydrated,
  isAuthLoading,
  cloudUser,
  authError,
  onGoogleSignIn,
  onGoogleSignOut,
  onRetryCloudSync,
  onClaimExistingMember,
  onRegisterNewGoogleMember,
  onLocalSelectLogin,
}) => {
  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [members]
  );

  // 로컬 모드에서도 기본값을 관리자(m-1)로 두지 않고 반드시 직접 본인 이름을 고르게 함
  const [localSelectedId, setLocalSelectedId] = useState<string>('');

  // 클라우드 모드: 최초 1회 Google 계정 <-> 보드 멤버 프로필 연결 상태
  const hasBoundOwner = useMemo(
    () =>
      activeMembers.some(
        (m) =>
          m.role === 'owner' &&
          (Boolean(m.googleUid) || !isPlaceholderEmail(m.email))
      ),
    [activeMembers]
  );

  const claimableMembers = useMemo(
    () =>
      activeMembers.filter((m) => {
        const alreadyBound = Boolean(m.googleUid) || !isPlaceholderEmail(m.email);
        if (alreadyBound) return false;
        // 이미 관리자가 바인딩된 보드에서는 다른 기기 사용자가 관리자 슬롯을 선택할 수 없음
        if (m.role === 'owner' && hasBoundOwner) return false;
        return true;
      }),
    [activeMembers, hasBoundOwner]
  );

  const [claimMode, setClaimMode] = useState<'existing' | 'new'>('existing');
  const [claimMemberId, setClaimMemberId] = useState<string>('');
  const [newMemberName, setNewMemberName] = useState<string>('');

  useEffect(() => {
    if (claimableMembers.length === 0) {
      setClaimMode('new');
    } else if (!claimableMembers.some((m) => m.id === claimMemberId)) {
      setClaimMemberId(claimableMembers[0]?.id ?? '');
    }
  }, [claimableMembers, claimMemberId]);

  useEffect(() => {
    if (cloudUser && !newMemberName) {
      setNewMemberName(cloudUser.displayName);
    }
  }, [cloudUser, newMemberName]);

  const inAppInfo = useMemo(() => detectInAppBrowser(), []);

  return (
    <div className="app-outer">
      <main className="app-shell" style={{ justifyContent: 'center' }}>
        <section className="auth-gate-card" aria-labelledby="login-gate-heading">
          <div>
            <h1
              id="login-gate-heading"
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: '-0.02em',
              }}
            >
              {boardName}
            </h1>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              본인 인증 후 일정 · 종합 보드를 이용할 수 있습니다
            </span>
          </div>

          {authError && (
            <div
              role="alert"
              style={{
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger)',
                borderRadius: 'var(--radius-sm)',
                padding: '9px 11px',
                fontSize: 11.5,
                fontWeight: 600,
                display: 'flex',
                gap: 7,
                alignItems: 'flex-start',
                lineHeight: 1.45,
              }}
            >
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{authError}</span>
            </div>
          )}

          {/* ===============================================================
              1) Firebase 클라우드 Google 인증 활성화 모드
             =============================================================== */}
          {isCloudConfigured ? (
            cloudUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div
                  style={{
                    background: 'var(--success-soft)',
                    border: '1px solid var(--success-border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '9px 11px',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <CheckCircle2
                      size={15}
                      style={{ color: 'var(--success)', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        Google 본인 인증 완료
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {cloudUser.email}
                      </div>
                    </div>
                  </div>

                  <button
                    id="btn-switch-google-account"
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={onGoogleSignOut}
                  >
                    <LogOut size={11} />
                    <span>계정 변경</span>
                  </button>
                </div>

                {!isCloudHydrated ? (
                  authError ? (
                    <button
                      id="btn-retry-cloud-sync"
                      type="button"
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '10px 12px' }}
                      onClick={onRetryCloudSync}
                    >
                      <RotateCcw size={14} />
                      <span>규칙 게시 완료 · 클라우드 연결 다시 시도</span>
                    </button>
                  ) : (
                    <div
                      style={{
                        padding: '12px',
                        textAlign: 'center',
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        background: 'var(--bg-subtle)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      클라우드 실시간 보드를 불러오는 중입니다...
                    </div>
                  )
                ) : (
                  <>

                {claimableMembers.length > 0 && (
                  <div className="segmented-bar">
                    <button
                      type="button"
                      className={`segmented-btn ${
                        claimMode === 'existing' ? 'segmented-btn--active' : ''
                      }`}
                      onClick={() => setClaimMode('existing')}
                    >
                      등록된 내 이름 연결
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${
                        claimMode === 'new' ? 'segmented-btn--active' : ''
                      }`}
                      onClick={() => setClaimMode('new')}
                    >
                      새 멤버로 합류
                    </button>
                  </div>
                )}

                {claimMode === 'existing' && claimableMembers.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="form-field">
                      <label htmlFor="claim-member-select" className="form-label">
                        보드에 등록된 본인 이름 선택 (최초 1회 연결)
                      </label>
                      <select
                        id="claim-member-select"
                        className="select-field"
                        value={claimMemberId}
                        onChange={(e) => setClaimMemberId(e.target.value)}
                      >
                        {claimableMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({getRoleDisplayName(m.role)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      id="btn-claim-member"
                      type="button"
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '9px 12px' }}
                      disabled={!claimMemberId}
                      onClick={() => onClaimExistingMember(claimMemberId)}
                    >
                      <UserCheck size={14} />
                      <span>내 Google 계정과 연결하고 시작</span>
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newMemberName.trim()) return;
                      onRegisterNewGoogleMember(newMemberName.trim());
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <div className="form-field">
                      <label htmlFor="new-google-member-name" className="form-label">
                        보드에 표시할 본인 이름
                      </label>
                      <input
                        id="new-google-member-name"
                        type="text"
                        className="input-field"
                        placeholder="예: 홍길동"
                        value={newMemberName}
                        onChange={(e) => setNewMemberName(e.target.value)}
                      />
                    </div>

                    <button
                      id="btn-register-google-member"
                      type="submit"
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '9px 12px' }}
                      disabled={!newMemberName.trim()}
                    >
                      <UserPlus size={14} />
                      <span>새 멤버로 등록하고 시작</span>
                    </button>
                  </form>
                )}
                  </>
                )}
              </div>
            ) : (
              /* 아직 Google 로그인 전 */
              <>
                <div
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 12px',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                  }}
                >
                  <Lock
                    size={15}
                    style={{ flexShrink: 0, marginTop: 2, color: 'var(--primary)' }}
                  />
                  <span>
                    각자 본인의 Google 계정으로 로그인하면 내 프로필로 인증되며, 모든 기기에서 일정·종합·게임이 실시간 동기화됩니다.
                  </span>
                </div>

                {inAppInfo.isInApp && (
                  <div
                    style={{
                      background: 'var(--warning-soft)',
                      border: '1px solid var(--warning-border)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '9px 11px',
                      fontSize: 11.5,
                      color: 'var(--text-primary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <strong>카카오톡 등 인앱 브라우저 접속 안내</strong>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Google 보안 정책상 인앱 브라우저에서는 로그인이 차단될 수 있습니다.
                      {inAppInfo.isIOS
                        ? ' 우측 하단 [⋯] → [다른 브라우저로 열기(Safari)]를 눌러 주세요.'
                        : ' 아래 버튼을 눌러 Chrome/외부 브라우저로 열어 주세요.'}
                    </span>
                    {!inAppInfo.isIOS && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => tryOpenInExternalBrowser()}
                      >
                        <ExternalLink size={12} />
                        <span>외부 브라우저(Chrome)로 열기</span>
                      </button>
                    )}
                  </div>
                )}

                <button
                  id="btn-google-login"
                  type="button"
                  className="google-oauth-btn"
                  disabled={isAuthLoading}
                  onClick={onGoogleSignIn}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.54-5.17 3.54-8.97z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>
                    {isAuthLoading ? 'Google 인증 확인 중...' : 'Google 계정으로 본인 인증'}
                  </span>
                  <LogIn size={14} style={{ color: 'var(--text-muted)' }} />
                </button>
              </>
            )
          ) : (
            /* ===============================================================
               2) Firebase 키 연결 전 로컬 대기 모드 (자동 관리자 로그인 절대 금지)
               =============================================================== */
            <>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 12px',
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <Lock
                  size={15}
                  style={{ flexShrink: 0, marginTop: 2, color: 'var(--primary)' }}
                />
                <span>
                  본인 계정을 선택하여 로그인해 주세요. (Firebase 클라우드 설정이 연결되면 실제 Google OAuth 및 기기 간 실시간 동기화로 자동 전환됩니다.)
                </span>
              </div>

              <div className="form-field">
                <label htmlFor="demo-account-select" className="form-label">
                  로그인할 본인 이름 선택
                </label>
                <select
                  id="demo-account-select"
                  className="select-field"
                  value={localSelectedId}
                  onChange={(e) => setLocalSelectedId(e.target.value)}
                >
                  <option value="">-- 본인 이름을 선택해 주세요 --</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({getRoleDisplayName(m.role)})
                    </option>
                  ))}
                </select>
              </div>

              <button
                id="btn-local-login"
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '10px 12px', fontSize: 13 }}
                disabled={!localSelectedId}
                onClick={() => {
                  if (!localSelectedId) return;
                  onLocalSelectLogin(localSelectedId);
                }}
              >
                <LogIn size={14} />
                <span>선택한 본인 계정으로 시작하기</span>
              </button>
            </>
          )}

          <div style={{ fontSize: 11, color: 'var(--text-faint)', textAlign: 'center' }}>
            {isCloudConfigured
              ? 'Firebase Cloud 실시간 동기화 · Google OAuth 인증'
              : '로컬 모드 (Firebase 연결 시 Google 로그인 · 실시간 동기화 활성화)'}
          </div>
        </section>
      </main>
    </div>
  );
};
