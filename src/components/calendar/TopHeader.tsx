import React, { useEffect, useRef, useState } from 'react';
import {
  Calculator,
  CalendarDays,
  ClipboardCheck,
  Dices,
  LogOut,
  MapPin,
  Moon,
  Share2,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { AppTab, BotHeartbeat, Member, ThemeMode } from '../../types/board';
import {
  canExportReports,
  canSendReminders,
  getRoleDisplayName,
} from '../../services/authService';
import { evaluateBotHeartbeat } from '../../services/botService';

interface TopHeaderProps {
  boardName: string;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  botHeartbeat: BotHeartbeat;
  pendingBotQueueCount: number;
  currentUser: Member;
  rootAdminMember?: Member | null;
  canSwitchTestUser: boolean; // 관리자 계정으로 실제 인증된 세션일 때만 true
  isCloudSynced?: boolean;
  verifiedGoogleEmail?: string | null;
  allActiveMembers: Member[];
  activePollCount: number;
  onSwitchUser: (memberId: string) => void;
  onOpenExportModal: () => void;
  onOpenBotModal: () => void;
  onLogout: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  boardName,
  activeTab,
  onSelectTab,
  themeMode,
  onToggleTheme,
  botHeartbeat,
  pendingBotQueueCount,
  currentUser,
  rootAdminMember,
  canSwitchTestUser,
  isCloudSynced,
  verifiedGoogleEmail,
  allActiveMembers,
  activePollCount,
  onSwitchUser,
  onOpenExportModal,
  onOpenBotModal,
  onLogout,
}) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isProfileOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isProfileOpen]);

  const botHealth = evaluateBotHeartbeat(botHeartbeat);
  const showExport = canExportReports(currentUser);
  const showBot =
    canSendReminders(currentUser) ||
    currentUser.role === 'owner' ||
    currentUser.role === 'sub_admin';

  const isImpersonatingOther =
    canSwitchTestUser && rootAdminMember && rootAdminMember.id !== currentUser.id;

  return (
    <header style={{ flexShrink: 0 }}>
      {/* 상단 앱 바: 타이틀 + 요약공유 / 알림봇 / 다크·라이트 토글 / 내 이름 */}
      <div className="top-bar">
        <h1 className="top-bar__title">{boardName}</h1>

        <div className="top-bar__actions" ref={popoverRef}>
          {showBot && (
            <button
              id="btn-bot-status"
              type="button"
              className="icon-chip-btn"
              onClick={onOpenBotModal}
              title={botHealth.shortLabel}
              aria-label={botHealth.shortLabel}
            >
              <span
                className={`bot-dot ${
                  botHealth.isOnline ? 'bot-dot--online' : 'bot-dot--offline'
                }`}
              />
              {pendingBotQueueCount > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700 }}>
                  {pendingBotQueueCount}
                </span>
              )}
            </button>
          )}

          {showExport && (
            <button
              id="btn-export-summary"
              type="button"
              className="icon-chip-btn"
              onClick={onOpenExportModal}
              title="텍스트 요약 복사"
              aria-label="텍스트 요약 복사"
            >
              <Share2 size={13} />
            </button>
          )}

          <button
            id="btn-theme-toggle"
            type="button"
            className="icon-chip-btn"
            onClick={onToggleTheme}
            title={themeMode === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
            aria-label={themeMode === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
          >
            {themeMode === 'light' ? <Moon size={13} /> : <Sun size={13} />}
          </button>

          <button
            id="btn-user-menu"
            type="button"
            className="icon-chip-btn"
            onClick={() => setIsProfileOpen((v) => !v)}
          >
            <span>{currentUser.name}</span>
          </button>

          {isProfileOpen && (
            <div className="profile-popover" role="menu">
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  paddingBottom: 6,
                  borderBottom: '1px solid var(--border-light)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <strong style={{ fontSize: 12.5 }}>
                    {currentUser.name}
                    {currentUser.subLabel ? ` (${currentUser.subLabel})` : ''}
                  </strong>
                  <span className="role-tag">{getRoleDisplayName(currentUser.role)}</span>
                </div>

                {verifiedGoogleEmail && (
                  <span
                    style={{
                      fontSize: 10.5,
                      color: 'var(--text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {verifiedGoogleEmail}
                  </span>
                )}

                {isCloudSynced && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: 'var(--success)',
                    }}
                  >
                    ● 클라우드 실시간 동기화 중
                  </span>
                )}
              </div>

              {/* 관리자 계정으로 실제 인증된 상태에서만 노출되는 권한 테스트 전환 메뉴 */}
              {canSwitchTestUser && (
                <div className="form-field">
                  <label className="form-label" htmlFor="user-switch-select">
                    사용자 전환 (관리자 권한 테스트)
                  </label>
                  <select
                    id="user-switch-select"
                    className="select-field"
                    style={{ padding: '4px 7px', fontSize: 12 }}
                    value={currentUser.id}
                    onChange={(e) => {
                      onSwitchUser(e.target.value);
                      setIsProfileOpen(false);
                    }}
                  >
                    {allActiveMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{getRoleDisplayName(m.role)}] {m.name}
                      </option>
                    ))}
                  </select>

                  {isImpersonatingOther && rootAdminMember && (
                    <button
                      id="btn-return-owner"
                      type="button"
                      className="btn btn-primary btn-xs"
                      style={{ width: '100%', marginTop: 3 }}
                      onClick={() => {
                        onSwitchUser(rootAdminMember.id);
                        setIsProfileOpen(false);
                      }}
                    >
                      <span>관리자({rootAdminMember.name})로 복귀</span>
                    </button>
                  )}
                </div>
              )}

              <button
                id="btn-logout"
                type="button"
                className="btn btn-secondary btn-xs"
                style={{ width: '100%' }}
                onClick={() => {
                  setIsProfileOpen(false);
                  onLogout();
                }}
              >
                <LogOut size={12} />
                <span>로그아웃</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 상단 탭 바: 일정 | 종합 | 맛집 | 게임 | 계산기 | 설정 */}
      <nav className="top-tabs-bar" role="tablist" aria-label="메인 탭 메뉴">
        <button
          id="tab-schedule"
          type="button"
          role="tab"
          aria-selected={activeTab === 'schedule'}
          className={`top-tab-btn ${activeTab === 'schedule' ? 'top-tab-btn--active' : ''}`}
          onClick={() => onSelectTab('schedule')}
        >
          <CalendarDays size={12} />
          <span>일정</span>
        </button>

        <button
          id="tab-polls"
          type="button"
          role="tab"
          aria-selected={activeTab === 'polls'}
          className={`top-tab-btn ${activeTab === 'polls' ? 'top-tab-btn--active' : ''}`}
          onClick={() => onSelectTab('polls')}
        >
          <ClipboardCheck size={12} />
          <span>종합</span>
          {activePollCount > 0 && (
            <span className="tab-count-pill">{activePollCount}</span>
          )}
        </button>

        <button
          id="tab-places"
          type="button"
          role="tab"
          aria-selected={activeTab === 'places'}
          className={`top-tab-btn ${activeTab === 'places' ? 'top-tab-btn--active' : ''}`}
          onClick={() => onSelectTab('places')}
        >
          <MapPin size={12} />
          <span>맛집</span>
        </button>

        <button
          id="tab-games"
          type="button"
          role="tab"
          aria-selected={activeTab === 'games'}
          className={`top-tab-btn ${activeTab === 'games' ? 'top-tab-btn--active' : ''}`}
          onClick={() => onSelectTab('games')}
        >
          <Dices size={12} />
          <span>게임</span>
        </button>

        <button
          id="tab-calculator"
          type="button"
          role="tab"
          aria-selected={activeTab === 'calculator'}
          className={`top-tab-btn ${
            activeTab === 'calculator' ? 'top-tab-btn--active' : ''
          }`}
          onClick={() => onSelectTab('calculator')}
        >
          <Calculator size={12} />
          <span>계산기</span>
        </button>

        <button
          id="tab-settings"
          type="button"
          role="tab"
          aria-selected={activeTab === 'settings'}
          className={`top-tab-btn ${activeTab === 'settings' ? 'top-tab-btn--active' : ''}`}
          onClick={() => onSelectTab('settings')}
        >
          <SlidersHorizontal size={12} />
          <span>설정</span>
        </button>
      </nav>
    </header>
  );
};
