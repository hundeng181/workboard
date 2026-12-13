import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type AppTab,
  type BoardDatabaseSnapshot,
  type BoardSettings,
  type Member,
  type PollItem,
  type PollResponse,
  type PollTemplate,
  type ScheduleItem,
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
  computeDailyAvailability,
  formatWeekHeaderLabel,
  getTodayDateKey,
  getWeekDays,
  isScheduleActiveOnDate,
} from './utils/dateUtils';
import { LoginGate } from './components/auth/LoginGate';
import { TopHeader } from './components/calendar/TopHeader';
import { WeeklyMatrixGrid } from './components/calendar/WeeklyMatrixGrid';
import { CellDetailModal } from './components/calendar/CellDetailModal';
import { ScheduleModal } from './components/calendar/ScheduleModal';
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

  // 네모칸 터치 상세 팝업 상태
  const [cellPopupState, setCellPopupState] = useState<{
    open: boolean;
    memberId: string;
    dateKey: string;
  }>({ open: false, memberId: COMMON_ROW_ID, dateKey: getTodayDateKey() });

  // 네모칸 색상/일정 지정 모달 상태
  const [scheduleModalState, setScheduleModalState] = useState<{
    open: boolean;
    item?: ScheduleItem | null;
    memberId: string;
    dateKey: string;
  }>({ open: false, memberId: COMMON_ROW_ID, dateKey: getTodayDateKey() });

  const [pollCreateState, setPollCreateState] = useState<{
    open: boolean;
    template?: PollTemplate | null;
  }>({ open: false });

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isBotModalOpen, setIsBotModalOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // 라이트/다크 테마 동기화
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
    const found = db.members.find((m) => m.id === memberId);
    if (found) {
      pushToast(`${found.name} (${getRoleDisplayName(found.role)}) 로그인됨`);
    }
  };

  const handleLogout = () => {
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

  const userCanEdit = canEditSchedules(currentUser);

  // 네모칸 터치: 색상이 칠해져 있으면 상세 팝업, 빈 칸이면 색상 지정 팝업
  const handleSquareTap = (
    memberId: string,
    dateKey: string,
    cellItems: ScheduleItem[]
  ) => {
    if (cellItems.length > 0) {
      setCellPopupState({ open: true, memberId, dateKey });
    } else if (userCanEdit) {
      setScheduleModalState({ open: true, item: null, memberId, dateKey });
    }
  };

  const handleSaveSchedule = (item: ScheduleItem) => {
    setDb((prev) => {
      const exists = prev.schedules.some((s) => s.id === item.id);
      const nextSchedules = exists
        ? prev.schedules.map((s) => (s.id === item.id ? item : s))
        : [...prev.schedules, item];
      return { ...prev, schedules: nextSchedules };
    });
    setScheduleModalState((s) => ({ ...s, open: false }));
    pushToast('저장되었습니다.');
  };

  const handleDeleteSchedule = (id: string) => {
    setDb((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((s) => s.id !== id),
    }));
    setScheduleModalState((s) => ({ ...s, open: false }));
    pushToast('삭제되었습니다.');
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

  const handleCreatePoll = (newPoll: PollItem, newTemplate?: PollTemplate) => {
    setDb((prev) => ({
      ...prev,
      polls: [newPoll, ...prev.polls],
      templates: newTemplate ? [...prev.templates, newTemplate] : prev.templates,
    }));
    setPollCreateState({ open: false });
    pushToast(`「${newPoll.title}」 생성 완료`);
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

  const cellPopupItems = cellPopupState.open
    ? db.schedules.filter(
        (s) =>
          s.memberId === cellPopupState.memberId &&
          visibleLayerIds.has(s.layerId) &&
          isScheduleActiveOnDate(s, cellPopupState.dateKey)
      )
    : [];

  return (
    <div className="app-outer">
      <div className="app-shell">
        {/* 상단 헤더 + 탭 바 (일정 | 취합 | 설정) */}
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

        {/* 탭 1: 메인 일정 (이름 옆 텍스트 없는 컬러 네모칸 + 하단 색상 범례) */}
        {activeTab === 'schedule' && (
          <>
            <WeeklyMatrixGrid
              weekCols={weekCols}
              weekRangeLabel={weekRangeLabel}
              isCurrentWeek={isCurrentWeek}
              todayAvailability={todayAvailability}
              members={db.members}
              currentUserId={currentUser.id}
              layers={db.layers}
              visibleLayerIds={visibleLayerIds}
              schedules={db.schedules}
              showCommonRow={db.settings.showCommonRow}
              onPrevWeek={() => setAnchorDateKey((k) => addDays(k, -7))}
              onNextWeek={() => setAnchorDateKey((k) => addDays(k, 7))}
              onGoToday={() => setAnchorDateKey(getTodayDateKey())}
              onSquareTap={handleSquareTap}
            />

            <LayerToggleBar
              layers={db.layers}
              visibleLayerIds={visibleLayerIds}
              onToggleLayer={handleToggleLayer}
              onShowAllLayers={handleShowAllLayers}
            />
          </>
        )}

        {/* 탭 2: 취합·체크 */}
        {activeTab === 'polls' && (
          <PollsSidebar
            polls={db.polls}
            templates={db.templates}
            members={db.members}
            currentUser={currentUser}
            canManagePolls={canManagePolls(currentUser)}
            canSendReminders={canSendReminders(currentUser)}
            onOpenCreateModal={(template) =>
              setPollCreateState({ open: true, template: template ?? null })
            }
            onUpdateResponse={handleUpdatePollResponse}
            onTriggerKakaoReminder={handleTriggerKakaoReminder}
            onToggleArchivePoll={(pollId, archive) => {
              setDb((prev) => ({
                ...prev,
                polls: prev.polls.map((p) =>
                  p.id === pollId ? { ...p, isArchived: archive } : p
                ),
              }));
              pushToast(archive ? '보관함으로 이동됨' : '진행 중으로 복원됨');
            }}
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
              setVisibleLayerIds(new Set(reset.layers.map((l) => l.id)));
              pushToast('초기 데이터로 리셋됨');
            }}
            onNotify={pushToast}
          />
        )}
      </div>

      {/* 네모칸 상세 확인 팝업 */}
      {cellPopupState.open && cellPopupItems.length > 0 && (
        <CellDetailModal
          memberId={cellPopupState.memberId}
          dateKey={cellPopupState.dateKey}
          items={cellPopupItems}
          members={db.members}
          layers={db.layers}
          canEdit={userCanEdit}
          onEditItem={(item) => {
            setCellPopupState((s) => ({ ...s, open: false }));
            setScheduleModalState({
              open: true,
              item,
              memberId: item.memberId,
              dateKey: item.date,
            });
          }}
          onDeleteItem={(id) => {
            handleDeleteSchedule(id);
            if (cellPopupItems.length <= 1) {
              setCellPopupState((s) => ({ ...s, open: false }));
            }
          }}
          onAddNewOnCell={(memberId, dateKey) => {
            setCellPopupState((s) => ({ ...s, open: false }));
            setScheduleModalState({ open: true, item: null, memberId, dateKey });
          }}
          onClose={() => setCellPopupState((s) => ({ ...s, open: false }))}
        />
      )}

      {/* 네모칸 색상 지정 / 수정 모달 */}
      {scheduleModalState.open && (
        <ScheduleModal
          initialItem={scheduleModalState.item}
          defaultMemberId={scheduleModalState.memberId}
          defaultDateKey={scheduleModalState.dateKey}
          members={db.members}
          layers={db.layers}
          canEdit={userCanEdit}
          currentUserId={currentUser.id}
          onSave={handleSaveSchedule}
          onDelete={handleDeleteSchedule}
          onClose={() => setScheduleModalState((s) => ({ ...s, open: false }))}
        />
      )}

      {/* 새 취합 생성 모달 */}
      {pollCreateState.open && (
        <PollCreateModal
          initialTemplate={pollCreateState.template}
          templates={db.templates}
          members={db.members}
          currentUserId={currentUser.id}
          onCreatePoll={handleCreatePoll}
          onClose={() => setPollCreateState({ open: false })}
        />
      )}

      {/* 일정 요약 공유 모달 */}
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

      {/* 알림봇 큐 모달 */}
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
              <CheckCircle2 size={14} style={{ color: '#34d399', flexShrink: 0 }} />
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
