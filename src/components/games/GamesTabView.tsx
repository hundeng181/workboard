import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { GameConfig, Member } from '../../types/board';
import { renderGameResultCardImage } from '../../utils/gameResultImage';

interface GamesTabViewProps {
  boardName: string;
  members: Member[];
  availableTodayMemberIds: string[];
  gameConfig: GameConfig;
  isOwnerAdmin: boolean; // 관리자(나) 여부 — false면 관리자 대시보드(최대 참석자 + 확률 조정) 완전 비노출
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
 * 가중치 기반 비복원 추첨 (기본 동일 가중치 10일 때 전 인원 1/N 균등 확률 보장)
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
    const poolWeights = pool.map((m) => Math.max(0, weights?.[m.id] ?? 10));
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
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOwnerAdmin) {
      setIsAdminPanelOpen(false);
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

  // 관리자 전용 1: 최대 참석자 수 지정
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

  // 관리자 전용 2: 인원별 확률(가중치) 조정 및 동일 확률 초기화
  const setMemberWeight = (memberId: string, weightVal: number) => {
    if (!isOwnerAdmin) return;
    const clamped = Math.max(0, Math.min(100, weightVal));
    onUpdateGameConfig({
      ...gameConfig,
      weights: {
        ...(gameConfig.weights ?? {}),
        [memberId]: clamped,
      },
    });
  };

  const resetEqualProbabilities = () => {
    if (!isOwnerAdmin) return;
    const nextWeights = Object.fromEntries(activeMembers.map((m) => [m.id, 10]));
    onUpdateGameConfig({
      ...gameConfig,
      weights: nextWeights,
    });
    onNotify('전 인원 동일 확률(기본값)로 초기화되었습니다.');
  };

  const handleStartLadder = () => {
    if (participants.length < 2) {
      onNotify('최소 2명 이상의 참석자를 체크해 주세요.');
      return;
    }
    if (ladderTimerRef.current) window.clearTimeout(ladderTimerRef.current);

    const chosenWinners = pickWeightedWinners(
      participants,
      gameConfig.weights ?? {},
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
    }, 900);
  };

  const handleSpinRoulette = () => {
    if (isSpinning || participants.length < 2) return;
    clearSpinTimers();

    const chosenList = pickWeightedWinners(
      participants,
      gameConfig.weights ?? {},
      winnerCount
    );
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

  // 결과표 스크린샷 + 텍스트 공유 미리보기 모달 상태
  const [sharePreview, setSharePreview] = useState<{
    mode: 'ladder' | 'roulette';
    title: string;
    text: string;
    dataUrl: string;
    blob: Blob;
    file: File;
  } | null>(null);
  const [isGeneratingShare, setIsGeneratingShare] = useState<boolean>(false);

  // 카카오톡 등 메신저 공유용 결과 텍스트 생성
  const buildResultShareMessage = (
    mode: 'ladder' | 'roulette',
    timestampLabel: string
  ): string => {
    const gameName = mode === 'ladder' ? '사다리(복불복)' : '돌림판';
    const winners = mode === 'ladder' ? ladderWinners : rouletteWinners;
    const winIdSet = new Set(winners.map((w) => w.id));
    const attendeeNames = participants.map((p) => p.name).join(', ');
    const winnerNames = winners.map((w) => w.name).join(', ');
    const detailPairs = participants.map((p) =>
      winIdSet.has(p.id) ? `${p.name}(당첨)` : `${p.name}(통과)`
    );

    return [
      `[${boardName} ${gameName} 결과] (${timestampLabel})`,
      `· 참석(${participants.length}명): ${attendeeNames}`,
      `· 당첨(${winners.length}명): ${winnerNames}`,
      `· 결과표: ${detailPairs.join(', ')}`,
    ].join('\n');
  };

  // 텍스트 + 결과표 스크린샷(PNG File/Blob) 동시 생성
  const prepareResultShareBundle = async (mode: 'ladder' | 'roulette') => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mi = String(now.getMinutes()).padStart(2, '0');
    const timestampLabel = `${mm}.${dd} ${hh}:${mi}`;

    const gameName = mode === 'ladder' ? '사다리(복불복)' : '돌림판';
    const winners = mode === 'ladder' ? ladderWinners : rouletteWinners;
    const title = `[${boardName}] ${gameName} 결과`;
    const text = buildResultShareMessage(mode, timestampLabel);

    const { blob, file, dataUrl } = await renderGameResultCardImage({
      boardName,
      mode,
      timestampLabel,
      participants,
      winners,
      ladderData: mode === 'ladder' ? ladderData : null,
      wheelAngle: mode === 'roulette' ? wheelAngle : 0,
    });

    return { mode, title, text, blob, file, dataUrl };
  };

  // 클립보드에 결과표 이미지(+텍스트) 복사 시도
  const tryCopyImageAndTextToClipboard = async (
    blob: Blob,
    text: string
  ): Promise<'both' | 'image' | 'text' | 'none'> => {
    try {
      if (
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function'
      ) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              'image/png': blob,
              'text/plain': new Blob([text], { type: 'text/plain' }),
            }),
          ]);
          return 'both';
        } catch {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob }),
          ]);
          return 'image';
        }
      }
    } catch {
      // fall through to text copy
    }
    const ok = await copyTextWithFallback(text);
    return ok ? 'text' : 'none';
  };

  // [공유하기]: 텍스트와 결과표 스크린샷(PNG)을 함께 전송
  const handleShareTextAndImage = async (mode: 'ladder' | 'roulette') => {
    if (isGeneratingShare) return;
    setIsGeneratingShare(true);
    try {
      const bundle = await prepareResultShareBundle(mode);

      // 모바일 Web Share API Level 2 (파일 + 텍스트 동시 공유 지원 시 카카오톡 등으로 즉시 전송)
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const canShareFilesAndText =
          typeof navigator.canShare === 'function' &&
          navigator.canShare({
            files: [bundle.file],
            text: bundle.text,
            title: bundle.title,
          });
        const canShareFilesOnly =
          !canShareFilesAndText &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [bundle.file] });

        if (canShareFilesAndText || canShareFilesOnly) {
          // 일부 메신저가 파일 첨부 시 텍스트 필드를 생략하는 경우를 대비해 텍스트도 클립보드에 백업 복사
          await copyTextWithFallback(bundle.text);
          try {
            await navigator.share({
              title: bundle.title,
              text: bundle.text,
              files: [bundle.file],
            });
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              return;
            }
            if (canShareFilesOnly) {
              try {
                await navigator.share({
                  title: bundle.title,
                  files: [bundle.file],
                });
                return;
              } catch (innerErr) {
                if (innerErr instanceof Error && innerErr.name === 'AbortError') {
                  return;
                }
              }
            }
          }
        }
      }

      // 데스크톱 브라우저 등 파일 공유 시트 미지원 환경: 클립보드 복사 + 결과표(스크린샷+텍스트) 팝업 표시
      const clipMode = await tryCopyImageAndTextToClipboard(bundle.blob, bundle.text);
      setSharePreview(bundle);
      if (clipMode === 'both') {
        onNotify('결과표 이미지와 텍스트가 복사되었습니다. 카톡에 바로 붙여넣으세요!');
      } else if (clipMode === 'image') {
        onNotify('결과표 스크린샷이 클립보드에 복사되었습니다.');
      } else if (clipMode === 'text') {
        onNotify('결과 텍스트가 복사되었습니다. 아래 결과표 이미지를 함께 저장·전송하세요.');
      }
    } catch {
      onNotify('결과표 이미지 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGeneratingShare(false);
    }
  };

  // [결과표 보기·저장]: 언제든 스크린샷 결과표 + 텍스트를 한눈에 확인하고 복사·다운로드
  const handleOpenResultPreview = async (mode: 'ladder' | 'roulette') => {
    if (isGeneratingShare) return;
    setIsGeneratingShare(true);
    try {
      const bundle = await prepareResultShareBundle(mode);
      setSharePreview(bundle);
    } catch {
      onNotify('결과표 미리보기를 생성하지 못했습니다.');
    } finally {
      setIsGeneratingShare(false);
    }
  };

  const handleDownloadPreviewPng = () => {
    if (!sharePreview) return;
    const a = document.createElement('a');
    a.href = sharePreview.dataUrl;
    a.download = sharePreview.file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify('결과표 스크린샷(PNG)이 저장되었습니다.');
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
      {/* 상단 게임 모드 전환 바 + (관리자 '나' 전용, 일반 참석자 완전 비노출) 관리자 버튼 */}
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
            className={`btn btn-xs ${isAdminPanelOpen ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setIsAdminPanelOpen((prev) => !prev)}
            title="최대 참석자 및 확률 조정 (관리자 전용)"
          >
            <Sliders size={12} />
            <span>관리자</span>
          </button>
        )}
      </div>

      {/* 관리자(나) 전용 대시보드: 최대 참석자 지정 + 인원별 확률 조정 (일반 참석자 비노출) */}
      {isOwnerAdmin && isAdminPanelOpen && (
        <div className="game-admin-panel" aria-label="게임 관리자 대시보드">
          <div className="game-admin-max-card">
            <div className="game-admin-max-label">
              <Lock size={12} style={{ color: 'var(--warning)', flexShrink: 0 }} />
              <span>관리자 전용 · 최대 참석자</span>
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

          <div className="section-card" style={{ padding: '9px 10px', gap: 7 }}>
            <div className="game-admin-sec-head">
              <strong>인원별 당첨 확률 조정 (현재 참석자 기준)</strong>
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
                const weightsMap = gameConfig.weights ?? {};
                const totalW = participants.reduce(
                  (acc, p) => acc + Math.max(0, weightsMap[p.id] ?? 10),
                  0
                );
                return participants.map((p) => {
                  const w = Math.max(0, weightsMap[p.id] ?? 10);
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

      {/* 당첨 인원 수 선택 바 */}
      <div className="game-picker-bar">
        <div className="game-pool-label">
          <span>
            참석 <strong>{participants.length}명</strong> 중 당첨 인원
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

          {/* 결과 배너 + 카카오톡(텍스트+결과표 스크린샷) 동시 공유 버튼 */}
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
                  disabled={isGeneratingShare}
                  onClick={() => handleShareTextAndImage('ladder')}
                >
                  <Share2 size={12} />
                  <span>공유하기 (텍스트+결과표)</span>
                </button>
                <button
                  id="btn-preview-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={isGeneratingShare}
                  onClick={() => handleOpenResultPreview('ladder')}
                >
                  <ImageIcon size={12} />
                  <span>결과표·저장</span>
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

          {/* 결과 배너 + 카카오톡(텍스트+결과표 스크린샷) 동시 공유 버튼 */}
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
                  disabled={isGeneratingShare}
                  onClick={() => handleShareTextAndImage('roulette')}
                >
                  <Share2 size={12} />
                  <span>공유하기 (텍스트+결과표)</span>
                </button>
                <button
                  id="btn-preview-game-result"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={isGeneratingShare}
                  onClick={() => handleOpenResultPreview('roulette')}
                >
                  <ImageIcon size={12} />
                  <span>결과표·저장</span>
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

      {/* 결과표 스크린샷(PNG) + 텍스트 미리보기·공유 모달 */}
      {sharePreview && (
        <div
          className="confirm-backdrop"
          onClick={() => setSharePreview(null)}
        >
          <div
            className="confirm-dialog-card share-result-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-result-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="confirm-dialog-head"
              style={{ justifyContent: 'space-between' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="confirm-dialog-icon confirm-dialog-icon--primary">
                  <Share2 size={14} />
                </span>
                <h3 id="share-result-modal-title" className="confirm-dialog-title">
                  결과표 스크린샷 · 텍스트 공유
                </h3>
              </div>
              <button
                id="btn-close-share-modal"
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setSharePreview(null)}
                aria-label="닫기"
              >
                <X size={14} />
              </button>
            </div>

            <div className="share-result-modal-body">
              <div className="share-result-img-frame">
                <img
                  id="share-result-screenshot-img"
                  src={sharePreview.dataUrl}
                  alt="게임 결과표 스크린샷"
                  className="share-result-img"
                />
              </div>

              <pre id="share-result-text-pre" className="share-result-text-box">
                {sharePreview.text}
              </pre>
            </div>

            <div className="share-result-modal-actions">
              <button
                id="btn-modal-copy-both"
                type="button"
                className="btn btn-primary btn-xs"
                style={{ flex: 1 }}
                onClick={async () => {
                  const res = await tryCopyImageAndTextToClipboard(
                    sharePreview.blob,
                    sharePreview.text
                  );
                  if (res === 'both') {
                    onNotify('이미지+텍스트 복사 완료! 카톡에 붙여넣기 하세요.');
                  } else if (res === 'image') {
                    onNotify('결과표 이미지 복사 완료! 카톡에 붙여넣기 하세요.');
                  } else {
                    onNotify('결과 텍스트가 복사되었습니다.');
                  }
                }}
              >
                <Copy size={11} />
                <span>이미지·텍스트 복사</span>
              </button>

              <button
                id="btn-modal-copy-text"
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={async () => {
                  const ok = await copyTextWithFallback(sharePreview.text);
                  onNotify(ok ? '결과 텍스트 복사 완료' : '텍스트 복사 실패');
                }}
              >
                <span>텍스트만</span>
              </button>

              <button
                id="btn-modal-download-png"
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handleDownloadPreviewPng}
              >
                <Download size={11} />
                <span>PNG 저장</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
