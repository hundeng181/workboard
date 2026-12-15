import type { Member } from '../types/board';

export interface LadderSnapshotForImage {
  levels: number;
  rungs: boolean[][];
  isBottomWin: boolean[];
  winnerTopIndices: Set<number>;
}

export interface GameResultImageParams {
  boardName: string;
  mode: 'ladder' | 'roulette';
  timestampLabel: string;
  participants: Member[];
  winners: Member[];
  ladderData?: LadderSnapshotForImage | null;
  wheelAngle?: number;
}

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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 사다리(복불복) 또는 돌림판 시각 다이어그램 + 참석자별 당첨/통과 결과표를
 * 고해상도(2x) PNG 이미지로 렌더링합니다.
 */
export async function renderGameResultCardImage(
  params: GameResultImageParams
): Promise<{ blob: Blob; file: File; dataUrl: string }> {
  const {
    boardName,
    mode,
    timestampLabel,
    participants,
    winners,
    ladderData,
    wheelAngle = 0,
  } = params;

  const dpr = 2;
  const W = 380;
  const pad = 16;
  const innerW = W - pad * 2;

  const tableCols = 2;
  const tableRows = Math.ceil(participants.length / tableCols);
  const graphicH = mode === 'ladder' ? 210 : 210;
  const tableH = 32 + tableRows * 30 + 8;
  const H = 54 + 58 + 12 + graphicH + 12 + tableH + 18;

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context를 초기화할 수 없습니다.');
  }
  ctx.scale(dpr, dpr);

  const fontStack =
    "'Inter', 'Noto Sans KR', -apple-system, BlinkMacSystemFont, sans-serif";

  // 1. 전체 카드 배경 (연한 카키 대시보드 톤)
  ctx.fillStyle = '#f7f9f3';
  ctx.fillRect(0, 0, W, H);

  // 외곽 테두리
  ctx.strokeStyle = '#b1bca6';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 1, 1, W - 2, H - 2, 14);
  ctx.stroke();

  // 2. 상단 헤더 바 (#5b7047 카키)
  ctx.save();
  drawRoundedRect(ctx, 2, 2, W - 4, 50, 12);
  ctx.clip();
  ctx.fillStyle = '#5b7047';
  ctx.fillRect(0, 0, W, 54);
  ctx.restore();
  ctx.fillStyle = '#5b7047';
  ctx.fillRect(2, 36, W - 4, 16);

  const gameTitle = mode === 'ladder' ? '사다리(복불복) 결과표' : '돌림판 결과표';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 15px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`${boardName} · ${gameTitle}`, pad, 27);

  ctx.fillStyle = '#e2e9da';
  ctx.font = `600 11px ${fontStack}`;
  ctx.textAlign = 'right';
  ctx.fillText(timestampLabel, W - pad, 27);

  // 3. 당첨자 하이라이트 배너
  const bannerY = 64;
  drawRoundedRect(ctx, pad, bannerY, innerW, 48, 9);
  ctx.fillStyle = '#e2e9da';
  ctx.fill();
  ctx.strokeStyle = '#bfd0ae';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const winnerNames = winners.map((w) => w.name).join(', ');
  ctx.fillStyle = '#434d3b';
  ctx.font = `700 11px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText(
    `참석 ${participants.length}명 중 당첨 ${winners.length}명`,
    pad + 12,
    bannerY + 16
  );

  ctx.fillStyle = '#22291d';
  ctx.font = `800 14px ${fontStack}`;
  const maxBannerTextW = innerW - 24;
  let displayWinners = `당첨: ${winnerNames}`;
  if (ctx.measureText(displayWinners).width > maxBannerTextW) {
    while (
      displayWinners.length > 6 &&
      ctx.measureText(`${displayWinners}…`).width > maxBannerTextW
    ) {
      displayWinners = displayWinners.slice(0, -1);
    }
    displayWinners += '…';
  }
  ctx.fillText(displayWinners, pad + 12, bannerY + 35);

  // 4. 게임 시각 결과 다이어그램 박스
  const stageY = bannerY + 48 + 12;
  drawRoundedRect(ctx, pad, stageY, innerW, graphicH, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cfd6c6';
  ctx.lineWidth = 1;
  ctx.stroke();

  const winIdSet = new Set(winners.map((w) => w.id));

  if (mode === 'ladder' && ladderData) {
    const nCols = participants.length;
    const leftX = pad + 24;
    const rightX = pad + innerW - 24;
    const topChipY = stageY + 18;
    const railTopY = stageY + 34;
    const railBotY = stageY + graphicH - 34;
    const botBadgeY = stageY + graphicH - 17;

    const xOfCol = (c: number) =>
      nCols <= 1 ? pad + innerW / 2 : leftX + (c * (rightX - leftX)) / (nCols - 1);
    const yOfLevel = (lv: number) =>
      railTopY +
      14 +
      (lv * (railBotY - railTopY - 28)) / Math.max(1, ladderData.levels - 1);

    // 기본 세로선
    ctx.strokeStyle = '#b1bca6';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let c = 0; c < nCols; c++) {
      ctx.beginPath();
      ctx.moveTo(xOfCol(c), railTopY);
      ctx.lineTo(xOfCol(c), railBotY);
      ctx.stroke();
    }

    // 가로선
    for (let lv = 0; lv < ladderData.levels; lv++) {
      const ly = yOfLevel(lv);
      for (let c = 0; c < nCols - 1; c++) {
        if (ladderData.rungs[lv]?.[c]) {
          ctx.beginPath();
          ctx.moveTo(xOfCol(c), ly);
          ctx.lineTo(xOfCol(c + 1), ly);
          ctx.stroke();
        }
      }
    }

    // 당첨자 추적 경로선
    for (let startCol = 0; startCol < nCols; startCol++) {
      if (!ladderData.winnerTopIndices.has(startCol)) continue;
      let curCol = startCol;
      ctx.strokeStyle = PATH_COLORS[startCol % PATH_COLORS.length];
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(xOfCol(curCol), railTopY);

      for (let lv = 0; lv < ladderData.levels; lv++) {
        const ly = yOfLevel(lv);
        if (curCol < nCols - 1 && ladderData.rungs[lv]?.[curCol]) {
          ctx.lineTo(xOfCol(curCol), ly);
          curCol += 1;
          ctx.lineTo(xOfCol(curCol), ly);
        } else if (curCol > 0 && ladderData.rungs[lv]?.[curCol - 1]) {
          ctx.lineTo(xOfCol(curCol), ly);
          curCol -= 1;
          ctx.lineTo(xOfCol(curCol), ly);
        }
      }
      ctx.lineTo(xOfCol(curCol), railBotY);
      ctx.stroke();
    }

    // 상단 이름 칩 + 하단 당첨/통과 슬롯
    const chipW = Math.min(40, Math.max(24, (innerW - 20) / nCols - 3));
    for (let c = 0; c < nCols; c++) {
      const cx = xOfCol(c);
      const isWinTop = ladderData.winnerTopIndices.has(c);

      drawRoundedRect(ctx, cx - chipW / 2, topChipY - 10, chipW, 20, 4);
      ctx.fillStyle = isWinTop ? '#5b7047' : '#eaeee3';
      ctx.fill();

      ctx.fillStyle = isWinTop ? '#ffffff' : '#22291d';
      ctx.font = `700 ${nCols >= 8 ? 9.5 : 10.5}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(participants[c].name.slice(0, 3), cx, topChipY);

      const isBotWin = ladderData.isBottomWin[c];
      drawRoundedRect(ctx, cx - chipW / 2, botBadgeY - 9, chipW, 18, 4);
      ctx.fillStyle = isBotWin ? '#fef1df' : '#eaeee3';
      ctx.fill();
      ctx.strokeStyle = isBotWin ? '#f3ce9b' : '#cfd6c6';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = isBotWin ? '#b76e18' : '#6c7763';
      ctx.font = `700 9.5px ${fontStack}`;
      ctx.fillText(isBotWin ? '당첨' : '통과', cx, botBadgeY);
    }
  } else {
    // 돌림판 렌더링
    const cx = pad + innerW / 2;
    const cy = stageY + graphicH / 2 + 4;
    const r = 82;
    const n = Math.max(1, participants.length);
    const sliceRad = (Math.PI * 2) / n;
    const rotRad = (wheelAngle * Math.PI) / 180;

    for (let i = 0; i < n; i++) {
      const startA = -Math.PI / 2 + i * sliceRad + rotRad;
      const endA = startA + sliceRad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, startA, endA);
      ctx.closePath();
      ctx.fillStyle = SLICE_PALETTE[i % SLICE_PALETTE.length];
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const midA = (startA + endA) / 2;
      const tx = cx + Math.cos(midA) * (r * 0.64);
      const ty = cy + Math.sin(midA) * (r * 0.64);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(midA + Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${n > 8 ? 9.5 : 10.5}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(participants[i].name.slice(0, 4), 0, 0);
      ctx.restore();
    }

    // 중앙 허브
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#b1bca6';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#5b7047';
    ctx.fill();

    // 12시 포인터 바늘
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 5);
    ctx.lineTo(cx - 7, cy - r - 9);
    ctx.lineTo(cx + 7, cy - r - 9);
    ctx.closePath();
    ctx.fillStyle = '#c2453c';
    ctx.fill();
  }

  // 5. 하단 참석자 전체 결과표 (2열 테이블)
  const tableY = stageY + graphicH + 12;
  drawRoundedRect(ctx, pad, tableY, innerW, tableH, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cfd6c6';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#434d3b';
  ctx.font = `700 11.5px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText('참석자별 결과표', pad + 12, tableY + 18);

  const cellGap = 8;
  const cellW = (innerW - 24 - cellGap) / 2;

  participants.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cellX = pad + 12 + col * (cellW + cellGap);
    const cellY = tableY + 32 + row * 30;
    const isWin = winIdSet.has(p.id);

    drawRoundedRect(ctx, cellX, cellY, cellW, 24, 5);
    ctx.fillStyle = isWin ? '#fef1df' : '#f4f6f0';
    ctx.fill();
    ctx.strokeStyle = isWin ? '#f3ce9b' : '#e1e6da';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#22291d';
    ctx.font = `700 11.5px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(p.name, cellX + 8, cellY + 12);

    ctx.fillStyle = isWin ? '#b76e18' : '#6c7763';
    ctx.font = `700 10.5px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(isWin ? '당첨' : '통과', cellX + cellW - 8, cellY + 12);
  });

  const dataUrl = canvas.toDataURL('image/png');
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('결과표 이미지를 생성하지 못했습니다.'));
    }, 'image/png');
  });

  const safeMode = mode === 'ladder' ? 'ladder' : 'roulette';
  const file = new File([blob], `workboard_${safeMode}_result.png`, {
    type: 'image/png',
  });

  return { blob, file, dataUrl };
}
