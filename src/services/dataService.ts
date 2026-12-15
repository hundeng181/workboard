import type { BoardDatabaseSnapshot, ThemeMode } from '../types/board';
import { createInitialSeedSnapshot } from './mockSeed';

const DB_STORAGE_KEY = 'compact_workboard_snapshot_v6';
const THEME_STORAGE_KEY = 'compact_workboard_theme_v1';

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

const LEGACY_COLOR_MAP: Record<string, string> = {
  '#10b981': '#3f9b6e',
  '#3b82f6': '#487aa1',
  '#f59e0b': '#cc862c',
  '#ef4444': '#c6554b',
};

export function loadBoardDatabase(): BoardDatabaseSnapshot {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialSeedSnapshot();
      saveBoardDatabase(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as BoardDatabaseSnapshot;
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.layers)) {
      const seed = createInitialSeedSnapshot();
      saveBoardDatabase(seed);
      return seed;
    }
    const migrated: BoardDatabaseSnapshot = {
      ...parsed,
      layers: parsed.layers.map((l) => ({
        ...l,
        colorHex: LEGACY_COLOR_MAP[l.colorHex.toLowerCase()] ?? l.colorHex,
      })),
    };
    return migrated;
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
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(payload));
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
  const parsed = JSON.parse(jsonText) as BoardDatabaseSnapshot;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.members) ||
    !Array.isArray(parsed.layers) ||
    !Array.isArray(parsed.schedules) ||
    !Array.isArray(parsed.polls)
  ) {
    throw new Error('유효하지 않은 백업 JSON 파일입니다.');
  }
  return parsed;
}
