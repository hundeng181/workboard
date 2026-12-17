import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type AppTab,
  type BoardDatabaseSnapshot,
  type BoardSettings,
  type GameConfig,
  type Member,
  type PlaceItem,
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
  isPlaceholderEmail,
  loadRootAuthenticatedId,
  loadSavedMemberId,
  saveAuthMemberId,
  saveRootAuthenticatedId,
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
  fetchOrInitializeCloudBoard,
  isFirebaseCloudConfigured,
  pushCloudBoardSnapshot,
  signInWithGoogleAccount,
  signOutGoogleAccount,
  subscribeCloudBoardSnapshot,
  subscribeFirebaseAuth,
  type CloudGoogleUser,
} from './services/firebaseCloud';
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
import { PlacesTabView } from './components/places/PlacesTabView';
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

function snapshotContentKey(snap: BoardDatabaseSnapshot): string {
  return JSON.stringify({ ...snap, exportedAt: '' });
}

export function App() {
  const isCloudConfigured = useMemo(() => isFirebaseCloudConfigured(), []);

  const [db, setDb] = useState<BoardDatabaseSnapshot>(() => loadBoardDatabase());
  const dbRef = useRef<BoardDatabaseSnapshot>(db);
  dbRef.current = db;

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [activeTab, setActiveTab] = useState<AppTab>('schedule');

  // 새 기기 접속 시 절대 관리자(m-1)로 자동 로그인하지 않고 null(LoginGate 진입)로 시작
  const [authMemberId, setAuthMemberId] = useState<string | null>(() =>
    loadSavedMemberId()
  );
  const [rootAuthMemberId, setRootAuthMemberId] = useState<string | null>(() =>
    loadRootAuthenticatedId()
  );

  // Firebase Google Auth & Cloud Firestore 실시간 동기화 상태
  const [cloudUser, setCloudUser] = useState<CloudGoogleUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => isCloudConfigured);
  const [isCloudHydrated, setIsCloudHydrated] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const lastCloudContentKeyRef = useRef<string>('');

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

  // 1) Firebase Google Auth 세션 구독
  useEffect(() => {
    if (!isCloudConfigured) {
      setIsAuthLoading(false);
      return;
    }
    const unsub = subscribeFirebaseAuth((user) => {
      setCloudUser(user);
      setIsAuthLoading(false);
      if (!user) {
        setIsCloudHydrated(false);
        setAuthMemberId(null);
        setRootAuthMemberId(null);
        saveAuthMemberId(null);
        saveRootAuthenticatedId(null);
      }
    });
    return () => unsub();
  }, [isCloudConfigured]);

  // 2) Google 로그인 완료 시 Firestore 클라우드 보드 로드 및 실시간 양방향 구독
  const [cloudRetryNonce, setCloudRetryNonce] = useState<number>(0);

  useEffect(() => {
    if (!isCloudConfigured || !cloudUser) return;

    let cancelled = false;
    let unsubSnapshot: (() => void) | null = null;
    setAuthError(null);

    (async () => {
      try {
        const { snapshot, initializedNow } = await fetchOrInitializeCloudBoard({
          localSnapshot: dbRef.current,
          googleUser: cloudUser,
        });
        if (cancelled) return;

        lastCloudContentKeyRef.current = snapshotContentKey(snapshot);
        setDb(snapshot);
        saveBoardDatabase(snapshot);
        setIsCloudHydrated(true);

        if (initializedNow) {
          pushToast('클라우드 실시간 보드가 초기화되었습니다.');
        }

        unsubSnapshot = subscribeCloudBoardSnapshot({
          onRemoteSnapshot: (remoteSnap) => {
            if (cancelled) return;
            const incomingKey = snapshotContentKey(remoteSnap);
            if (incomingKey !== lastCloudContentKeyRef.current) {
              lastCloudContentKeyRef.current = incomingKey;
              setDb(remoteSnap);
              saveBoardDatabase(remoteSnap);
            }
          },
          onError: (msg) => {
            if (!cancelled) setAuthError(`클라우드 동기화 오류: ${msg}`);
          },
        });
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error
              ? err.message
              : '클라우드 데이터베이스 연결 중 오류가 발생했습니다.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsubSnapshot) unsubSnapshot();
    };
  }, [isCloudConfigured, cloudUser, cloudRetryNonce, pushToast]);

  // 3) 로컬 저장 및 클라우드 실시간 푸시 (원격 하이드레이션 완료 후 실제 변경분만 전송)
  useEffect(() => {
    saveBoardDatabase(db);

    if (!isCloudConfigured || !isCloudHydrated || !cloudUser) return;
    const currentKey = snapshotContentKey(db);
    if (currentKey === lastCloudContentKeyRef.current) return;

    lastCloudContentKeyRef.current = currentKey;
    pushCloudBoardSnapshot({
      snapshot: db,
      actorEmail: cloudUser.email,
      actorUid: cloudUser.uid,
    }).catch(() => {
      pushToast('클라우드 저장에 실패했습니다. 네트워크를 확인해 주세요.');
    });
  }, [db, isCloudConfigured, isCloudHydrated, cloudUser, pushToast]);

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

  // 4) 클라우드 모드에서 Google 인증 계정(UID / 이메일)과 보드 멤버 자동 매칭
  useEffect(() => {
    if (!isCloudConfigured || !isCloudHydrated || !cloudUser) return;

    const matched = activeMembers.find(
      (m) =>
        m.googleUid === cloudUser.uid ||
        (!isPlaceholderEmail(m.email) &&
          m.email.toLowerCase() === cloudUser.email.toLowerCase())
    );

    if (!matched) {
      // 아직 매칭된 멤버가 없으면 LoginGate의 최초 1회 본인 이름 연결 화면 노출
      setRootAuthMemberId(null);
      setAuthMemberId(null);
      saveRootAuthenticatedId(null);
      saveAuthMemberId(null);
      return;
    }

    if (matched.googleUid !== cloudUser.uid) {
      setDb((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === matched.id
            ? { ...m, googleUid: cloudUser.uid, email: cloudUser.email }
            : m
        ),
      }));
    }

    if (rootAuthMemberId !== matched.id) {
      setRootAuthMemberId(matched.id);
      saveRootAuthenticatedId(matched.id);
    }

    // 관리자가 아닌 일반 멤버/매니저는 항상 본인 계정으로만 고정 (타인 전환 불가)
    if (
      matched.role !== 'owner' ||
      !authMemberId ||
      !activeMembers.some((m) => m.id === authMemberId)
    ) {
      if (authMemberId !== matched.id) {
        setAuthMemberId(matched.id);
        saveAuthMemberId(matched.id);
      }
    }
  }, [
    isCloudConfigured,
    isCloudHydrated,
    cloudUser,
    activeMembers,
    rootAuthMemberId,
    authMemberId,
  ]);

  const currentUser: Member | null = useMemo(() => {
    if (isCloudConfigured && (!cloudUser || !isCloudHydrated)) return null;
    if (!authMemberId) return null;
    return activeMembers.find((m) => m.id === authMemberId) ?? null;
  }, [isCloudConfigured, cloudUser, isCloudHydrated, authMemberId, activeMembers]);

  const rootAuthMember: Member | null = useMemo(() => {
    if (!rootAuthMemberId) return null;
    return activeMembers.find((m) => m.id === rootAuthMemberId) ?? null;
  }, [rootAuthMemberId, activeMembers]);

  // 오직 실제 로그인한 루트 계정이 관리자(owner)일 때만 권한 테스트용 사용자 전환 허용
  const canSwitchTestUser = Boolean(rootAuthMember && rootAuthMember.role === 'owner');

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

  // 로컬 모드 본인 로그인 (루트 세션 + 현재 세션 동시 설정)
  const handleLocalSelectLogin = (memberId: string) => {
    setRootAuthMemberId(memberId);
    setAuthMemberId(memberId);
    saveRootAuthenticatedId(memberId);
    saveAuthMemberId(memberId);
    setDraftStatusMap({});
    setResetConfirmState({ open: false, target: 'me' });
    const found = db.members.find((m) => m.id === memberId);
    if (found) {
      pushToast(`${found.name} (${getRoleDisplayName(found.role)}) 로그인됨`);
    }
  };

  // 관리자 전용 권한 테스트용 화면 전환 (루트 관리자 세션은 그대로 유지)
  const handleAdminSwitchTestUser = (memberId: string) => {
    if (!canSwitchTestUser) return;
    setAuthMemberId(memberId);
    saveAuthMemberId(memberId);
    setDraftStatusMap({});
    setResetConfirmState({ open: false, target: 'me' });
    const found = db.members.find((m) => m.id === memberId);
    if (found) {
      pushToast(`${found.name} (${getRoleDisplayName(found.role)}) 화면으로 전환됨`);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsAuthLoading(true);
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google 로그인에 실패했습니다.'
      );
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleClaimExistingMember = (targetMemberId: string) => {
    if (!cloudUser) return;
    const hasBoundOwner = activeMembers.some(
      (m) =>
        m.role === 'owner' &&
        (Boolean(m.googleUid) || !isPlaceholderEmail(m.email))
    );
    const target = activeMembers.find((m) => m.id === targetMemberId);
    if (!target) return;
    if (target.role === 'owner' && hasBoundOwner) {
      setAuthError('관리자 계정은 이미 연결되어 있어 선택할 수 없습니다.');
      return;
    }

    setDb((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === targetMemberId
          ? { ...m, email: cloudUser.email, googleUid: cloudUser.uid }
          : m
      ),
    }));
    setRootAuthMemberId(targetMemberId);
    setAuthMemberId(targetMemberId);
    saveRootAuthenticatedId(targetMemberId);
    saveAuthMemberId(targetMemberId);
    pushToast(`${target.name} 프로필이 Google 계정과 연결되었습니다.`);
  };

  const handleRegisterNewGoogleMember = (name: string) => {
    if (!cloudUser || !name.trim()) return;
    const nextOrder =
      db.members.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;
    const newId = `m-${Date.now()}`;
    const newMember: Member = {
      id: newId,
      name: name.trim(),
      email: cloudUser.email,
      googleUid: cloudUser.uid,
      role: 'member',
      sortOrder: nextOrder,
      isActive: true,
    };

    setDb((prev) => {
      const nextMembers = [...prev.members, newMember];
      const nextActiveCount = nextMembers.filter((m) => m.isActive).length;
      const prevGame = prev.gameConfig;
      const nextGame: GameConfig | undefined = prevGame
        ? {
            ...prevGame,
            maxParticipants: Math.max(prevGame.maxParticipants, nextActiveCount),
            participantIds: [...prevGame.participantIds, newId],
            weights: { ...(prevGame.weights ?? {}), [newId]: 10 },
          }
        : undefined;

      return {
        ...prev,
        members: nextMembers,
        gameConfig: nextGame,
      };
    });

    setRootAuthMemberId(newId);
    setAuthMemberId(newId);
    saveRootAuthenticatedId(newId);
    saveAuthMemberId(newId);
    pushToast(`${newMember.name} 멤버로 등록 및 로그인되었습니다.`);
  };

  const handleLogout = async () => {
    setDraftStatusMap({});
    setResetConfirmState({ open: false, target: 'me' });
    setAuthMemberId(null);
    setRootAuthMemberId(null);
    saveAuthMemberId(null);
    saveRootAuthenticatedId(null);
    if (isCloudConfigured) {
      await signOutGoogleAccount().catch(() => {});
    }
  };

  if (!currentUser) {
    return (
      <LoginGate
        boardName={db.settings.boardName}
        members={db.members}
        isCloudConfigured={isCloudConfigured}
        isCloudHydrated={isCloudHydrated}
        isAuthLoading={isAuthLoading}
        cloudUser={cloudUser}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleLogout}
        onRetryCloudSync={() => {
          setAuthError(null);
          setCloudRetryNonce((n) => n + 1);
        }}
        onClaimExistingMember={handleClaimExistingMember}
        onRegisterNewGoogleMember={handleRegisterNewGoogleMember}
        onLocalSelectLogin={handleLocalSelectLogin}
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
          rootAdminMember={rootAuthMember}
          canSwitchTestUser={canSwitchTestUser}
          isCloudSynced={isCloudConfigured && isCloudHydrated}
          verifiedGoogleEmail={cloudUser?.email ?? null}
          allActiveMembers={activeMembers}
          activePollCount={activePollCount}
          onSwitchUser={handleAdminSwitchTestUser}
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

        {/* 탭 3: 맛집 (네이버 지도 연동 + 팀원별 마커 표시 및 간단한 특징 공유) */}
        {activeTab === 'places' && (
          <PlacesTabView
            places={db.places ?? []}
            members={db.members}
            currentUser={currentUser}
            settings={db.settings}
            isOwnerAdmin={isOwnerAdmin}
            canManagePlaces={
              currentUser.role === 'owner' || currentUser.role === 'sub_admin'
            }
            onSavePlace={(savedPlace: PlaceItem) => {
              setDb((prev) => {
                const list = prev.places ?? [];
                const exists = list.some((p) => p.id === savedPlace.id);
                const nextPlaces = exists
                  ? list.map((p) => (p.id === savedPlace.id ? savedPlace : p))
                  : [savedPlace, ...list];
                return { ...prev, places: nextPlaces };
              });
            }}
            onDeletePlace={(placeId: string) => {
              setDb((prev) => ({
                ...prev,
                places: (prev.places ?? []).filter((p) => p.id !== placeId),
              }));
              pushToast('맛집 마커가 삭제되었습니다.');
            }}
            onToggleLikePlace={(placeId: string, memberId: string) => {
              setDb((prev) => ({
                ...prev,
                places: (prev.places ?? []).map((p) => {
                  if (p.id !== placeId) return p;
                  const curLikes = p.likes ?? [];
                  const has = curLikes.includes(memberId);
                  return {
                    ...p,
                    likes: has
                      ? curLikes.filter((id) => id !== memberId)
                      : [...curLikes, memberId],
                  };
                }),
              }));
            }}
            onUpdateSettings={(nextSettings: BoardSettings) =>
              setDb((prev) => ({ ...prev, settings: nextSettings }))
            }
            onNotify={pushToast}
          />
        )}

        {/* 탭 4: 게임 (누구나 참석자 체크 + 관리자 최대 참석자 지정 + 카톡 공유) */}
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

        {/* 탭 5: 계산기 (자동계산기 미구현 탭) */}
        {activeTab === 'calculator' && <CalculatorPlaceholderView />}

        {/* 탭 6: 설정 */}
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

                const nameMap = new Map(nextMembers.map((m) => [m.id, m.name]));
                const nextPlaces = Array.isArray(prev.places)
                  ? prev.places.map((p) => {
                      const updatedName = nameMap.get(p.createdBy);
                      return updatedName && updatedName !== p.createdByName
                        ? { ...p, createdByName: updatedName }
                        : p;
                    })
                  : prev.places;

                return {
                  ...prev,
                  members: nextMembers,
                  gameConfig: nextGameConfig,
                  places: nextPlaces,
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
