import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import type { GameConfig, Member } from '../../types/board';

interface GamesTabViewProps {
  members: Member[];
  availableTodayMemberIds: string[];
  gameConfig: GameConfig;
  isOwnerAdmin: boolean; // 관리자(나) 여부 — false면 관리자 대시보드 완전 숨김
  onUpdateGameConfig: (next: GameConfig) => void;
  onNotify: (msg: string) => void;
}

type GameSubMode = 'ladder' | 'roulette' | 'admin';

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
 * 가중치 기반 비복원 추첨 (기본 동일 가중치일 때 완벽한 균등 확률 1/N 보장)
 */
function pickWeightedWinners(
  participants: Member[],
  weights: Record<string, number>,
  k: number
): Member[] {
  const pool = [...participants];
  const count = Math.max(1, Math.min(k, pool.length));
  const winners: Member[] = [];

  for (let step = 0; step < count; step++) {
    const poolWeights = pool.map((m) => Math.max(0, weights[m.id] ?? 10));
    const totalWeight = poolWeights.reduce((acc, w) => acc + w, 0);

    let chosenIdx = 0;
    if (totalWeight > 0) {
      let r = Math.random() * totalWeight;
      for (let i = 0; i < pool.length; i++) {
        r -= poolWeights[i];
        if (r <= 0) {
          chosenIdx = i;
          break;
        }
      }
    } else {
      chosenIdx = Math.floor(Math.random() * pool.length);
    }

    winners.push(pool[chosenIdx]);
    pool.splice(chosenIdx, 1);
  }

  return winners;
}

interface LadderBoardData {
  levels: number;
  // rungs[level][col] === true means horizontal bridge between col and col+1
  rungs: boolean[][];
  // destOfTop[topCol] = bottomCol
  destOfTop: number[];
  // isBottomWin[bottomCol] === true for winning slots
  isBottomWin: boolean[];
  winnerTopIndices: Set<number>;
  // polyline points for each topCol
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
          col += 2; // 인접 가로줄 충돌 방지
        } else {
          col += 1;
        }
      }
    }
    // 각 세로줄 사이에 최소 1개 이상의 가로줄 보장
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

  // SVG 좌표계 (width 340, height 190)
  const svgW = 340;
  const topY = 12;
  const botY = 178;
  const xOfCol = (c: number) =>
    colCount <= 1
      ? svgW / 2
      : 22 + (c * (svgW - 44)) / (colCount - 1);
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
  members,
  availableTodayMemberIds,
  gameConfig,
  isOwnerAdmin,
  onUpdateGameConfig,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<GameSubMode>('ladder');

  // 권한이 없는 사용자로 전환되면 관리자 대시보드에서 즉시 복귀
  useEffect(() => {
    if (!isOwnerAdmin && subMode === 'admin') {
      setSubMode('ladder');
    }
  }, [isOwnerAdmin, subMode]);

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [members]
  );

  // 지정된(그룹에 포함된) 참가 인원 목록
  const participants = useMemo(() => {
    const idSet = new Set(gameConfig.participantIds);
    const filtered = activeMembers.filter((m) => idSet.has(m.id));
    return filtered.length >= 2 ? filtered : activeMembers;
  }, [activeMembers, gameConfig.participantIds]);

  const maxWinners = Math.max(1, participants.length);
  const winnerCount = Math.max(1, Math.min(gameConfig.winnerCount || 1, maxWinners));

  const setWinnerCount = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(nextCount, maxWinners));
    onUpdateGameConfig({ ...gameConfig, winnerCount: clamped });
  };

  // =========================================================================
  // 1) 사다리게임 (복불복) 상태
  // =========================================================================
  const [ladderPhase, setLadderPhase] = useState<'ready' | 'running' | 'done'>('ready');
  const [ladderData, setLadderData] = useState<LadderBoardData | null>(null);
  const [ladderFocusIdx, setLadderFocusIdx] = useState<number | null>(null);
  const ladderTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLadderPhase('ready');
    setLadderData(null);
    setLadderFocusIdx(null);
  }, [participants.length, winnerCount]);

  useEffect(() => {
    return () => {
      if (ladderTimerRef.current) window.clearTimeout(ladderTimerRef.current);
    };
  }, []);

  const handleStartLadder = () => {
    if (participants.length < 2) {
      onNotify('최소 2명 이상의 참가 인원이 필요합니다.');
      return;
    }
    if (ladderTimerRef.current) window.clearTimeout(ladderTimerRef.current);

    const chosenWinners = pickWeightedWinners(
      participants,
      gameConfig.weights,
      winnerCount
    );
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
    }, 950);
  };

  // =========================================================================
  // 2) 돌림판 상태
  // =========================================================================
  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [rouletteWinners, setRouletteWinners] = useState<Member[]>([]);
  const [spinRoundText, setSpinRoundText] = useState<string | null>(null);
  const spinTimersRef = useRef<number[]>([]);

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) window.clearTimeout(t);
    spinTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearSpinTimers();
  }, []);

  useEffect(() => {
    if (!isSpinning) {
      setRouletteWinners([]);
      setSpinRoundText(null);
    }
  }, [participants.length, winnerCount]);

  const handleSpinRoulette = () => {
    if (isSpinning || participants.length < 2) return;
    clearSpinTimers();

    const chosenList = pickWeightedWinners(
      participants,
      gameConfig.weights,
      winnerCount
    );
    setIsSpinning(true);
    setRouletteWinners([]);

    const n = participants.length;
    const sliceDeg = 360 / n;
    let currentAngle = wheelAngle;

    chosenList.forEach((winner, roundIdx) => {
      const startDelay = roundIdx * 2350;

      const tStart = window.setTimeout(() => {
        setSpinRoundText(
          chosenList.length > 1
            ? `${roundIdx + 1} / ${chosenList.length}번째 추첨 중...`
            : '돌림판 회전 중...'
        );

        const winIdx = participants.findIndex((p) => p.id === winner.id);
        // SVG에서 idx번째 조각의 중심 각도(12시 포인터 = 0도 기준 시계방향으로 그림)
        const sliceCenter = winIdx * sliceDeg + sliceDeg / 2;
        const jitter = (Math.random() - 0.5) * (sliceDeg * 0.55);
        // 포인터(12시=0도)에 sliceCenter가 오도록 회전각 계산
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
      }, startDelay + 2050);

      spinTimersRef.current.push(tStart, tLand);
    });
  };

  // =========================================================================
  // 3) 관리자 전용 대시보드 조작 핸들러 (일반 참석자에겐 절대 노출 안 됨)
  // =========================================================================
  const toggleParticipant = (memberId: string) => {
    const currentSet = new Set(participants.map((m) => m.id));
    if (currentSet.has(memberId)) {
      if (currentSet.size <= 2) {
        onNotify('최소 2명의 참가 인원은 유지해야 합니다.');
        return;
      }
      currentSet.delete(memberId);
    } else {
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

  const setMemberWeight = (memberId: string, weightVal: number) => {
    const clamped = Math.max(0, Math.min(100, weightVal));
    onUpdateGameConfig({
      ...gameConfig,
      weights: {
        ...gameConfig.weights,
        [memberId]: clamped,
      },
    });
  };

  const resetEqualProbabilities = () => {
    const nextWeights = Object.fromEntries(activeMembers.map((m) => [m.id, 10]));
    onUpdateGameConfig({
      ...gameConfig,
      weights: nextWeights,
    });
    onNotify('전 인원 동일 확률(기본값)로 설정되었습니다.');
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

  const ladderWinners = useMemo(() => {
    if (!ladderData) return [];
    return participants.filter((_, idx) => ladderData.winnerTopIndices.has(idx));
  }, [ladderData, participants]);

  // SVG 돌림판 웨지 경로 생성 헬퍼 (12시 방향 = 0도, 시계 방향)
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
      {/* 상단 게임 모드 전환 바 + (관리자 '나' 전용) 관리자 대시보드 버튼 */}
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

        {/* 일반 참석자에게는 아예 렌더링하지 않는 관리자(나) 전용 대시보드 진입 버튼 */}
        {isOwnerAdmin && (
          <button
            id="btn-game-admin"
            type="button"
            className={`btn btn-xs ${
              subMode === 'admin' ? 'btn-primary' : 'btn-secondary'
            }`}
            onClick={() =>
              setSubMode((prev) => (prev === 'admin' ? 'ladder' : 'admin'))
            }
            title="확률 및 참가인원 조정 (관리자 전용)"
          >
            <Sliders size={12} />
            <span>관리자</span>
          </button>
        )}
      </div>

      {/* =====================================================================
          관리자 전용 대시보드 (확률 및 참가인원 조정 — 일반 참석자에겐 비노출)
         ===================================================================== */}
      {isOwnerAdmin && subMode === 'admin' ? (
        <div className="game-admin-panel" aria-label="게임 관리자 대시보드">
          <div className="game-admin-banner">
            <Lock size={13} style={{ flexShrink: 0 }} />
            <span>관리자 전용 대시보드 (일반 참석자 화면에는 노출되지 않습니다)</span>
          </div>

          {/* 1. 참가 인원 조정 */}
          <div className="section-card">
            <div className="game-admin-sec-head">
              <strong>참가 인원 지정 ({participants.length}명)</strong>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() =>
                    onUpdateGameConfig({
                      ...gameConfig,
                      participantIds: activeMembers.map((m) => m.id),
                    })
                  }
                >
                  전원 선택
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    if (availableTodayMemberIds.length < 2) {
                      onNotify('오늘 가용 인원이 2명 미만입니다.');
                      return;
                    }
                    onUpdateGameConfig({
                      ...gameConfig,
                      participantIds: availableTodayMemberIds,
                      winnerCount: Math.min(winnerCount, availableTodayMemberIds.length),
                    });
                    onNotify(
                      `오늘 가용 인원(${availableTodayMemberIds.length}명)으로 설정됨`
                    );
                  }}
                >
                  오늘 가용만
                </button>
              </div>
            </div>

            <div className="game-participant-chips">
              {activeMembers.map((m) => {
                const included = participants.some((p) => p.id === m.id);
                return (
                  <button
                    key={m.id}
                    id={`btn-game-member-${m.id}`}
                    type="button"
                    onClick={() => toggleParticipant(m.id)}
                    className={`game-member-toggle ${
                      included ? 'game-member-toggle--on' : ''
                    }`}
                  >
                    <span>{included ? '✓' : '+'}</span>
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 인원별 확률(가중치) 조정 */}
          <div className="section-card">
            <div className="game-admin-sec-head">
              <strong>인원별 확률 조정</strong>
              <button
                id="btn-reset-equal-prob"
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={resetEqualProbabilities}
              >
                <RotateCcw size={11} />
                <span>동일 확률 초기화</span>
              </button>
            </div>

            <div className="game-weights-list">
              {(() => {
                const totalW = participants.reduce(
                  (acc, p) => acc + Math.max(0, gameConfig.weights[p.id] ?? 10),
                  0
                );
                return participants.map((p) => {
                  const w = Math.max(0, gameConfig.weights[p.id] ?? 10);
                  const pct =
                    totalW > 0
                      ? ((w / totalW) * 100).toFixed(1)
                      : (100 / participants.length).toFixed(1);
                  return (
                    <div key={p.id} className="game-weight-row">
                      <span className="game-weight-name">{p.name}</span>
                      <input
                        id={`weight-slider-${p.id}`}
                        type="range"
                        min={0}
                        max={50}
                        step={1}
                        value={w}
                        onChange={(e) => setMemberWeight(p.id, Number(e.target.value))}
                        className="game-weight-slider"
                        aria-label={`${p.name} 확률 가중치`}
                      />
                      <span className="game-weight-pct">{pct}%</span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 공통 당첨 인원 수 선택 바: 지정된 그룹 인원 중 몇 명을 정할지 */}
          <div className="game-picker-bar">
            <div className="game-pool-label">
              <Users size={13} style={{ color: 'var(--primary)' }} />
              <span>
                참가 <strong>{participants.length}명</strong> 중 당첨 인원
              </span>
            </div>

            <div className="game-count-stepper">
              <button
                id="btn-winner-minus"
                type="button"
                className="stepper-mini-btn"
                disabled={winnerCount <= 1 || isSpinning}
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
                disabled={winnerCount >= maxWinners || isSpinning}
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
              {/* 상단 참가자 이름 행 */}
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
                        ladderPhase === 'done'
                          ? `${m.name} 경로 강조 보기`
                          : m.name
                      }
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>

              {/* 중앙 SVG 사다리 영역 */}
              <div className="ladder-svg-wrap">
                <svg
                  viewBox={`0 0 ${svgW} 190`}
                  className="ladder-svg"
                  aria-label="사다리 경로 보드"
                >
                  {/* 기본 세로 기둥 */}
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

                  {/* 가로 다리 (사다리 시작 후 노출) */}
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

                  {/* 당첨자(또는 클릭한 인원) 경로 하이라이트 애니메이션 */}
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
                    <span>복불복 가림막 · 아래 시작을 누르세요</span>
                  </div>
                )}
              </div>

              {/* 하단 당첨 / 통과 결과 슬롯 */}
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

              {/* 당첨 결과 발표 배너 */}
              {ladderPhase === 'done' && ladderWinners.length > 0 && (
                <div id="ladder-result-banner" className="game-winner-banner">
                  <Trophy size={14} style={{ flexShrink: 0 }} />
                  <span>
                    당첨 ({ladderWinners.length}명):{' '}
                    <strong>{ladderWinners.map((w) => w.name).join(', ')}</strong>
                  </span>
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
                {/* 12시 포인터 바늘 */}
                <div className="roulette-pointer" aria-hidden="true">
                  ▼
                </div>

                <svg
                  viewBox="0 0 224 224"
                  className="roulette-wheel-svg"
                  style={{
                    transform: `rotate(${wheelAngle}deg)`,
                    transition: isSpinning
                      ? 'transform 1.95s cubic-bezier(0.14, 0.86, 0.16, 1)'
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

              {rouletteWinners.length > 0 && (
                <div id="roulette-result-banner" className="game-winner-banner">
                  <Trophy size={14} style={{ flexShrink: 0 }} />
                  <span>
                    당첨 ({rouletteWinners.length}명):{' '}
                    <strong>{rouletteWinners.map((w) => w.name).join(', ')}</strong>
                  </span>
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
        </>
      )}
    </section>
  );
};
