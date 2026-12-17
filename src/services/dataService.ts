import type {
  BoardDatabaseSnapshot,
  GameConfig,
  Member,
  ScheduleLayer,
  ThemeMode,
} from '../types/board';
import { createInitialSeedSnapshot } from './mockSeed';

/**
 * 영구 단일 스토리지 키 (절대 버전을 올려 키 이름을 변경하지 않음)
 * 스키마 확장이 필요할 때는 upgradeSnapshotNonDestructive()에서 누락 필드만 보충하여
 * 사용자가 설정한 색상·카테고리·멤버·일정·종합 데이터가 절대 소실되지 않도록 보장합니다.
 */
export const CANONICAL_DB_STORAGE_KEY = 'compact_workboard_db';
const RECOVERY_BACKUP_KEY = 'compact_workboard_recovery_backup_v1';
const THEME_STORAGE_KEY = 'compact_workboard_theme_v1';

const LEGACY_DB_KEYS = [
  'compact_workboard_snapshot_v6',
  'compact_workboard_snapshot_v5',
  'compact_workboard_snapshot_v4',
  'compact_workboard_snapshot_v3',
  'compact_workboard_snapshot_v2',
  'compact_workboard_snapshot_v1',
] as const;

const STOCK_MEMBER_SIGNATURE =
  'm-1:김민준:owner|m-2:이서연:sub_admin|m-3:박지훈:sub_admin|m-4:최수빈:member|m-5:정도윤:member|m-6:강하은:member|m-7:조현우:member|m-8:윤서아:member';

const STOCK_LAYER_SIGNATURES = new Set<string>([
  // v6 기본 6개 레이어
  'layer-off:휴가:#3f9b6e:1|layer-half:반차:#8aa84e:0|layer-remote:재택:#487aa1:0|layer-out:외근:#cc862c:1|layer-dispatch:파견:#3d8b8a:1|layer-event:중요:#c6554b:0',
  // v4~v5 기본 5개 레이어
  'layer-off:휴가:#3f9b6e:1|layer-half:반차:#8aa84e:0|layer-remote:재택:#487aa1:0|layer-out:외근:#cc862c:1|layer-event:중요:#c6554b:0',
  // v3 초기 기본 5개 레이어
  'layer-off:휴가:#10b981:1|layer-half:반차:#84cc16:0|layer-remote:재택:#3b82f6:0|layer-out:외근:#f59e0b:1|layer-event:중요:#ef4444:0',
]);

const STOCK_SCHEDULE_IDS = new Set<string>([
  'sch-c1',
  'sch-c2',
  'sch-1',
  'sch-2',
  'sch-3',
  'sch-4',
  'sch-5',
  'sch-6',
  'sch-7',
  'sch-8',
  'sch-9',
  'sch-10',
]);

const STOCK_POLL_ID_SIGNATURES = new Set<string>([
  'poll-dutch|poll-summary|poll-vote',
  'poll-attend|poll-collect|poll-dutch|poll-notice',
  'poll-1|poll-2',
]);

export function loadThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', mode);
    }
  } catch {
    // ignore storage errors
  }
}

function isValidSnapshotShape(val: unknown): val is BoardDatabaseSnapshot {
  if (!val || typeof val !== 'object') return false;
  const candidate = val as Partial<BoardDatabaseSnapshot>;
  return Array.isArray(candidate.members) && Array.isArray(candidate.layers);
}

function getLayersSignature(layers: ScheduleLayer[]): string {
  return layers
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(
      (l) =>
        `${l.id}:${l.name}:${(l.colorHex || '').toLowerCase()}:${l.countsAsAbsence ? 1 : 0}`
    )
    .join('|');
}

function getMembersSignature(members: Member[]): string {
  return members
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => `${m.id}:${m.name}:${m.role}${m.isActive ? '' : ':off'}`)
    .join('|');
}

function hasCustomLayers(snap: BoardDatabaseSnapshot): boolean {
  return !STOCK_LAYER_SIGNATURES.has(getLayersSignature(snap.layers));
}

function hasCustomMembers(snap: BoardDatabaseSnapshot): boolean {
  return getMembersSignature(snap.members) !== STOCK_MEMBER_SIGNATURE;
}

function hasCustomSchedules(snap: BoardDatabaseSnapshot): boolean {
  if (!Array.isArray(snap.schedules)) return false;
  if (snap.schedules.length !== STOCK_SCHEDULE_IDS.size) return true;
  return snap.schedules.some((s) => !STOCK_SCHEDULE_IDS.has(s.id));
}

function hasCustomPolls(snap: BoardDatabaseSnapshot): boolean {
  if (!Array.isArray(snap.polls)) return false;
  const sig = snap.polls
    .map((p) => p.id)
    .slice()
    .sort()
    .join('|');
  return !STOCK_POLL_ID_SIGNATURES.has(sig);
}

function hasCustomSettings(snap: BoardDatabaseSnapshot): boolean {
  if (!snap.settings) return false;
  return (
    snap.settings.boardName !== '워크보드' ||
    snap.settings.weekStartsOn !== 1 ||
    snap.settings.showCommonRow !== true ||
    snap.settings.kakaoTargetRoom !== '팀 공지방' ||
    Boolean(snap.settings.naverMapClientId?.trim())
  );
}

function hasCustomPlaces(snap: BoardDatabaseSnapshot): boolean {
  if (!Array.isArray(snap.places) || snap.places.length === 0) return false;
  return snap.places.some((p) => !p.id.startsWith('place-seed-'));
}

/**
 * 스냅샷에 사용자가 변경한 색상·항목·멤버·일정·종합·맛집 설정이 포함되어 있는지 판별합니다.
 * 키 버전이 v5 -> v6로 바뀌면서 v6에 기본 시드만 자동 생성된 경우,
 * 사용자가 실제로 수정해 두었던 v5(또는 이전 버전) 데이터를 자동 복원하기 위해 사용합니다.
 */
function hasAnyUserCustomization(snap: BoardDatabaseSnapshot): boolean {
  return (
    hasCustomLayers(snap) ||
    hasCustomMembers(snap) ||
    hasCustomSchedules(snap) ||
    hasCustomPolls(snap) ||
    hasCustomSettings(snap) ||
    hasCustomPlaces(snap)
  );
}

function normalizeGameConfig(
  rawConfig: Partial<GameConfig> | undefined,
  members: Member[]
): GameConfig {
  const activeIds = members.filter((m) => m.isActive).map((m) => m.id);
  const totalActive = Math.max(2, activeIds.length);

  const rawMax =
    typeof rawConfig?.maxParticipants === 'number' && rawConfig.maxParticipants >= 2
      ? Math.min(Math.max(2, Math.floor(rawConfig.maxParticipants)), totalActive)
      : totalActive;

  const validSavedIds = Array.isArray(rawConfig?.participantIds)
    ? rawConfig.participantIds.filter((id) => activeIds.includes(id))
    : [];

  const baseIds = validSavedIds.length >= 2 ? validSavedIds : activeIds;
  const clampedParticipantIds = baseIds.slice(0, rawMax);

  const rawWinner =
    typeof rawConfig?.winnerCount === 'number' && rawConfig.winnerCount >= 1
      ? Math.floor(rawConfig.winnerCount)
      : 1;

  const rawWeights =
    rawConfig?.weights && typeof rawConfig.weights === 'object'
      ? rawConfig.weights
      : {};
  const mergedWeights: Record<string, number> = {};
  for (const m of members) {
    const val = rawWeights[m.id];
    mergedWeights[m.id] =
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(0, Math.min(100, val))
        : 10;
  }

  return {
    participantIds: clampedParticipantIds,
    maxParticipants: rawMax,
    weights: mergedWeights,
    winnerCount: Math.max(1, Math.min(rawWinner, Math.max(1, clampedParticipantIds.length))),
  };
}

/**
 * 기존 사용자 데이터를 절대 덮어쓰거나 색상을 강제 치환하지 않고,
 * 새로 추가된 상위 스키마 필드가 비어 있을 때만 안전하게 기본값을 채웁니다.
 */
export function upgradeSnapshotNonDestructive(
  parsed: BoardDatabaseSnapshot
): BoardDatabaseSnapshot {
  const fallbackSeed = createInitialSeedSnapshot();

  const members =
    Array.isArray(parsed.members) && parsed.members.length > 0
      ? parsed.members
      : fallbackSeed.members;

  // 사용자가 설정한 색상(colorHex)·이름·순서·삭제 여부를 100% 그대로 보존
  const layers =
    Array.isArray(parsed.layers) && parsed.layers.length > 0
      ? parsed.layers
      : fallbackSeed.layers;

  const templates = (() => {
    if (!Array.isArray(parsed.templates) || parsed.templates.length === 0) {
      return fallbackSeed.templates;
    }
    const tplSig = parsed.templates
      .map((t) => `${t.id}:${t.name}`)
      .join('|');
    // 사용자가 수정하지 않은 구버전 기본 4개 템플릿이면 신규 3개 기본 프리셋(종합/투표/N빵)으로 자동 갱신
    if (tplSig === 'tpl-1:공지 확인|tpl-2:더치페이 정산|tpl-3:참석 조사|tpl-4:수요·신청') {
      return fallbackSeed.templates;
    }
    return parsed.templates;
  })();

  const polls = (() => {
    if (!Array.isArray(parsed.polls)) {
      return fallbackSeed.polls;
    }
    const pollTitleSig = parsed.polls
      .map((p) => `${p.id}:${p.title}`)
      .join('|');
    if (
      pollTitleSig ===
      'poll-notice:이번 주 보안·시설 점검 확인|poll-dutch:금요일 점심 단체주문 정산|poll-attend:월말 팀 저녁 모임 참석 조사|poll-collect:신규 사무용품·비품 수요 신청'
    ) {
      const oldNotice = parsed.polls.find((p) => p.id === 'poll-notice');
      const oldDutch = parsed.polls.find((p) => p.id === 'poll-dutch');
      const oldAttend = parsed.polls.find((p) => p.id === 'poll-attend');
      return fallbackSeed.polls.map((seedPoll) => {
        if (seedPoll.id === 'poll-summary' && oldNotice) {
          return {
            ...seedPoll,
            deadline: oldNotice.deadline,
            responses: oldNotice.responses,
          };
        }
        if (seedPoll.id === 'poll-dutch' && oldDutch) {
          return {
            ...seedPoll,
            deadline: oldDutch.deadline,
            accountInfo: oldDutch.accountInfo || seedPoll.accountInfo,
            responses: oldDutch.responses,
          };
        }
        if (seedPoll.id === 'poll-vote' && oldAttend) {
          return {
            ...seedPoll,
            deadline: oldAttend.deadline,
            responses: Object.fromEntries(
              Object.entries(oldAttend.responses).map(([mId, resp]) => [
                mId,
                {
                  ...resp,
                  textValue:
                    resp.textValue ??
                    (resp.status === 'done' ? '참석 (고기·회식)' : undefined),
                },
              ])
            ),
          };
        }
        return seedPoll;
      });
    }
    return parsed.polls;
  })();

  return {
    version: 9,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    settings: {
      ...fallbackSeed.settings,
      ...(parsed.settings ?? {}),
    },
    members,
    layers,
    schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
    polls,
    templates,
    reminderQueue: Array.isArray(parsed.reminderQueue) ? parsed.reminderQueue : [],
    botHeartbeat: parsed.botHeartbeat
      ? { ...fallbackSeed.botHeartbeat, ...parsed.botHeartbeat }
      : fallbackSeed.botHeartbeat,
    gameConfig: normalizeGameConfig(parsed.gameConfig, members),
    // 기존 사용 중인 실서버 보드에 가짜 샘플 맛집이 끼어들지 않도록 기존 보드는 빈 배열([])로 비파괴 확장
    places: Array.isArray(parsed.places) ? parsed.places : [],
  };
}

/**
 * 이전 버전 키들(v6..v1)을 전수 검사하여 사용자의 커스텀 설정이 담긴 스냅샷을 복구합니다.
 * 예: v6에 기본 시드가 덮어써졌더라도 v5에 사용자가 설정한 색상/멤버/항목이 남아 있으면
 * 이를 자동으로 복원·병합하여 영구 단일 키(CANONICAL_DB_STORAGE_KEY)로 승격합니다.
 */
function recoverFromLegacyStorageKeys(): BoardDatabaseSnapshot | null {
  const foundSnapshots: Array<{ key: string; snap: BoardDatabaseSnapshot }> = [];

  for (const key of LEGACY_DB_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (isValidSnapshotShape(parsed)) {
        foundSnapshots.push({ key, snap: parsed });
      }
    } catch {
      // 손상된 레거시 슬롯은 건너뛰고 다음 버전 키 탐색
    }
  }

  if (foundSnapshots.length === 0) return null;

  // 1순위: 사용자가 실제로 커스터마이징한 가장 최신 스냅샷 선택
  const primaryEntry =
    foundSnapshots.find(({ snap }) => hasAnyUserCustomization(snap)) ??
    foundSnapshots[0];

  let merged: BoardDatabaseSnapshot = { ...primaryEntry.snap };

  // 만약 최신 스냅샷(예: v6)에서 일정만 살짝 건드렸고, 직전 스냅샷(예: v5)에 커스텀 색상/멤버가 남아 있다면 보존 복구
  if (!hasCustomLayers(merged)) {
    const legacyWithCustomLayers = foundSnapshots.find(({ snap }) =>
      hasCustomLayers(snap)
    );
    if (legacyWithCustomLayers) {
      merged = { ...merged, layers: legacyWithCustomLayers.snap.layers };
    }
  }

  if (!hasCustomMembers(merged)) {
    const legacyWithCustomMembers = foundSnapshots.find(({ snap }) =>
      hasCustomMembers(snap)
    );
    if (legacyWithCustomMembers) {
      merged = { ...merged, members: legacyWithCustomMembers.snap.members };
    }
  }

  if (!hasCustomSettings(merged)) {
    const legacyWithCustomSettings = foundSnapshots.find(({ snap }) =>
      hasCustomSettings(snap)
    );
    if (legacyWithCustomSettings) {
      merged = { ...merged, settings: legacyWithCustomSettings.snap.settings };
    }
  }

  try {
    localStorage.setItem(
      RECOVERY_BACKUP_KEY,
      JSON.stringify({
        recoveredFrom: primaryEntry.key,
        recoveredAt: new Date().toISOString(),
        snapshot: merged,
      })
    );
  } catch {
    // ignore backup quota error
  }

  return upgradeSnapshotNonDestructive(merged);
}

export function loadBoardDatabase(): BoardDatabaseSnapshot {
  try {
    // 1. 영구 단일 키 우선 로드
    const canonicalRaw = localStorage.getItem(CANONICAL_DB_STORAGE_KEY);
    if (canonicalRaw) {
      const parsed = JSON.parse(canonicalRaw) as unknown;
      if (isValidSnapshotShape(parsed)) {
        return upgradeSnapshotNonDestructive(parsed);
      }
    }

    // 2. 레거시 버전 키(v6 ~ v1)에서 사용자 커스텀 데이터 자동 복구
    const recovered = recoverFromLegacyStorageKeys();
    if (recovered) {
      saveBoardDatabase(recovered);
      return recovered;
    }

    // 3. 완전히 처음 접속한 신규 브라우저일 때만 초기 시드 생성
    const seed = createInitialSeedSnapshot();
    saveBoardDatabase(seed);
    return seed;
  } catch {
    return createInitialSeedSnapshot();
  }
}

export function saveBoardDatabase(snapshot: BoardDatabaseSnapshot): void {
  try {
    const payload: BoardDatabaseSnapshot = {
      ...snapshot,
      exportedAt: new Date().toISOString(),
    };
    localStorage.setItem(CANONICAL_DB_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function resetBoardDatabaseToSeed(): BoardDatabaseSnapshot {
  const seed = createInitialSeedSnapshot();
  saveBoardDatabase(seed);
  return seed;
}

export function downloadSnapshotAsJson(snapshot: BoardDatabaseSnapshot): void {
  const payload: BoardDatabaseSnapshot = {
    ...snapshot,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `workboard_backup_${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedSnapshotJson(jsonText: string): BoardDatabaseSnapshot {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!isValidSnapshotShape(parsed)) {
    throw new Error('유효하지 않은 백업 JSON 파일입니다.');
  }
  return upgradeSnapshotNonDestructive(parsed);
}
