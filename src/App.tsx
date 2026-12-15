import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type AppTab,
  type BoardDatabaseSnapshot,
  type BoardSettings,
  type GameConfig,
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
  applyPeriodRangeToSchedules,
  computeDailyAvailability,
  formatWeekHeaderLabel,
  getSavedCellPrimaryLayerId,
  getTodayDateKey,
  getWeekDays,
  makeDraftCellKey,
  resetWeekSchedules,
} from './utils/dateUtils';
import { LoginGate } from './components/auth/LoginGate';
import { TopHeader } from './components/calendar/TopHeader';
import { WeeklyMatrixGrid } from './components/calendar/WeeklyMatrixGrid';
import { LayerToggleBar } from './components/layers/LayerToggleBar';
import { PollsSidebar } from './components/sidebar/PollsSidebar';
import { PollCreateModal } from './components/sidebar/PollCreateModal';
import { GamesTabView } from './components/games/GamesTabView';
import { CalculatorPlaceholderView } from './components/calculator/CalculatorPlaceholderView';
import { ConfirmDialog } from './components/common/ConfirmDialog';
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

  // 초기화 확인 팝업 상태 ('me': 본인 이번주 / 'all': 전인원 이번주 / 'seed': 설정 전체 초기화)
  const [resetConfirmState, setResetConfirmState] = useState<{
    open: boolean;
    target: 'me' | 'all' | 'seed';
  }>({ open: false, target: 'me' });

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

  const availableTodayMemberIds = useMemo(() => {
    const absentSet = new Set(todayAvailability.absentDetails.map((d) => d.member.id));
    return activeMembers.filter((m) => !absentSet.has(m.id)).map((m) => m.id);
  }, [activeMembers, todayAvailability]);

  const resolvedGameConfig: GameConfig = useMemo(() => {
    const totalCount = Math.max(2, activeMembers.length);
    const defaultWeights = Object.fromEntries(activeMembers.map((m) => [m.id, 10]));
    if (db.gameConfig && db.gameConfig.participantIds.length > 0) {
      return {
        participantIds: db.gameConfig.participantIds,
        maxParticipants:
          typeof db.gameConfig.maxParticipants === 'number' &&
          db.gameConfig.maxParticipants >= 2
            ? Math.min(db.gameConfig.maxParticipants, totalCount)
            : totalCount,
        weights: {
          ...defaultWeights,
          ...(db.gameConfig.weights ?? {}),
        },
        winnerCount: db.gameConfig.winnerCount || 1,
      };
    }
    return {
      participantIds: activeMembers.map((m) => m.id),
      maxParticipants: totalCount,
      weights: defaultWeights,
      winnerCount: 1,
    };
  }, [db.gameConfig, activeMembers]);

  const handleToggleTheme = () => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleLoginAs = (memberId: string) => {
    setAuthMemberId(memberId);
    saveAuthMemberId(memberId);
    setDraftStatusMap({});
    setResetConfirmState({ open: false, target: 'me' });
    const found = db.members.find((m) => m.id === memberId);
    if (found) {
      pushToast(`${found.name} (${getRoleDisplayName(found.role)}) 전환됨`);
    }
  };

  const handleLogout = () => {
    setDraftStatusMap({});
    setResetConfirmState({ open: false, target: 'me' });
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

  const isOwnerAdmin = canManageMembers(currentUser);
  const isAdminOrManager =
    currentUser.role === 'owner' || currentUser.role === 'sub_admin';
  const canEditAllRows = canEditSchedules(currentUser);
  const canResetAllWeek = isOwnerAdmin || canEditAllRows;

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

  // [취소] 버튼: 반영 전 임시 선택한 상태를 모두 취소
  const handleDiscardDrafts = () => {
    setDraftStatusMap({});
    pushToast('반영 전 선택한 변경을 취소했습니다.');
  };

  // [기간설정] 반영: 개인 본인 기본, 타인 이름 선택은 관리자/매니저만 허용
  const handleApplyPeriodRange = (
    memberId: string,
    startDate: string,
    endDate: string,
    layerId: string | null
  ) => {
    if (!isAdminOrManager && memberId !== currentUser.id) {
      pushToast('다른 멤버의 기간설정은 관리자/매니저만 가능합니다.');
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

    setDb((prev) => ({
      ...prev,
      schedules: applyPeriodRangeToSchedules({
        schedules: prev.schedules,
        memberId,
        startDate,
        endDate,
        layerId,
        layers: prev.layers,
        actorId: currentUser.id,
      }),
    }));

    // 해당 멤버·기간에 겹치는 미반영 draft가 있으면 함께 정리
    setDraftStatusMap((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        const sepIdx = key.indexOf('::');
        if (sepIdx === -1) continue;
        const mId = key.slice(0, sepIdx);
        const dKey = key.slice(sepIdx + 2);
        if (mId === memberId && dKey >= startDate && dKey <= endDate) {
          delete next[key];
        }
      }
      return next;
    });

    const targetLabel =
      memberId === COMMON_ROW_ID
        ? '공통'
        : db.members.find((m) => m.id === memberId)?.name ?? '본인';
    const layerLabel =
      layerId === null
        ? '일정 해제'
        : db.layers.find((l) => l.id === layerId)?.name ?? '일정';

    pushToast(`${targetLabel} · ${startDate.slice(5)}~${endDate.slice(5)} (${layerLabel}) 기간반영 완료`);
  };

  // 확인 팝업에서 [확인] 클릭 시 초기화 실행
  const handleConfirmResetAction = () => {
    if (resetConfirmState.target === 'seed') {
      const reset = resetBoardDatabaseToSeed();
      setDb(reset);
      setDraftStatusMap({});
      setVisibleLayerIds(new Set(reset.layers.map((l) => l.id)));
      setResetConfirmState({ open: false, target: 'me' });
      pushToast('전체 보드 데이터가 초기 상태로 리셋되었습니다.');
      return;
    }

    if (weekCols.length === 0) {
      setResetConfirmState({ open: false, target: 'me' });
      return;
    }
    const weekStartKey = weekCols[0].dateKey;
    const weekEndKey = weekCols[weekCols.length - 1].dateKey;
    const isAll = resetConfirmState.target === 'all' && canResetAllWeek;

    setDb((prev) => ({
      ...prev,
      schedules: resetWeekSchedules({
        schedules: prev.schedules,
        weekStartKey,
        weekEndKey,
        targetMemberId: isAll ? 'ALL' : currentUser.id,
      }),
    }));

    setDraftStatusMap((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        const sepIdx = key.indexOf('::');
        if (sepIdx === -1) continue;
        const mId = key.slice(0, sepIdx);
        const dKey = key.slice(sepIdx + 2);
        if (
          dKey >= weekStartKey &&
          dKey <= weekEndKey &&
          (isAll || mId === currentUser.id)
        ) {
          delete next[key];
        }
      }
      return next;
    });

    setResetConfirmState({ open: false, target: 'me' });
    pushToast(
      isAll
        ? `이번 주(${weekRangeLabel}) 전 인원 일정이 초기화되었습니다.`
        : `이번 주(${weekRangeLabel}) 내 일정이 초기화되었습니다.`
    );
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

        {/* 탭 1: 메인 일정 (초밀착 행 + 1줄 통합 [기간설정 | 취소·초기화·반영] 바 + 범례) */}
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
              canSelectOtherMemberForPeriod={isAdminOrManager}
              canResetAllWeek={canResetAllWeek}
              layers={db.layers}
              visibleLayerIds={visibleLayerIds}
              schedules={db.schedules}
              showCommonRow={db.settings.showCommonRow}
              draftStatusMap={draftStatusMap}
              onSelectDraftStatus={handleSelectDraftStatus}
              onApplyDrafts={handleApplyDrafts}
              onDiscardDrafts={handleDiscardDrafts}
              onRequestResetMyWeek={() =>
                setResetConfirmState({ open: true, target: 'me' })
              }
              onRequestResetAllWeek={() => {
                if (!canResetAllWeek) return;
                setResetConfirmState({ open: true, target: 'all' });
              }}
              onApplyPeriodRange={handleApplyPeriodRange}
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

        {/* 탭 3: 게임 (누구나 참석자 체크 + 관리자 최대 참석자 지정 + 카톡 공유) */}
        {activeTab === 'games' && (
          <GamesTabView
            boardName={db.settings.boardName}
            members={db.members}
            availableTodayMemberIds={availableTodayMemberIds}
            gameConfig={resolvedGameConfig}
            isOwnerAdmin={isOwnerAdmin}
            onUpdateGameConfig={(nextConfig: GameConfig) =>
              setDb((prev) => ({ ...prev, gameConfig: nextConfig }))
            }
            onNotify={pushToast}
          />
        )}

        {/* 탭 4: 계산기 (자동계산기 미구현 탭) */}
        {activeTab === 'calculator' && <CalculatorPlaceholderView />}

        {/* 탭 5: 설정 */}
        {activeTab === 'settings' && (
          <AdminSettingsModal
            snapshot={db}
            currentUser={currentUser}
            canManageAll={isOwnerAdmin}
            themeMode={themeMode}
            onToggleTheme={handleToggleTheme}
            onUpdateSettings={(nextSettings: BoardSettings) =>
              setDb((prev) => ({ ...prev, settings: nextSettings }))
            }
            onUpdateMembers={(nextMembers: Member[]) =>
              setDb((prev) => {
                const prevActiveCount = prev.members.filter((m) => m.isActive).length;
                const nextActiveIds = nextMembers
                  .filter((m) => m.isActive)
                  .map((m) => m.id);
                const prevIds = new Set(prev.members.map((m) => m.id));
                const addedActiveIds = nextActiveIds.filter((id) => !prevIds.has(id));

                let nextGameConfig = prev.gameConfig;
                if (nextGameConfig && addedActiveIds.length > 0) {
                  const wasFullMax =
                    (nextGameConfig.maxParticipants || prevActiveCount) >=
                    prevActiveCount;
                  const nextMax = wasFullMax
                    ? Math.max(2, nextActiveIds.length)
                    : Math.min(nextGameConfig.maxParticipants, Math.max(2, nextActiveIds.length));
                  const nextPartIds = wasFullMax
                    ? [...nextGameConfig.participantIds, ...addedActiveIds].slice(
                        0,
                        nextMax
                      )
                    : nextGameConfig.participantIds.slice(0, nextMax);
                  const nextWeights = { ...(nextGameConfig.weights ?? {}) };
                  for (const id of addedActiveIds) {
                    if (typeof nextWeights[id] !== 'number') nextWeights[id] = 10;
                  }
                  nextGameConfig = {
                    ...nextGameConfig,
                    maxParticipants: nextMax,
                    participantIds: nextPartIds,
                    weights: nextWeights,
                  };
                }

                return {
                  ...prev,
                  members: nextMembers,
                  gameConfig: nextGameConfig,
                };
              })
            }
            onDeleteMember={(memberId: string) => {
              if (!isOwnerAdmin || memberId === currentUser.id) return;
              const target = db.members.find((m) => m.id === memberId);
              if (!target || db.members.length <= 1) return;

              setDb((prev) => {
                const remainingMembers = prev.members
                  .filter((m) => m.id !== memberId)
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((m, idx) => ({ ...m, sortOrder: idx + 1 }));

                const remainingSchedules = prev.schedules.filter(
                  (s) => s.memberId !== memberId
                );

                const remainingPolls = prev.polls.map((poll) => {
                  if (!Object.prototype.hasOwnProperty.call(poll.responses, memberId)) {
                    return poll;
                  }
                  const nextResponses = { ...poll.responses };
                  delete nextResponses[memberId];
                  return { ...poll, responses: nextResponses };
                });

                let nextGameConfig = prev.gameConfig;
                if (nextGameConfig) {
                  const activeRemainIds = remainingMembers
                    .filter((m) => m.isActive)
                    .map((m) => m.id);
                  const maxCap = Math.max(2, activeRemainIds.length);
                  const nextMax = Math.max(
                    2,
                    Math.min(nextGameConfig.maxParticipants || maxCap, maxCap)
                  );
                  const filteredPart = nextGameConfig.participantIds.filter(
                    (id) => id !== memberId && activeRemainIds.includes(id)
                  );
                  const nextPartIds =
                    filteredPart.length >= 2
                      ? filteredPart.slice(0, nextMax)
                      : activeRemainIds.slice(0, nextMax);
                  const nextWeights = { ...(nextGameConfig.weights ?? {}) };
                  delete nextWeights[memberId];

                  nextGameConfig = {
                    participantIds: nextPartIds,
                    maxParticipants: nextMax,
                    weights: nextWeights,
                    winnerCount: Math.max(
                      1,
                      Math.min(nextGameConfig.winnerCount || 1, Math.max(1, nextPartIds.length))
                    ),
                  };
                }

                return {
                  ...prev,
                  members: remainingMembers,
                  schedules: remainingSchedules,
                  polls: remainingPolls,
                  gameConfig: nextGameConfig,
                };
              });

              setDraftStatusMap((prev) => {
                const next = { ...prev };
                const prefix = `${memberId}::`;
                for (const k of Object.keys(next)) {
                  if (k.startsWith(prefix)) delete next[k];
                }
                return next;
              });

              pushToast(`「${target.name}」 멤버가 삭제되었습니다.`);
            }}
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
            onResetToSeed={() =>
              setResetConfirmState({ open: true, target: 'seed' })
            }
            onNotify={pushToast}
          />
        )}
      </div>

      {/* 대시보드 디자인·크기에 맞춘 커스텀 초기화 확인 팝업 */}
      {resetConfirmState.open && (
        <ConfirmDialog
          title={
            resetConfirmState.target === 'seed'
              ? '보드 전체 데이터 초기화'
              : resetConfirmState.target === 'all'
                ? '전 인원 이번 주 일정 초기화'
                : '이번 주 일정 초기화'
          }
          message={
            resetConfirmState.target === 'seed'
              ? '설정한 색상·멤버·일정·종합 데이터가 모두 초기 상태로 초기화됩니다.'
              : resetConfirmState.target === 'all'
                ? `이번 주(${weekRangeLabel}) 전 인원의 일정이 초기화됩니다.`
                : `이번 주(${weekRangeLabel}) 일정이 초기화됩니다.`
          }
          subMessage={
            resetConfirmState.target === 'seed'
              ? '백업 없이 진행하면 기존 설정이 사라집니다. 정말 초기화할까요?'
              : resetConfirmState.target === 'all'
                ? '관리자 권한으로 이번 주 전체 일정을 원상태로 되돌리시겠습니까?'
                : '이번 주에 반영했던 내 일정을 원상태로 되돌리시겠습니까?'
          }
          confirmLabel="확인"
          cancelLabel="취소"
          variant="danger"
          onConfirm={handleConfirmResetAction}
          onCancel={() => setResetConfirmState({ open: false, target: 'me' })}
        />
      )}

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
