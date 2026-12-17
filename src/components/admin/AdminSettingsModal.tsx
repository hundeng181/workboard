import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BoardDatabaseSnapshot,
  BoardSettings,
  Member,
  PollTemplate,
  ScheduleLayer,
  ThemeMode,
  UserRole,
} from '../../types/board';
import { isPlaceholderEmail } from '../../services/authService';
import { parseNaverClientKeyInput } from '../../utils/naverMapLoader';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface AdminSettingsViewProps {
  snapshot: BoardDatabaseSnapshot;
  currentUser: Member;
  canManageAll: boolean;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onUpdateSettings: (next: BoardSettings) => void;
  onUpdateMembers: (next: Member[]) => void;
  onDeleteMember: (memberId: string) => void;
  onUpdateLayers: (next: ScheduleLayer[]) => void;
  onUpdateTemplates: (next: PollTemplate[]) => void;
  onExportJson: () => void;
  onImportJson: (jsonText: string) => void;
  onResetToSeed: () => void;
  onNotify: (msg: string) => void;
}

const COLOR_PRESETS = [
  '#5b7047',
  '#3f9b6e',
  '#487aa1',
  '#cc862c',
  '#c6554b',
  '#4d8b8a',
  '#b86b82',
  '#6e7865',
];

export const AdminSettingsModal: React.FC<AdminSettingsViewProps> = ({
  snapshot,
  currentUser,
  canManageAll,
  themeMode,
  onToggleTheme,
  onUpdateSettings,
  onUpdateMembers,
  onDeleteMember,
  onUpdateLayers,
  onUpdateTemplates,
  onExportJson,
  onImportJson,
  onResetToSeed,
  onNotify,
}) => {
  const [section, setSection] = useState<'colors' | 'members' | 'general'>('colors');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingDeleteMember, setPendingDeleteMember] = useState<Member | null>(null);

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('member');

  const [layerName, setLayerName] = useState('');
  const [layerColor, setLayerColor] = useState('#06b6d4');
  const [layerAbsence, setLayerAbsence] = useState(false);

  const sortedMembers = snapshot.members
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const moveMember = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sortedMembers.length) return;
    const list = [...sortedMembers];
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    onUpdateMembers(list.map((m, idx) => ({ ...m, sortOrder: idx + 1 })));
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onNotify('이름을 입력해 주세요.');
      return;
    }
    const nextOrder =
      sortedMembers.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;
    const added: Member = {
      id: `m-${Date.now()}`,
      name: newName.trim(),
      email: `member${nextOrder}@example.com`,
      role: newRole,
      permissions:
        newRole === 'sub_admin'
          ? {
              canEditSchedules: true,
              canManagePolls: true,
              canExportReports: true,
              canSendReminders: true,
            }
          : undefined,
      sortOrder: nextOrder,
      isActive: true,
    };
    onUpdateMembers([...snapshot.members, added]);
    setNewName('');
    onNotify(`${added.name} 멤버가 추가되었습니다.`);
  };

  const handleAddLayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!layerName.trim()) {
      onNotify('색상 카테고리 이름을 입력해 주세요.');
      return;
    }
    const nextOrder =
      snapshot.layers.reduce((max, l) => Math.max(max, l.sortOrder), 0) + 1;
    const added: ScheduleLayer = {
      id: `layer-${Date.now()}`,
      name: layerName.trim(),
      colorHex: layerColor,
      description: layerName.trim(),
      countsAsAbsence: layerAbsence,
      sortOrder: nextOrder,
    };
    onUpdateLayers([...snapshot.layers, added]);
    setLayerName('');
    onNotify(`「${added.name}」 색상이 추가되었습니다.`);
  };

  return (
    <section className="tab-scroll-pane" aria-label="보드 설정">
      {/* 화면 테마 즉시 전환 카드 (모든 사용자 공통 사용 가능) */}
      <div
        className="section-card"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>화면 모드</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            현재 {themeMode === 'light' ? '라이트 모드' : '다크 모드'} 사용 중
          </div>
        </div>
        <button type="button" className="btn btn-secondary btn-xs" onClick={onToggleTheme}>
          {themeMode === 'light' ? <Moon size={13} /> : <Sun size={13} />}
          <span>{themeMode === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}</span>
        </button>
      </div>

      {/* 하위 설정 탭 */}
      <div className="segmented-bar">
        <button
          type="button"
          className={`segmented-btn ${section === 'colors' ? 'segmented-btn--active' : ''}`}
          onClick={() => setSection('colors')}
        >
          네모칸 색상 ({snapshot.layers.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${section === 'members' ? 'segmented-btn--active' : ''}`}
          onClick={() => setSection('members')}
        >
          멤버 ({snapshot.members.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${section === 'general' ? 'segmented-btn--active' : ''}`}
          onClick={() => setSection('general')}
        >
          일반 · 백업
        </button>
      </div>

      {/* 1. 네모칸 색상 카테고리 설정 */}
      {section === 'colors' && (
        <div className="section-card">
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            메인 화면의 네모칸 색상을 자유롭게 구성합니다.
          </div>

          {canManageAll && (
            <form
              onSubmit={handleAddLayer}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: 10,
                background: 'var(--bg-subtle)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="input-field"
                  placeholder="새 카테고리명 (예: 재택, 출장)"
                  value={layerName}
                  onChange={(e) => setLayerName(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-xs">
                  <Plus size={13} />
                  <span>추가</span>
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {COLOR_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setLayerColor(hex)}
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 5,
                        backgroundColor: hex,
                        border:
                          layerColor === hex
                            ? '2px solid var(--text-primary)'
                            : '1px solid transparent',
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    value={layerColor}
                    onChange={(e) => setLayerColor(e.target.value)}
                    style={{ width: 22, height: 22, border: 'none', padding: 0 }}
                  />
                </div>

                <label style={{ fontSize: 11.5, display: 'inline-flex', gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={layerAbsence}
                    onChange={(e) => setLayerAbsence(e.target.checked)}
                  />
                  부재 제외
                </label>
              </div>
            </form>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {snapshot.layers
              .slice()
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((layer) => (
                <div
                  key={layer.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '7px 9px',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      disabled={!canManageAll}
                      value={layer.colorHex}
                      onChange={(e) =>
                        onUpdateLayers(
                          snapshot.layers.map((l) =>
                            l.id === layer.id ? { ...l, colorHex: e.target.value } : l
                          )
                        )
                      }
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 5,
                        border: 'none',
                        padding: 0,
                      }}
                    />
                    <input
                      type="text"
                      className="input-field"
                      disabled={!canManageAll}
                      style={{ width: 110, padding: '4px 7px', fontSize: 12 }}
                      value={layer.name}
                      onChange={(e) =>
                        onUpdateLayers(
                          snapshot.layers.map((l) =>
                            l.id === layer.id ? { ...l, name: e.target.value } : l
                          )
                        )
                      }
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label style={{ fontSize: 11.5, display: 'inline-flex', gap: 4 }}>
                      <input
                        type="checkbox"
                        disabled={!canManageAll}
                        checked={layer.countsAsAbsence}
                        onChange={(e) =>
                          onUpdateLayers(
                            snapshot.layers.map((l) =>
                              l.id === layer.id
                                ? { ...l, countsAsAbsence: e.target.checked }
                                : l
                            )
                          )
                        }
                      />
                      부재
                    </label>
                    {canManageAll && snapshot.layers.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() =>
                          onUpdateLayers(snapshot.layers.filter((l) => l.id !== layer.id))
                        }
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 2. 멤버 관리 */}
      {section === 'members' && (
        <div className="section-card">
          {!canManageAll && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              멤버 추가 및 권한 변경은 관리자 계정에서 편집할 수 있습니다.
            </div>
          )}

          {canManageAll && (
            <form
              onSubmit={handleAddMember}
              style={{ display: 'flex', gap: 6, alignItems: 'center' }}
            >
              <input
                type="text"
                className="input-field"
                placeholder="새 멤버 이름"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <select
                className="select-field"
                style={{ width: 92 }}
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
              >
                <option value="member">멤버</option>
                <option value="sub_admin">매니저</option>
                <option value="owner">관리자</option>
              </select>
              <button type="submit" className="btn btn-primary btn-xs">
                <Plus size={13} />
                <span>추가</span>
              </button>
            </form>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {sortedMembers.map((m, idx) => {
              const isSelf = m.id === currentUser.id;
              const realEmail = isPlaceholderEmail(m.email) ? '' : m.email;
              const isGoogleBound = Boolean(m.googleUid) || Boolean(realEmail);
              return (
                <div
                  key={m.id}
                  data-member-setting-id={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    padding: '6px 7px',
                    border: '1px solid var(--border-default)',
                    borderRadius: 'var(--radius-sm)',
                    opacity: m.isActive ? 1 : 0.45,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                      {canManageAll && (
                        <div style={{ display: 'flex', gap: 1, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            disabled={idx === 0}
                            onClick={() => moveMember(idx, -1)}
                            aria-label={`${m.name} 위로 이동`}
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            disabled={idx === sortedMembers.length - 1}
                            onClick={() => moveMember(idx, 1)}
                            aria-label={`${m.name} 아래로 이동`}
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>
                      )}
                      <input
                        type="text"
                        className="input-field"
                        disabled={!canManageAll}
                        style={{ width: 80, padding: '3px 6px', fontSize: 12 }}
                        value={m.name}
                        onChange={(e) =>
                          onUpdateMembers(
                            snapshot.members.map((item) =>
                              item.id === m.id ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <select
                        className="select-field"
                        disabled={!canManageAll || isSelf}
                        style={{ width: 76, padding: '3px 4px', fontSize: 11.5 }}
                        value={m.role}
                        onChange={(e) =>
                          onUpdateMembers(
                            snapshot.members.map((item) =>
                              item.id === m.id
                                ? { ...item, role: e.target.value as UserRole }
                                : item
                            )
                          )
                        }
                      >
                        <option value="owner">관리자</option>
                        <option value="sub_admin">매니저</option>
                        <option value="member">멤버</option>
                      </select>

                      {canManageAll && !isSelf && (
                        <button
                          id={`btn-toggle-active-${m.id}`}
                          type="button"
                          className="btn btn-secondary btn-xs"
                          style={{ padding: '3px 6px' }}
                          onClick={() =>
                            onUpdateMembers(
                              snapshot.members.map((item) =>
                                item.id === m.id
                                  ? { ...item, isActive: !item.isActive }
                                  : item
                              )
                            )
                          }
                        >
                          {m.isActive ? '숨김' : '표시'}
                        </button>
                      )}

                      {canManageAll && (
                        <button
                          id={`btn-delete-member-${m.id}`}
                          type="button"
                          className="btn btn-danger btn-xs"
                          style={{ padding: '3px 6px' }}
                          disabled={isSelf || snapshot.members.length <= 1}
                          onClick={() => {
                            if (isSelf || snapshot.members.length <= 1) return;
                            setPendingDeleteMember(m);
                          }}
                          title={
                            isSelf
                              ? '현재 로그인된 본인 계정은 삭제할 수 없습니다'
                              : `${m.name} 멤버 삭제`
                          }
                          aria-label={`${m.name} 멤버 삭제`}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {canManageAll && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <input
                        type="email"
                        className="input-field"
                        style={{ flex: 1, padding: '2px 6px', fontSize: 11 }}
                        placeholder="Google 이메일 (미입력 시 첫 로그인 때 본인 연결)"
                        value={realEmail}
                        onChange={(e) => {
                          const nextVal = e.target.value.trim().toLowerCase();
                          onUpdateMembers(
                            snapshot.members.map((item) =>
                              item.id === m.id
                                ? {
                                    ...item,
                                    email: nextVal || `${m.id}@example.com`,
                                    googleUid:
                                      nextVal === realEmail ? item.googleUid : undefined,
                                  }
                                : item
                            )
                          );
                        }}
                      />
                      {isGoogleBound && !isSelf && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          style={{ padding: '2px 6px', fontSize: 10.5 }}
                          onClick={() => {
                            onUpdateMembers(
                              snapshot.members.map((item) =>
                                item.id === m.id
                                  ? {
                                      ...item,
                                      email: `${m.id}@example.com`,
                                      googleUid: undefined,
                                    }
                                  : item
                              )
                            );
                            onNotify(`${m.name}의 Google 계정 연결이 해제되었습니다.`);
                          }}
                        >
                          연동해제
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. 일반 및 백업 */}
      {section === 'general' && (
        <div className="section-card">
          <div className="form-field">
            <label className="form-label">보드 이름</label>
            <input
              type="text"
              className="input-field"
              disabled={!canManageAll}
              value={snapshot.settings.boardName}
              onChange={(e) =>
                onUpdateSettings({ ...snapshot.settings, boardName: e.target.value })
              }
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label">주간 시작 요일</label>
              <select
                className="select-field"
                disabled={!canManageAll}
                value={snapshot.settings.weekStartsOn}
                onChange={(e) =>
                  onUpdateSettings({
                    ...snapshot.settings,
                    weekStartsOn: Number(e.target.value) as 0 | 1,
                  })
                }
              >
                <option value={1}>월요일 시작</option>
                <option value={0}>일요일 시작</option>
              </select>
            </div>

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input
                  type="checkbox"
                  disabled={!canManageAll}
                  checked={snapshot.settings.showCommonRow}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...snapshot.settings,
                      showCommonRow: e.target.checked,
                    })
                  }
                />
                <span>상단 [공통] 행 표시</span>
              </label>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="settings-naver-map-key">
              네이버 지도 Client ID (맛집 탭 Web Dynamic Map)
            </label>
            <input
              id="settings-naver-map-key"
              type="text"
              className="input-field"
              disabled={!canManageAll}
              placeholder="NCP Maps Client ID (ncpKeyId) 입력 시 전 팀원 자동 적용"
              value={snapshot.settings.naverMapClientId ?? ''}
              onChange={(e) => {
                const parsed = parseNaverClientKeyInput(e.target.value);
                onUpdateSettings({
                  ...snapshot.settings,
                  naverMapClientId: parsed.clientId,
                });
              }}
            />
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              NCP 콘솔 Services &gt; Maps &gt; Web 서비스 URL에{' '}
              <code>
                {typeof window !== 'undefined'
                  ? window.location.origin
                  : 'https://hundeng181.github.io'}
              </code>{' '}
              등록 후 Client ID 입력
            </span>
          </div>

          {snapshot.templates.length > 0 && canManageAll && (
            <div className="form-field">
              <span className="form-label">저장된 취합 템플릿</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {snapshot.templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '5px 8px',
                      background: 'var(--bg-subtle)',
                      borderRadius: 'var(--radius-xs)',
                      fontSize: 12,
                    }}
                  >
                    <span>⚡ {tpl.name}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() =>
                        onUpdateTemplates(snapshot.templates.filter((t) => t.id !== tpl.id))
                      }
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canManageAll && (
            <div
              style={{
                borderTop: '1px solid var(--border-light)',
                paddingTop: 10,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
              }}
            >
              <button type="button" className="btn btn-secondary btn-xs" onClick={onExportJson}>
                <Download size={12} />
                <span>JSON 백업</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') onImportJson(reader.result);
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={12} />
                <span>백업 불러오기</span>
              </button>

              <button type="button" className="btn btn-danger btn-xs" onClick={onResetToSeed}>
                <RotateCcw size={12} />
                <span>초기화</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 멤버 영구 삭제 확인 팝업 */}
      {pendingDeleteMember && (
        <ConfirmDialog
          title="멤버 삭제"
          message={`「${pendingDeleteMember.name}」 멤버를 삭제합니다.`}
          subMessage="해당 멤버의 일정·종합 응답 기록도 함께 삭제됩니다. 계속하시겠습니까?"
          confirmLabel="삭제"
          cancelLabel="취소"
          variant="danger"
          onConfirm={() => {
            onDeleteMember(pendingDeleteMember.id);
            setPendingDeleteMember(null);
          }}
          onCancel={() => setPendingDeleteMember(null)}
        />
      )}
    </section>
  );
};
