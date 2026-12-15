import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Minus,
  Play,
  Plus,
  Share2,
  Sliders,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import type { GameConfig, Member } from '../../types/board';

interface GamesTabViewProps {
  boardName: string;
  members: Member[];
  availableTodayMemberIds: string[];
  gameConfig: GameConfig;
  isOwnerAdmin: boolean; // 관리자 여부 — 최대 참석자 수 지정 전용
  onUpdateGameConfig: (next: GameConfig) => void;
  onNotify: (msg: string) => void;
}

type GameSubMode = 'ladder' | 'roulette';

const SLICE_PALETTE = [
  '#5b7047',
  '#3f8f65',
  '#487aa1',
  '#c8842c',
  '#3d8b8a',
  '#8aa84e',
  '#b95248',
  '#6d7b63',
];

const PATH_COLORS = [
  '#c2453c',
  '#2563eb',
  '#2f855a',
  '#b76e18',
  '#0d9488',
  '#7c5832',
  '#3b7a9e',
  '#a85d34',
];

/**
 * 완전 균등 확률(1/N) 비복원 추첨 (Fisher-Yates 셔플)
 */
function pickUniformWinners(participants: Member[], k: number): Member[] {
  const pool = [...participants];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Math.max(1, Math.min(k, pool.length));
  return pool.slice(0, count);
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface LadderBoardData {
  levels: number;
  rungs: boolean[][];
  destOfTop: number[];
  isBottomWin: boolean[];
  winnerTopIndices: Set<number>;
  polylines: string[];
}

function buildValidLadder(
  colCount: number,
  winnerTopIndices: Set<number>
): LadderBoardData {
  const levels = 8;
  const rungs: boolean[][] = Array.from({ length: levels }, () =>
    Array.from({ length: Math.max(0, colCount - 1) }, () => false)
  );

  if (colCount >= 2) {
    for (let lv = 0; lv < levels; lv++) {
      let col = 0;
      while (col < colCount - 1) {
        if (Math.random() < 0.48) {
          rungs[lv][col] = true;
          col += 2;
        } else {
          col += 1;
        }
      }
    }
    for (let c = 0; c < colCount - 1; c++) {
      const hasBridge = rungs.some((row) => row[c]);
      if (!hasBridge) {
        const targetLv = (c * 3 + 1) % levels;
        const leftBlocked = c > 0 && rungs[targetLv][c - 1];
        const rightBlocked = c + 1 < colCount - 1 && rungs[targetLv][c + 1];
        if (!leftBlocked && !rightBlocked) {
          rungs[targetLv][c] = true;
        }
      }
    }
  }

  const svgW = 340;
  const topY = 12;
  const botY = 178;
  const xOfCol = (c: number) =>
    colCount <= 1 ? svgW / 2 : 22 + (c * (svgW - 44)) / (colCount - 1);
  const yOfLevel = (lv: number) =>
    topY + 18 + (lv * (botY - topY - 36)) / Math.max(1, levels - 1);

  const destOfTop: number[] = [];
  const polylines: string[] = [];

  for (let startCol = 0; startCol < colCount; startCol++) {
    let curCol = startCol;
    const pts: Array<[number, number]> = [[xOfCol(curCol), topY]];

    for (let lv = 0; lv < levels; lv++) {
      const ly = yOfLevel(lv);
      if (curCol < colCount - 1 && rungs[lv][curCol]) {
        pts.push([xOfCol(curCol), ly]);
        curCol += 1;
        pts.push([xOfCol(curCol), ly]);
      } else if (curCol > 0 && rungs[lv][curCol - 1]) {
        pts.push([xOfCol(curCol), ly]);
        curCol -= 1;
        pts.push([xOfCol(curCol), ly]);
      }
    }

    pts.push([xOfCol(curCol), botY]);
    destOfTop.push(curCol);
    polylines.push(pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
  }

  const isBottomWin = Array.from({ length: colCount }, () => false);
  for (let topIdx = 0; topIdx < colCount; topIdx++) {
    if (winnerTopIndices.has(topIdx)) {
      isBottomWin[destOfTop[topIdx]] = true;
    }
  }

  return {
    levels,
    rungs,
    destOfTop,
    isBottomWin,
    winnerTopIndices,
    polylines,
  };
}

export const GamesTabView: React.FC<GamesTabViewProps> = ({
  boardName,
  members,
  availableTodayMemberIds,
  gameConfig,
  isOwnerAdmin,
  onUpdateGameConfig,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<GameSubMode>('ladder');
  const [isAdminBarOpen, setIsAdminBarOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOwnerAdmin) {
      setIsAdminBarOpen(false);
    }
  }, [isOwnerAdmin]);

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [members]
  );

  const totalActiveCount = Math.max(2, activeMembers.length);
  const effectiveMaxParticipants = Math.max(
    2,
    Math.min(gameConfig.maxParticipants || totalActiveCount, totalActiveCount)
  );

  // 현재 체크된 참석자 목록 (최소 2명, 최대 effectiveMaxParticipants명 보장)
  const participants = useMemo(() => {
    const idSet = new Set(gameConfig.participantIds);
    const checked = activeMembers.filter((m) => idSet.has(m.id));
    if (checked.length >= 2) {
      return checked.slice(0, effectiveMaxParticipants);
    }
    return activeMembers.slice(0, effectiveMaxParticipants);
  }, [activeMembers, gameConfig.participantIds, effectiveMaxParticipants]);

  const maxWinners = Math.max(1, participants.length);
  const winnerCount = Math.max(1, Math.min(gameConfig.winnerCount || 1, maxWinners));

  // =========================================================================
  // 1) 사다리게임 (복불복) 상태
  // =========================================================================
  const [ladderPhase, setLadderPhase] = useState<'ready' | 'running' | 'done'>('ready');
  const [ladderData, setLadderData] = useState<LadderBoardData | null>(null);
  const [ladderFocusIdx, setLadderFocusIdx] = useState<number | null>(null);
  const ladderTimerRef = useRef<number | null>(null);

  // =========================================================================
  // 2) 돌림판 상태
  // =========================================================================
  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [rouletteWinners, setRouletteWinners] = useState<Member[]>([]);
  const [spinRoundText, setSpinRoundText] = useState<string | null>(null);
  const spinTimersRef = useRef<number[]>([]);

  const isGameBusy = ladderPhase === 'running' || isSpinning;

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) window.clearTimeout(t);
    spinTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (ladderTimerRef.current) window.clearTimeout(ladderTimerRef.current);
      clearSpinTimers();
    };
  }, []);

  const participantKeySignature = participants.map((p) => p.id).join(',');

  useEffect(() => {
    setLadderPhase('ready');
    setLadderData(null);
    setLadderFocusIdx(null);
    if (!isSpinning) {
      setRouletteWinners([]);
      setSpinRoundText(null);
    }
  }, [participantKeySignature, winnerCount]);

  // 누구나 참석자를 체크/해제 가능 (관리자가 지정한 최대 참석자 수 이내)
  const handleToggleAttendee = (memberId: string) => {
    if (isGameBusy) return;
    const currentSet = new Set(participants.map((m) => m.id));

    if (currentSet.has(memberId)) {
      if (currentSet.size <= 2) {
        onNotify('최소 2명 이상의 참석자를 선택해야 합니다.');
        return;
      }
      currentSet.delete(memberId);
    } else {
      if (currentSet.size >= effectiveMaxParticipants) {
        onNotify(
          `관리자가 지정한 최대 참석자(${effectiveMaxParticipants}명)까지만 선택할 수 있습니다.`
        );
        return;
      }
      currentSet.add(memberId);
    }

    const nextIds = activeMembers
      .filter((m) => currentSet.has(m.id))
      .map((m) => m.id);

    onUpdateGameConfig({
      ...gameConfig,
      participantIds: nextIds,
      winnerCount: Math.min(winnerCount, nextIds.length),
    });
  };

  const handleSelectMaxAllowedAttendees = () => {
    if (isGameBusy) return;
    const nextIds = activeMembers
      .slice(0, effectiveMaxParticipants)
      .map((m) => m.id);
    onUpdateGameConfig({
      ...gameConfig,
      participantIds: nextIds,
      winnerCount: Math.min(winnerCount, nextIds.length),
    });
  };

  const handleSelectTodayAvailableAttendees = () => {
    if (isGameBusy) return;
    const availSet = new Set(availableTodayMemberIds);
    const availMembers = activeMembers.filter((m) => availSet.has(m.id));
    if (availMembers.length < 2) {
      onNotify('오늘 가용 인원이 2명 미만입니다.');
      return;
    }
    const nextIds = availMembers
      .slice(0, effectiveMaxParticipants)
      .map((m) => m.id);
    onUpdateGameConfig({
      ...gameConfig,
      participantIds: nextIds,
      winnerCount: Math.min(winnerCount, nextIds.length),
    });
    onNotify(`오늘 가용 참석자 ${nextIds.length}명이 선택되었습니다.`);
  };

  const setWinnerCount = (nextCount: number) => {
    if (isGameBusy) return;
    const clamped = Math.max(1, Math.min(nextCount, maxWinners));
    onUpdateGameConfig({ ...gameConfig, winnerCount: clamped });
  };

  // 관리자 전용: 최대 참석자 수만 지정
  const handleChangeMaxParticipants = (nextMax: number) => {
    if (!isOwnerAdmin) return;
    const clampedMax = Math.max(2, Math.min(nextMax, totalActiveCount));
    const trimmedParticipants = participants
      .slice(0, clampedMax)
      .map((m) => m.id);

    onUpdateGameConfig({
      ...gameConfig,
      maxParticipants: clampedMax,
      participantIds: trimmedParticipants,
      winnerCount: Math.min(winnerCount, trimmedParticipants.length),
    });
  };

  const handleStartLadder = () => {
    if (participants.length < 2) {
      onNotify('최소 2명 이상의 참석자를 체크해 주세요.');
      return;
    }
    if (ladderTimerRef.current) window.clearTimeout(ladderTimerRef.current);

    const chosenWinners = pickUniformWinners(participants, winnerCount);
    const winIdSet = new Set(chosenWinners.map((m) => m.id));
    const winIndices = new Set<number>();
    participants.forEach((m, idx) => {
      if (winIdSet.has(m.id)) winIndices.add(idx);
    });

    const built = buildValidLadder(participants.length, winIndices);
    setLadderData(built);
    setLadderFocusIdx(null);
    setLadderPhase('running');

    ladderTimerRef.current = window.setTimeout(() => {
      setLadderPhase('done');
    }, 900);
  };

  const handleSpinRoulette = () => {
    if (isSpinning || participants.length < 2) return;
    clearSpinTimers();

    const chosenList = pickUniformWinners(participants, winnerCount);
    setIsSpinning(true);
    setRouletteWinners([]);

    const n = participants.length;
    const sliceDeg = 360 / n;
    let currentAngle = wheelAngle;

    chosenList.forEach((winner, roundIdx) => {
      const startDelay = roundIdx * 2300;

      const tStart = window.setTimeout(() => {
        setSpinRoundText(
          chosenList.length > 1
            ? `${roundIdx + 1} / ${chosenList.length}번째 추첨 중...`
            : '돌림판 회전 중...'
        );

        const winIdx = participants.findIndex((p) => p.id === winner.id);
        const sliceCenter = winIdx * sliceDeg + sliceDeg / 2;
        const jitter = (Math.random() - 0.5) * (sliceDeg * 0.55);
        const desiredMod = (360 - ((sliceCenter + jitter) % 360) + 360) % 360;
        const currentMod = ((currentAngle % 360) + 360) % 360;
        const deltaMod = (desiredMod - currentMod + 360) % 360;
        const extraSpins = 360 * 5;
        currentAngle = currentAngle + extraSpins + deltaMod;
        setWheelAngle(currentAngle);
      }, startDelay);

      const tLand = window.setTimeout(() => {
        setRouletteWinners((prev) => [...prev, winner]);
        if (roundIdx === chosenList.length - 1) {
          setIsSpinning(false);
          setSpinRoundText(null);
        }
      }, startDelay + 2000);

      spinTimersRef.current.push(tStart, tLand);
    });
  };

  const ladderWinners = useMemo(() => {
    if (!ladderData) return [];
    return participants.filter((_, idx) => ladderData.winnerTopIndices.has(idx));
  }, [ladderData, participants]);

  // 카카오톡 등 메신저 공유용 결과 텍스트 생성
  const buildResultShareMessage = (mode: 'ladder' | 'roulette'): string => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mi = String(now.getMinutes()).padStart(2, '0');

    const gameName = mode === 'ladder' ? '사다리(복불복)' : '돌림판';
    const winners = mode === 'ladder' ? ladderWinners : rouletteWinners;
    const attendeeNames = participants.map((p) => p.name).join(', ');
    const winnerNames = winners.map((w) => w.name).join(', ');

    const lines = [
      `[${boardName} ${gameName} 결과] (${mm}.${dd} ${hh}:${mi})`,
      `· 참석(${participants.length}명): ${attendeeNames}`,
      `· 당첨(${winners.length}명): ${winnerNames}`,
    ];

    if (mode === 'ladder' && ladderData) {
      const detailPairs = participants.map((p, idx) =>
        ladderData.winnerTopIndices.has(idx) ? `${p.name}(당첨)` : `${p.name}(통과)`
      );
      lines.push(`· 결과: ${detailPairs.join(', ')}`);
    }

    return lines.join('\n');
  };

  const handleCopyResultText = async (mode: 'ladder' | 'roulette') => {
    const text = buildResultShareMessage(mode);
    const copied = await copyTextWithFallback(text);
    onNotify(
      copied
        ? '카카오톡 공유용 결과가 복사되었습니다.'
        : '클립보드 복사에 실패했습니다.'
    );
  };

  const handleNativeOrKakaoShare = async (mode: 'ladder' | 'roulette') => {
    const text = buildResultShareMessage(mode);
    const title = `[${boardName}] ${
      mode === 'ladder' ? '사다리(복불복)' : '돌림판'
    } 결과`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    const copied = await copyTextWithFallback(text);
    onNotify(
      copied
        ? '결과 텍스트가 복사되었습니다. 카카오톡에 붙여넣기 해주세요!'
        : '공유 기능을 실행할 수 없습니다.'
    );
  };

  // SVG 사다리 좌표 계산 헬퍼
  const svgW = 340;
  const topY = 12;
  const botY = 178;
  const nCols = participants.length;
  const xOfCol = (c: number) =>
    nCols <= 1 ? svgW / 2 : 22 + (c * (svgW - 44)) / (nCols - 1);
  const yOfLevel = (lv: number, totalLv: number) =>
    topY + 18 + (lv * (botY - topY - 36)) / Math.max(1, totalLv - 1);

  // SVG 돌림판 웨지 경로 생성 헬퍼
  const wheelR = 104;
  const wheelCx = 112;
  const wheelCy = 112;
  const polarToXY = (degFromTop: number, radius: number) => {
    const rad = ((degFromTop - 90) * Math.PI) / 180;
    return {
      x: wheelCx + radius * Math.cos(rad),
      y: wheelCy + radius * Math.sin(rad),
    };
  };

  return (
    <section className="tab-scroll-pane" aria-label="복불복 사다리 및 돌림판 게임">
      {/* 상단 게임 모드 전환 바 + (관리자 전용) 최대 참석자 설정 토글 */}
      <div className="games-top-bar">
        <div className="segmented-bar" style={{ flex: 1 }}>
          <button
            id="btn-game-ladder"
            type="button"
            className={`segmented-btn ${subMode === 'ladder' ? 'segmented-btn--active' : ''}`}
            onClick={() => setSubMode('ladder')}
          >
            사다리 (복불복)
          </button>
          <button
            id="btn-game-roulette"
            type="button"
            className={`segmented-btn ${
              subMode === 'roulette' ? 'segmented-btn--active' : ''
            }`}
            onClick={() => setSubMode('roulette')}
          >
            돌림판
          </button>
        </div>

        {isOwnerAdmin && (
          <button
            id="btn-game-admin"
            type="button"
            className={`btn btn-xs ${isAdminBarOpen ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setIsAdminBarOpen((prev) => !prev)}
            title="최대 참석자 수 지정 (관리자 전용)"
          >
            <Sliders size={12} />
            <span>최대인원</span>
          </button>
        )}
      </div>

      {/* 관리자 전용: 최대 참석자 수만 지정하는 슬림 설정 바 (일반 사용자 비노출) */}
      {isOwnerAdmin && isAdminBarOpen && (
        <div className="game-admin-max-card" aria-label="관리자 최대 참석자 지정">
          <div className="game-admin-max-label">
            <Lock size={12} style={{ color: 'var(--warning)', flexShrink: 0 }} />
            <span>관리자 설정 · 최대 참석자</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="game-count-stepper">
              <button
                id="btn-max-part-minus"
                type="button"
                className="stepper-mini-btn"
                disabled={effectiveMaxParticipants <= 2 || isGameBusy}
                onClick={() => handleChangeMaxParticipants(effectiveMaxParticipants - 1)}
                aria-label="최대 참석자 줄이기"
              >
                <Minus size={12} />
              </button>
              <span id="max-part-display" className="stepper-count-text">
                {effectiveMaxParticipants}명
              </span>
              <button
                id="btn-max-part-plus"
                type="button"
                className="stepper-mini-btn"
                disabled={effectiveMaxParticipants >= totalActiveCount || isGameBusy}
                onClick={() => handleChangeMaxParticipants(effectiveMaxParticipants + 1)}
                aria-label="최대 참석자 늘리기"
              >
                <Plus size={12} />
              </button>
            </div>

            <button
              id="btn-max-part-all"
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={effectiveMaxParticipants === totalActiveCount || isGameBusy}
              onClick={() => handleChangeMaxParticipants(totalActiveCount)}
            >
              전원({totalActiveCount}명)
            </button>
          </div>
        </div>
      )}

      {/* 누구나 체크해서 시작할 수 있는 참석자 체크 카드 */}
      <div className="section-card game-attendee-card">
        <div className="game-admin-sec-head">
          <div className="game-pool-label">
            <Users size={13} style={{ color: 'var(--primary)' }} />
            <span>
              참석자 체크{' '}
              <strong>
                ({participants.length}/{effectiveMaxParticipants}명)
              </strong>
            </span>
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              id="btn-attendee-today"
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={isGameBusy}
              onClick={handleSelectTodayAvailableAttendees}
            >
              오늘 가용
            </button>
            <button
              id="btn-attendee-all"
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={isGameBusy}
              onClick={handleSelectMaxAllowedAttendees}
            >
              전체
            </button>
          </div>
        </div>

        <div className="game-participant-chips">
          {activeMembers.map((m) => {
            const checked = participants.some((p) => p.id === m.id);
            return (
              <button
                key={m.id}
                id={`btn-game-member-${m.id}`}
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={isGameBusy}
                onClick={() => handleToggleAttendee(m.id)}
                className={`game-member-toggle ${
                  checked ? 'game-member-toggle--on' : ''
                }`}
              >
                <span className="game-check-box">{checked ? <Check size={10} /> : null}</span>
                <span>{m.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 당첨 인원 수 선택 바 (전원 동일 확률 1/N 적용) */}
      <div className="game-picker-bar">
        <div className="game-pool-label">
          <span>
            참석 <strong>{participants.length}명</strong> 중 당첨 인원 (동일 확률)
          </span>
        </div>

        <div className="game-count-stepper">
          <button
            id="btn-winner-minus"
            type="button"
            className="stepper-mini-btn"
            disabled={winnerCount <= 1 || isGameBusy}
            onClick={() => setWinnerCount(winnerCount - 1)}
            aria-label="당첨 인원 줄이기"
          >
            <Minus size={12} />
          </button>
          <span id="winner-count-display" className="stepper-count-text">
            {winnerCount}명
          </span>
          <button
            id="btn-winner-plus"
            type="button"
            className="stepper-mini-btn"
            disabled={winnerCount >= maxWinners || isGameBusy}
            onClick={() => setWinnerCount(winnerCount + 1)}
            aria-label="당첨 인원 늘리기"
          >
            <Plus size={12} />
          </button>
        </div>
      </div>

      {/* =================================================================
          모드 A: 사다리게임 (복불복)
         ================================================================= */}
      {subMode === 'ladder' && (
        <div className="section-card game-stage-card">
          <div
            className="ladder-names-row"
            style={{
              gridTemplateColumns: `repeat(${participants.length}, minmax(0, 1fr))`,
            }}
          >
            {participants.map((m, idx) => {
              const isWin =
                ladderPhase === 'done' &&
                Boolean(ladderData?.winnerTopIndices.has(idx));
              const isFocused = ladderFocusIdx === idx;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`ladder-person-chip ${
                    isWin ? 'ladder-person-chip--win' : ''
                  } ${isFocused ? 'ladder-person-chip--focus' : ''}`}
                  onClick={() => {
                    if (ladderPhase === 'done') {
                      setLadderFocusIdx((prev) => (prev === idx ? null : idx));
                    }
                  }}
                  title={
                    ladderPhase === 'done' ? `${m.name} 경로 강조 보기` : m.name
                  }
                >
                  {m.name}
                </button>
              );
            })}
          </div>

          <div className="ladder-svg-wrap">
            <svg
              viewBox={`0 0 ${svgW} 190`}
              className="ladder-svg"
              aria-label="사다리 경로 보드"
            >
              {participants.map((m, c) => (
                <line
                  key={`rail-${m.id}`}
                  x1={xOfCol(c)}
                  y1={topY}
                  x2={xOfCol(c)}
                  y2={botY}
                  stroke="var(--border-strong)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              ))}

              {ladderData &&
                ladderData.rungs.map((row, lv) =>
                  row.map((hasBridge, c) =>
                    hasBridge ? (
                      <line
                        key={`rung-${lv}-${c}`}
                        x1={xOfCol(c)}
                        y1={yOfLevel(lv, ladderData.levels)}
                        x2={xOfCol(c + 1)}
                        y2={yOfLevel(lv, ladderData.levels)}
                        stroke="var(--border-strong)"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    ) : null
                  )
                )}

              {ladderData &&
                participants.map((m, topIdx) => {
                  const shouldDraw =
                    ladderFocusIdx !== null
                      ? ladderFocusIdx === topIdx
                      : ladderData.winnerTopIndices.has(topIdx);
                  if (!shouldDraw) return null;

                  const strokeColor = PATH_COLORS[topIdx % PATH_COLORS.length];
                  return (
                    <polyline
                      key={`path-${m.id}`}
                      points={ladderData.polylines[topIdx]}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="ladder-trace-line"
                    />
                  );
                })}
            </svg>

            {ladderPhase === 'ready' && (
              <div className="ladder-blind-cover">
                <Sparkles size={15} />
                <span>복불복 가림막 · 참석자 체크 후 시작을 누르세요</span>
              </div>
            )}
          </div>

          <div
            className="ladder-bottom-row"
            style={{
              gridTemplateColumns: `repeat(${participants.length}, minmax(0, 1fr))`,
            }}
          >
            {participants.map((_, botIdx) => {
              const showWin =
                ladderData !== null
                  ? ladderData.isBottomWin[botIdx]
                  : botIdx < winnerCount;
              return (
                <div
                  key={`slot-${botIdx}`}
                  className={`ladder-slot-badge ${
                    ladderData === null
                      ? 'ladder-slot-badge--mystery'
                      : showWin
                        ? 'ladder-slot-badge--win'
                        : 'ladder-slot-badge--pass'
                  }`}
                >
                  {ladderData === null ? '?' : showWin ? '당첨' : '통과'}
                </div>
              );
            })}
          </div>

          {/* 결과 배너 + 카카오톡 등 공유/복사 버튼 */}
          {ladderPhase === 'done' && ladderWinners.length > 0 && (
            <div className="game-result-box">
              <div id="ladder-result-banner" className="game-winner-banner">
                <Trophy size={14} style={{ flexShrink: 0 }} />
                <span>
                  당첨 ({ladderWinners.length}명):{' '}
                  <strong>{ladderWinners.map((w) => w.name).join(', ')}</strong>
                </span>
              </div>

              <div className="game-share-row">
                <button
                  id="btn-share-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ flex: 1 }}
                  onClick={() => handleNativeOrKakaoShare('ladder')}
                >
                  <Share2 size={12} />
                  <span>카톡·공유하기</span>
                </button>
                <button
                  id="btn-copy-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ flex: 1 }}
                  onClick={() => handleCopyResultText('ladder')}
                >
                  <Copy size={12} />
                  <span>결과 텍스트 복사</span>
                </button>
              </div>
            </div>
          )}

          <div className="game-action-footer">
            <button
              id="btn-start-ladder"
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={ladderPhase === 'running'}
              onClick={handleStartLadder}
            >
              <Play size={13} />
              <span>
                {ladderPhase === 'ready'
                  ? `사다리 시작 (${winnerCount}명 뽑기)`
                  : ladderPhase === 'running'
                    ? '사다리 타는 중...'
                    : '새 사다리로 다시 뽑기'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================
          모드 B: 돌림판
         ================================================================= */}
      {subMode === 'roulette' && (
        <div className="section-card game-stage-card">
          <div className="roulette-stage">
            <div className="roulette-pointer" aria-hidden="true">
              ▼
            </div>

            <svg
              viewBox="0 0 224 224"
              className="roulette-wheel-svg"
              style={{
                transform: `rotate(${wheelAngle}deg)`,
                transition: isSpinning
                  ? 'transform 1.92s cubic-bezier(0.14, 0.86, 0.16, 1)'
                  : 'none',
              }}
              aria-label="돌림판 휠"
            >
              {participants.map((m, idx) => {
                const sliceDeg = 360 / participants.length;
                const startDeg = idx * sliceDeg;
                const endDeg = startDeg + sliceDeg;
                const p1 = polarToXY(startDeg, wheelR);
                const p2 = polarToXY(endDeg, wheelR);
                const largeArc = sliceDeg > 180 ? 1 : 0;
                const pathD = [
                  `M ${wheelCx} ${wheelCy}`,
                  `L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
                  `A ${wheelR} ${wheelR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
                  'Z',
                ].join(' ');

                const midDeg = startDeg + sliceDeg / 2;
                const labelPos = polarToXY(midDeg, wheelR * 0.64);
                const fillHex = SLICE_PALETTE[idx % SLICE_PALETTE.length];

                return (
                  <g key={m.id}>
                    <path
                      d={pathD}
                      fill={fillHex}
                      stroke="var(--card-bg)"
                      strokeWidth="1.8"
                    />
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      fill="#ffffff"
                      fontSize={participants.length > 8 ? '9.5' : '11'}
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="central"
                      transform={`rotate(${midDeg}, ${labelPos.x.toFixed(1)}, ${labelPos.y.toFixed(1)})`}
                    >
                      {m.name}
                    </text>
                  </g>
                );
              })}

              <circle
                cx={wheelCx}
                cy={wheelCy}
                r="17"
                fill="var(--card-bg)"
                stroke="var(--border-strong)"
                strokeWidth="2"
              />
              <circle cx={wheelCx} cy={wheelCy} r="6" fill="var(--primary)" />
            </svg>
          </div>

          {spinRoundText && (
            <div
              style={{
                textAlign: 'center',
                fontSize: 11.5,
                fontWeight: 700,
                color: 'var(--primary)',
              }}
            >
              {spinRoundText}
            </div>
          )}

          {/* 결과 배너 + 카카오톡 등 공유/복사 버튼 */}
          {!isSpinning && rouletteWinners.length > 0 && (
            <div className="game-result-box">
              <div id="roulette-result-banner" className="game-winner-banner">
                <Trophy size={14} style={{ flexShrink: 0 }} />
                <span>
                  당첨 ({rouletteWinners.length}명):{' '}
                  <strong>{rouletteWinners.map((w) => w.name).join(', ')}</strong>
                </span>
              </div>

              <div className="game-share-row">
                <button
                  id="btn-share-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ flex: 1 }}
                  onClick={() => handleNativeOrKakaoShare('roulette')}
                >
                  <Share2 size={12} />
                  <span>카톡·공유하기</span>
                </button>
                <button
                  id="btn-copy-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ flex: 1 }}
                  onClick={() => handleCopyResultText('roulette')}
                >
                  <Copy size={12} />
                  <span>결과 텍스트 복사</span>
                </button>
              </div>
            </div>
          )}

          <div className="game-action-footer">
            <button
              id="btn-spin-wheel"
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={isSpinning}
              onClick={handleSpinRoulette}
            >
              <Play size={13} />
              <span>
                {isSpinning
                  ? '돌림판 회전 중...'
                  : `돌림판 돌리기 (${winnerCount}명 뽑기)`}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
