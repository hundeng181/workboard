import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  type AppTab,
  type BoardDatabaseSnapshot,
  type BoardSettings,
  type Member,
  type PollItem,
  type PollResponse,
  type PollTemplate,
  type ScheduleLayer,
  type ThemeMode,
} from './types/board';
import {
  canEditSchedules,
  canManageMembers,
  canManagePolls,
  canSendReminders,
  getRoleDisplayName,
  loadSavedMemberId,
  saveAuthMemberId,
} from './services/authService';
import {
  buildKakaoReminderMessage,
  createReminderQueueEntry,
  evaluatePollCompletion,
} from './services/botService';
import {
  downloadSnapshotAsJson,
  loadBoardDatabase,
  loadThemeMode,
  parseImportedSnapshotJson,
  resetBoardDatabaseToSeed,
  saveBoardDatabase,
  saveThemeMode,
} from './services/dataService';
import {
  addDays,
  applyDraftStatusMapToSchedules,
  computeDailyAvailability,
  formatWeekHeaderLabel,
  getSavedCellPrimaryLayerId,
  getTodayDateKey,
  getWeekDays,
  makeDraftCellKey,
} from './utils/dateUtils';
import { LoginGate } from './components/auth/LoginGate';
import { TopHeader } from './components/calendar/TopHeader';
import { WeeklyMatrixGrid } from './components/calendar/WeeklyMatrixGrid';
import { LayerToggleBar } from './components/layers/LayerToggleBar';
import { PollsSidebar } from './components/sidebar/PollsSidebar';
import { PollCreateModal } from './components/sidebar/PollCreateModal';
import { TextExporterModal } from './components/admin/TextExporterModal';
import { BotStatusModal } from './components/admin/BotStatusModal';
import { AdminSettingsModal } from './components/admin/AdminSettingsModal';

interface ToastMessage {
  id: number;
  text: string;
}

export function App() {
  const [db, setDb] = useState<BoardDatabaseSnapshot>(() => loadBoardDatabase());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [activeTab, setActiveTab] = useState<AppTab>('schedule');

  const [authMemberId, setAuthMemberId] = useState<string | null>(() =>
    loadSavedMemberId('m-1')
  );
  const [anchorDateKey, setAnchorDateKey] = useState<string>(() => getTodayDateKey());
  const [visibleLayerIds, setVisibleLayerIds] = useState<Set<string>>(
    () => new Set(db.layers.map((l) => l.id))
  );

  // 주간 상태 변경 임시 저장소: key = `${memberId}::${dateKey}`, value = layerId | null
  const [draftStatusMap, setDraftStatusMap] = useState<Record<string, string | null>>(
    {}
  );

  const [pollCreateState, setPollCreateState] = useState<{
    open: boolean;
    template?: PollTemplate | null;
    editingPoll?: PollItem | null;
  }>({ open: false });

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isBotModalOpen, setIsBotModalOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  useEffect(() => {
    saveThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    saveBoardDatabase(db);
  }, [db]);

  useEffect(() => {
    setVisibleLayerIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const layer of db.layers) {
        if (!next.has(layer.id)) {
          next.add(layer.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [db.layers]);

  // 마감 30분 전 자동 알림봇 큐 등록
  useEffect(() => {
    const checkAutoReminders = () => {
      const now = Date.now();
      setDb((prev) => {
        let updated = false;
        const newQueue = [...prev.reminderQueue];
        const nextPolls = prev.polls.map((poll) => {
          if (poll.isArchived || !poll.autoRemind30Min || poll.autoRemindQueued) {
            return poll;
          }
          const remainMs = new Date(poll.deadline).getTime() - now;
          if (remainMs > 0 && remainMs <= 30 * 60 * 1000) {
            const metrics = evaluatePollCompletion(poll, prev.members);
            if (
              metrics.incompleteMembers.length > 0 ||
              metrics.unpaidDoneMembers.length > 0
            ) {
              const entry = createReminderQueueEntry({
                boardName: prev.settings.boardName,
                targetRoom: prev.settings.kakaoTargetRoom,
                boardWebUrl: prev.settings.boardWebUrl,
                poll,
                metrics,
                triggerType: 'auto_30min',
              });
              newQueue.push(entry);
              updated = true;
              return { ...poll, autoRemindQueued: true };
            }
          }
          return poll;
        });

        if (!updated) return prev;
        return { ...prev, polls: nextPolls, reminderQueue: newQueue };
      });
    };

    checkAutoReminders();
    const timer = setInterval(checkAutoReminders, 30000);
    return () => clearInterval(timer);
  }, []);

  const activeMembers = useMemo(
    () =>
      db.members
        .filter((m) => m.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [db.members]
  );

  const currentUser: Member | null = useMemo(() => {
    if (!authMemberId) return null;
    return activeMembers.find((m) => m.id === authMemberId) ?? null;
  }, [authMemberId, activeMembers]);

  const weekCols = useMemo(
    () => getWeekDays(anchorDateKey, db.settings.weekStartsOn),
    [anchorDateKey, db.settings.weekStartsOn]
  );

  const weekRangeLabel = useMemo(() => formatWeekHeaderLabel(weekCols), [weekCols]);
  const todayKey = getTodayDateKey();
  const isCurrentWeek = useMemo(
    () => weekCols.some((c) => c.dateKey === todayKey),
    [weekCols, todayKey]
  );

  const todayAvailability = useMemo(
    () => computeDailyAvailability(todayKey, db.members, db.schedules, db.layers),
    [todayKey, db.members, db.schedules, db.layers]
  );

  const handleToggleTheme = () => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleLoginAs = (memberId: string) => {
    setAuthMemberId(memberId);
    saveAuthMemberId(memberId);
    setDraftStatusMap({});
    const found = db.members.find((m) => m.id === memberId);
    if (found) {
      pushToast(`${found.name} (${getRoleDisplayName(found.role)}) 전환됨`);
    }
  };

  const handleLogout = () => {
    setDraftStatusMap({});
    setAuthMemberId(null);
    saveAuthMemberId(null);
  };

  if (!currentUser) {
    const demoOptions = activeMembers.map((m) => ({
      id: m.id,
      label: m.name,
      roleDesc: getRoleDisplayName(m.role),
    }));

    return (
      <LoginGate
        boardName={db.settings.boardName}
        demoOptions={demoOptions}
        onLoginAs={handleLoginAs}
      />
    );
  }

  const canEditAllRows = canEditSchedules(currentUser);

  // 요일 칸(단일 또는 연속 드래그 범위)에서 펼침 색상을 선택했을 때 draftStatusMap에 일괄 기록
  const handleSelectDraftStatus = (
    memberId: string,
    dateKeys: string[],
    layerId: string | null
  ) => {
    if (!canEditAllRows && memberId !== currentUser.id) {
      pushToast('본인 이름 행만 변경할 수 있습니다.');
      return;
    }

    if (layerId) {
      setVisibleLayerIds((prev) => {
        if (prev.has(layerId)) return prev;
        const next = new Set(prev);
        next.add(layerId);
        return next;
      });
    }

    setDraftStatusMap((prev) => {
      const next = { ...prev };
      for (const dateKey of dateKeys) {
        const savedLayerId = getSavedCellPrimaryLayerId(db.schedules, memberId, dateKey);
        const key = makeDraftCellKey(memberId, dateKey);
        if (savedLayerId === layerId) {
          delete next[key];
        } else {
          next[key] = layerId;
        }
      }
      return next;
    });
  };

  // 하단 [반영] 버튼 클릭 시 주간 변경 상태 일괄 저장
  const handleApplyDrafts = () => {
    const count = Object.keys(draftStatusMap).length;
    if (count === 0) return;

    setDb((prev) => ({
      ...prev,
      schedules: applyDraftStatusMapToSchedules({
        schedules: prev.schedules,
        draftMap: draftStatusMap,
        layers: prev.layers,
        actorId: currentUser.id,
      }),
    }));
    setDraftStatusMap({});
    pushToast(`주간 상태 ${count}건이 반영되었습니다.`);
  };

  const handleDiscardDrafts = () => {
    setDraftStatusMap({});
    pushToast('선택한 변경사항을 취소했습니다.');
  };

  const handleToggleLayer = (layerId: string) => {
    setVisibleLayerIds((prev) => {
      const next = new Set(prev);
      if (next.has(layerId)) {
        next.delete(layerId);
      } else {
        next.add(layerId);
      }
      return next;
    });
  };

  const handleShowAllLayers = () => {
    setVisibleLayerIds(new Set(db.layers.map((l) => l.id)));
  };

  const handleSavePoll = (savedPoll: PollItem) => {
    const isEditing = db.polls.some((p) => p.id === savedPoll.id);
    setDb((prev) => ({
      ...prev,
      polls: isEditing
        ? prev.polls.map((p) => (p.id === savedPoll.id ? savedPoll : p))
        : [savedPoll, ...prev.polls],
    }));
    setPollCreateState({ open: false });
    pushToast(
      isEditing
        ? `「${savedPoll.title}」 수정 완료`
        : `「${savedPoll.title}」 추가 완료`
    );
  };

  const handleUpdatePollResponse = (
    pollId: string,
    memberId: string,
    patch: Partial<PollResponse>
  ) => {
    setDb((prev) => ({
      ...prev,
      polls: prev.polls.map((poll) => {
        if (poll.id !== pollId) return poll;
        const existing: PollResponse = poll.responses[memberId] ?? {
          memberId,
          status: 'unchecked',
          textValue: '',
          isPaid: false,
          updatedAt: '',
        };
        return {
          ...poll,
          responses: {
            ...poll.responses,
            [memberId]: {
              ...existing,
              ...patch,
              updatedAt: new Date().toISOString(),
            },
          },
        };
      }),
    }));
  };

  const handleTriggerKakaoReminder = async (poll: PollItem) => {
    const metrics = evaluatePollCompletion(poll, db.members);
    if (
      metrics.incompleteMembers.length === 0 &&
      metrics.unpaidDoneMembers.length === 0
    ) {
      pushToast('미완료 인원이 없습니다.');
      return;
    }

    const queueEntry = createReminderQueueEntry({
      boardName: db.settings.boardName,
      targetRoom: db.settings.kakaoTargetRoom,
      boardWebUrl: db.settings.boardWebUrl,
      poll,
      metrics,
      triggerType: 'manual',
    });

    setDb((prev) => ({
      ...prev,
      reminderQueue: [...prev.reminderQueue, queueEntry],
    }));

    const clipText = buildKakaoReminderMessage({
      boardName: db.settings.boardName,
      poll,
      metrics,
      boardWebUrl: db.settings.boardWebUrl,
    });

    try {
      await navigator.clipboard.writeText(clipText);
      pushToast('알림봇 큐 등록 + 클립보드 복사 완료');
    } catch {
      pushToast('알림봇 큐에 등록되었습니다.');
    }
  };

  const handleSimulateBotPoll = () => {
    const pendingCount = db.reminderQueue.filter((q) => q.status === 'pending').length;
    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      botHeartbeat: {
        ...prev.botHeartbeat,
        lastPing: nowIso,
      },
      reminderQueue: prev.reminderQueue.map((q) =>
        q.status === 'pending' ? { ...q, status: 'sent', sentAt: nowIso } : q
      ),
    }));
    pushToast(
      pendingCount > 0
        ? `알림봇 폴링 완료 (${pendingCount}건 전송)`
        : '알림봇 상태 갱신됨'
    );
  };

  const handleSimulateBotOffline = () => {
    const twentyFiveMinsAgo = new Date(Date.now() - 25 * 60 * 1000).toISOString();
    setDb((prev) => ({
      ...prev,
      botHeartbeat: {
        ...prev.botHeartbeat,
        lastPing: twentyFiveMinsAgo,
      },
    }));
    pushToast('알림봇 지연 상태로 전환됨');
  };

  const activePollCount = db.polls.filter((p) => !p.isArchived).length;
  const pendingBotQueueCount = db.reminderQueue.filter((q) => q.status === 'pending').length;

  return (
    <div className="app-outer">
      <div className="app-shell">
        <TopHeader
          boardName={db.settings.boardName}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          themeMode={themeMode}
          onToggleTheme={handleToggleTheme}
          botHeartbeat={db.botHeartbeat}
          pendingBotQueueCount={pendingBotQueueCount}
          currentUser={currentUser}
          allActiveMembers={activeMembers}
          activePollCount={activePollCount}
          onSwitchUser={handleLoginAs}
          onOpenExportModal={() => setIsExportModalOpen(true)}
          onOpenBotModal={() => setIsBotModalOpen(true)}
          onLogout={handleLogout}
        />

        {/* 탭 1: 메인 일정 (초밀착 행 + 컬러 펼침 선택 + 하단 반영 바 + 범례) */}
        {activeTab === 'schedule' && (
          <>
            <WeeklyMatrixGrid
              weekCols={weekCols}
              weekRangeLabel={weekRangeLabel}
              isCurrentWeek={isCurrentWeek}
              todayAvailability={todayAvailability}
              members={db.members}
              currentUserId={currentUser.id}
              canEditAllRows={canEditAllRows}
              layers={db.layers}
              visibleLayerIds={visibleLayerIds}
              schedules={db.schedules}
              showCommonRow={db.settings.showCommonRow}
              draftStatusMap={draftStatusMap}
              onSelectDraftStatus={handleSelectDraftStatus}
              onApplyDrafts={handleApplyDrafts}
              onDiscardDrafts={handleDiscardDrafts}
              onPrevWeek={() => setAnchorDateKey((k) => addDays(k, -7))}
              onNextWeek={() => setAnchorDateKey((k) => addDays(k, 7))}
              onGoToday={() => setAnchorDateKey(getTodayDateKey())}
              onNotify={pushToast}
            />

            <LayerToggleBar
              layers={db.layers}
              visibleLayerIds={visibleLayerIds}
              onToggleLayer={handleToggleLayer}
              onShowAllLayers={handleShowAllLayers}
            />
          </>
        )}

        {/* 탭 2: 종합 */}
        {activeTab === 'polls' && (
          <PollsSidebar
            polls={db.polls}
            templates={db.templates}
            members={db.members}
            currentUser={currentUser}
            canManagePolls={canManagePolls(currentUser)}
            canSendReminders={canSendReminders(currentUser)}
            onOpenCreateModal={(template) =>
              setPollCreateState({
                open: true,
                template: template ?? null,
                editingPoll: null,
              })
            }
            onOpenEditModal={(poll) =>
              setPollCreateState({
                open: true,
                template: null,
                editingPoll: poll,
              })
            }
            onUpdateResponse={handleUpdatePollResponse}
            onTriggerKakaoReminder={handleTriggerKakaoReminder}
            onDeletePoll={(pollId) => {
              setDb((prev) => ({
                ...prev,
                polls: prev.polls.filter((p) => p.id !== pollId),
              }));
              pushToast('삭제되었습니다.');
            }}
            onNotify={pushToast}
          />
        )}

        {/* 탭 3: 설정 */}
        {activeTab === 'settings' && (
          <AdminSettingsModal
            snapshot={db}
            currentUser={currentUser}
            canManageAll={canManageMembers(currentUser)}
            themeMode={themeMode}
            onToggleTheme={handleToggleTheme}
            onUpdateSettings={(nextSettings: BoardSettings) =>
              setDb((prev) => ({ ...prev, settings: nextSettings }))
            }
            onUpdateMembers={(nextMembers: Member[]) =>
              setDb((prev) => ({ ...prev, members: nextMembers }))
            }
            onUpdateLayers={(nextLayers: ScheduleLayer[]) =>
              setDb((prev) => ({ ...prev, layers: nextLayers }))
            }
            onUpdateTemplates={(nextTemplates: PollTemplate[]) =>
              setDb((prev) => ({ ...prev, templates: nextTemplates }))
            }
            onExportJson={() => {
              downloadSnapshotAsJson(db);
              pushToast('백업 파일 다운로드 시작');
            }}
            onImportJson={(jsonText: string) => {
              try {
                const imported = parseImportedSnapshotJson(jsonText);
                setDb(imported);
                setDraftStatusMap({});
                pushToast('백업 복원 완료');
              } catch (err) {
                pushToast(
                  err instanceof Error ? err.message : '복원 중 오류가 발생했습니다.'
                );
              }
            }}
            onResetToSeed={() => {
              const reset = resetBoardDatabaseToSeed();
              setDb(reset);
              setDraftStatusMap({});
              setVisibleLayerIds(new Set(reset.layers.map((l) => l.id)));
              pushToast('초기 데이터로 리셋됨');
            }}
            onNotify={pushToast}
          />
        )}
      </div>

      {pollCreateState.open && (
        <PollCreateModal
          initialTemplate={pollCreateState.template}
          editingPoll={pollCreateState.editingPoll}
          templates={db.templates}
          members={db.members}
          currentUserId={currentUser.id}
          onSavePoll={handleSavePoll}
          onClose={() => setPollCreateState({ open: false })}
        />
      )}

      {isExportModalOpen && (
        <TextExporterModal
          boardName={db.settings.boardName}
          weekCols={weekCols}
          members={db.members}
          schedules={db.schedules}
          layers={db.layers}
          onClose={() => setIsExportModalOpen(false)}
          onNotify={pushToast}
        />
      )}

      {isBotModalOpen && (
        <BotStatusModal
          botHeartbeat={db.botHeartbeat}
          reminderQueue={db.reminderQueue}
          targetRoom={db.settings.kakaoTargetRoom}
          boardWebUrl={db.settings.boardWebUrl}
          onSimulateBotPoll={handleSimulateBotPoll}
          onSimulateBotOffline={handleSimulateBotOffline}
          onClearSentQueue={() =>
            setDb((prev) => ({
              ...prev,
              reminderQueue: prev.reminderQueue.filter((q) => q.status === 'pending'),
            }))
          }
          onClose={() => setIsBotModalOpen(false)}
          onNotify={pushToast}
        />
      )}

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast-item">
              <CheckCircle2 size={14} style={{ color: '#56ad80', flexShrink: 0 }} />
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
