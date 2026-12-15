import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';
import {
  addDays,
  buildSquareColorBackground,
  computeDailyAvailability,
  getSavedCellPrimaryLayerId,
  getTodayDateKey,
  isScheduleActiveOnDate,
  makeDraftCellKey,
  type DailyAvailabilitySummary,
  type WeekDayCol,
} from '../../utils/dateUtils';

const LONG_PRESS_MS = 260;
const MOVE_CANCEL_PX = 10;

interface ActiveFanoutPicker {
  memberId: string;
  dateKeys: string[];
  rangeCaption?: string;
  left: number;
  top: number;
  caretX: number;
  placeAbove: boolean;
}

interface RangeSelectionState {
  memberId: string;
  startIdx: number;
  endIdx: number;
  isDragging: boolean;
  hudX: number;
  hudTop: number;
}

interface PressSession {
  pointerId: number;
  memberId: string;
  startIdx: number;
  startX: number;
  startY: number;
  activated: boolean;
  endIdx: number;
  colRects: DOMRect[];
  timerId: number | null;
}

interface WeeklyMatrixGridProps {
  weekCols: WeekDayCol[];
  weekRangeLabel: string;
  isCurrentWeek: boolean;
  todayAvailability: DailyAvailabilitySummary;
  members: Member[];
  currentUserId: string;
  canEditAllRows: boolean;
  canSelectOtherMemberForPeriod: boolean; // 관리자/매니저만 타인 이름 선택 가능 (일반 개인은 본인만)
  canResetAllWeek: boolean;
  layers: ScheduleLayer[];
  visibleLayerIds: Set<string>;
  schedules: ScheduleItem[];
  showCommonRow: boolean;
  draftStatusMap: Record<string, string | null>;
  onSelectDraftStatus: (
    memberId: string,
    dateKeys: string[],
    layerId: string | null
  ) => void;
  onApplyDrafts: () => void;
  onDiscardDrafts: () => void;
  onRequestResetMyWeek: () => void;
  onRequestResetAllWeek: () => void;
  onApplyPeriodRange: (
    memberId: string,
    startDate: string,
    endDate: string,
    layerId: string | null
  ) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onGoToday: () => void;
  onNotify: (msg: string) => void;
}

export const WeeklyMatrixGrid: React.FC<WeeklyMatrixGridProps> = ({
  weekCols,
  weekRangeLabel,
  isCurrentWeek,
  todayAvailability,
  members,
  currentUserId,
  canEditAllRows,
  canSelectOtherMemberForPeriod,
  canResetAllWeek,
  layers,
  visibleLayerIds,
  schedules,
  showCommonRow,
  draftStatusMap,
  onSelectDraftStatus,
  onApplyDrafts,
  onDiscardDrafts,
  onRequestResetMyWeek,
  onRequestResetAllWeek,
  onApplyPeriodRange,
  onPrevWeek,
  onNextWeek,
  onGoToday,
  onNotify,
}) => {
  const [selectedColKey, setSelectedColKey] = useState<string | null>(null);
  const [fanout, setFanout] = useState<ActiveFanoutPicker | null>(null);
  const [rangeSelection, setRangeSelection] = useState<RangeSelectionState | null>(
    null
  );
  const [isPeriodModalOpen, setIsPeriodModalOpen] = useState<boolean>(false);

  const sortedLayers = layers.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const preferredPeriodLayer =
    sortedLayers.find((l) => l.id === 'layer-dispatch' || l.name.includes('파견')) ??
    sortedLayers[0];

  const [periodMemberId, setPeriodMemberId] = useState<string>(currentUserId);
  const [periodStart, setPeriodStart] = useState<string>(() => getTodayDateKey());
  const [periodEnd, setPeriodEnd] = useState<string>(() =>
    addDays(getTodayDateKey(), 6)
  );
  const [periodLayerId, setPeriodLayerId] = useState<string>(
    () => preferredPeriodLayer?.id ?? '__CLEAR__'
  );

  const sectionRef = useRef<HTMLElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const pressRef = useRef<PressSession | null>(null);
  const suppressClickRef = useRef<boolean>(false);

  const layerMap = new Map(layers.map((l) => [l.id, l]));

  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const currentUserObj = activeMembers.find((m) => m.id === currentUserId);

  const isRowEditable = useCallback(
    (rowMemberId: string): boolean => {
      if (canEditAllRows) return true;
      return rowMemberId === currentUserId;
    },
    [canEditAllRows, currentUserId]
  );

  // 사용자가 커스텀 레이어를 수정/삭제했을 때 선택된 기간 상태 ID 유효성 동기화
  useEffect(() => {
    if (periodLayerId === '__CLEAR__') return;
    if (!layers.some((l) => l.id === periodLayerId)) {
      setPeriodLayerId(preferredPeriodLayer?.id ?? '__CLEAR__');
    }
  }, [layers, periodLayerId, preferredPeriodLayer]);

  // 주간 또는 사용자 변경 시 팝오버·범위·기간대상(본인 기본) 초기화
  useEffect(() => {
    if (selectedColKey && !weekCols.some((c) => c.dateKey === selectedColKey)) {
      setSelectedColKey(null);
    }
    setFanout(null);
    setRangeSelection(null);
    setPeriodMemberId(currentUserId);
  }, [weekCols, currentUserId, selectedColKey]);

  // 바깥 영역 터치 시 펼쳐진 팔레트 및 범위 선택 닫기
  useEffect(() => {
    if (!fanout && !rangeSelection) return;
    const handleOutside = (e: PointerEvent) => {
      if (pressRef.current?.activated) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-square-cell="true"]')) return;
      setFanout(null);
      setRangeSelection(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [fanout, rangeSelection]);

  // 단일 칸 또는 연속 범위 기준 플로팅 팔레트 위치 계산
  const computeFanoutPlacement = useCallback(
    (
      anchorLeft: number,
      anchorRight: number,
      anchorTop: number,
      anchorBottom: number,
      hasRangeCaption: boolean
    ) => {
      const shellRect =
        sectionRef.current?.getBoundingClientRect() ??
        document.documentElement.getBoundingClientRect();

      const itemCount = sortedLayers.length + 1;
      const maxPopoverWidth = Math.min(336, window.innerWidth - 16);
      const estWidth = Math.min(maxPopoverWidth, itemCount * 40 + 14);
      const rowsNeeded = Math.max(1, Math.ceil(itemCount / 8));
      const estHeight = (hasRangeCaption ? 26 : 4) + rowsNeeded * 52;

      const centerX = (anchorLeft + anchorRight) / 2;
      const minLeft = Math.max(8, shellRect.left + 8);
      const maxLeft = Math.min(
        window.innerWidth - estWidth - 8,
        shellRect.right - estWidth - 8
      );
      const clampedLeft = Math.max(
        minLeft,
        Math.min(centerX - estWidth / 2, Math.max(minLeft, maxLeft))
      );

      const placeAbove = anchorBottom + estHeight + 12 > shellRect.bottom;
      const top = placeAbove ? anchorTop - estHeight - 7 : anchorBottom + 7;
      const caretX = Math.max(16, Math.min(estWidth - 16, centerX - clampedLeft));

      return { left: clampedLeft, top, caretX, placeAbove };
    },
    [sortedLayers.length]
  );

  // 전역 pointermove / pointerup 핸들링 (롱프레스 활성화 후 좌우 드래그 추적)
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = pressRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      if (!session.activated) {
        const dist = Math.hypot(
          e.clientX - session.startX,
          e.clientY - session.startY
        );
        if (dist > MOVE_CANCEL_PX) {
          if (session.timerId !== null) {
            window.clearTimeout(session.timerId);
            session.timerId = null;
          }
          pressRef.current = null;
        }
        return;
      }

      if (session.colRects.length === 0) return;
      let bestIdx = session.endIdx;
      let bestDist = Infinity;

      for (let i = 0; i < session.colRects.length; i++) {
        const r = session.colRects[i];
        const cx = r.left + r.width / 2;
        const d = Math.abs(e.clientX - cx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx !== session.endIdx) {
        session.endIdx = bestIdx;
        const minI = Math.min(session.startIdx, bestIdx);
        const maxI = Math.max(session.startIdx, bestIdx);
        const firstRect = session.colRects[minI];
        const lastRect = session.colRects[maxI];
        const hudX = (firstRect.left + lastRect.right) / 2;
        const hudTop = Math.max(44, firstRect.top - 30);

        setRangeSelection({
          memberId: session.memberId,
          startIdx: session.startIdx,
          endIdx: bestIdx,
          isDragging: true,
          hudX,
          hudTop,
        });
      }
    };

    const finishPointerSession = (e: PointerEvent, cancelled: boolean) => {
      const session = pressRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      if (session.timerId !== null) {
        window.clearTimeout(session.timerId);
        session.timerId = null;
      }
      pressRef.current = null;

      if (!session.activated) return;

      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 90);

      if (cancelled || session.colRects.length === 0) {
        setRangeSelection(null);
        return;
      }

      const minI = Math.min(session.startIdx, session.endIdx);
      const maxI = Math.max(session.startIdx, session.endIdx);
      const selectedCols = weekCols.slice(minI, maxI + 1);
      if (selectedCols.length === 0) {
        setRangeSelection(null);
        return;
      }

      const firstCol = selectedCols[0];
      const lastCol = selectedCols[selectedCols.length - 1];
      const count = selectedCols.length;
      const rangeCaption =
        count > 1
          ? `${firstCol.dayName} ${firstCol.date.getDate()} ~ ${lastCol.dayName} ${lastCol.date.getDate()} (${count}일 연속)`
          : `${firstCol.dayName} ${firstCol.date.getDate()} (연속 선택)`;

      const firstRect = session.colRects[minI];
      const lastRect = session.colRects[maxI];
      const placement = computeFanoutPlacement(
        firstRect.left,
        lastRect.right,
        firstRect.top,
        lastRect.bottom,
        true
      );

      setRangeSelection({
        memberId: session.memberId,
        startIdx: minI,
        endIdx: maxI,
        isDragging: false,
        hudX: (firstRect.left + lastRect.right) / 2,
        hudTop: Math.max(44, firstRect.top - 30),
      });

      setFanout({
        memberId: session.memberId,
        dateKeys: selectedCols.map((c) => c.dateKey),
        rangeCaption,
        ...placement,
      });
    };

    const handlePointerUp = (e: PointerEvent) => finishPointerSession(e, false);
    const handlePointerCancel = (e: PointerEvent) => finishPointerSession(e, true);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [weekCols, computeFanoutPlacement]);

  const handleSquarePointerDown = (
    rowMemberId: string,
    colIdx: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!isRowEditable(rowMemberId)) return;

    if (pressRef.current?.timerId) {
      window.clearTimeout(pressRef.current.timerId);
    }

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;

    const timerId = window.setTimeout(() => {
      const current = pressRef.current;
      if (!current || current.pointerId !== pointerId) return;

      const rowEl = sectionRef.current?.querySelector(
        `[data-row-id="${rowMemberId}"]`
      );
      const cellNodes = rowEl
        ? Array.from(rowEl.querySelectorAll<HTMLElement>('[data-col-idx]'))
        : [];
      const colRects = cellNodes.map((el) => el.getBoundingClientRect());
      if (colRects.length === 0) return;

      current.activated = true;
      current.colRects = colRects;

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(15);
        } catch {
          // ignore vibration permission errors
        }
      }

      const startRect = colRects[colIdx] ?? colRects[0];
      setFanout(null);
      setRangeSelection({
        memberId: rowMemberId,
        startIdx: colIdx,
        endIdx: colIdx,
        isDragging: true,
        hudX: startRect.left + startRect.width / 2,
        hudTop: Math.max(44, startRect.top - 30),
      });
    }, LONG_PRESS_MS);

    pressRef.current = {
      pointerId,
      memberId: rowMemberId,
      startIdx: colIdx,
      startX,
      startY,
      activated: false,
      endIdx: colIdx,
      colRects: [],
      timerId,
    };
  };

  const handleSquareClick = (
    rowMemberId: string,
    rowName: string,
    col: WeekDayCol,
    savedItems: ScheduleItem[],
    btnEl: HTMLButtonElement
  ) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }

    setRangeSelection(null);

    if (!isRowEditable(rowMemberId)) {
      if (savedItems.length > 0) {
        onNotify(
          `${rowName} · ${col.dotMD}(${col.dayName}): ${savedItems
            .map((i) => i.title)
            .join(', ')}`
        );
      } else {
        onNotify('본인 이름 행의 요일 칸을 눌러 상태를 변경해 주세요.');
      }
      setFanout(null);
      return;
    }

    if (
      fanout &&
      fanout.memberId === rowMemberId &&
      fanout.dateKeys.length === 1 &&
      fanout.dateKeys[0] === col.dateKey &&
      !fanout.rangeCaption
    ) {
      setFanout(null);
      return;
    }

    const rect = btnEl.getBoundingClientRect();
    const placement = computeFanoutPlacement(
      rect.left,
      rect.right,
      rect.top,
      rect.bottom,
      false
    );

    setFanout({
      memberId: rowMemberId,
      dateKeys: [col.dateKey],
      ...placement,
    });
  };

  const selectedCol = selectedColKey
    ? weekCols.find((c) => c.dateKey === selectedColKey) ?? null
    : null;

  const displayedAvailability = selectedCol
    ? computeDailyAvailability(selectedCol.dateKey, activeMembers, schedules, layers)
    : todayAvailability;

  const availabilityPrefix = selectedCol
    ? `${selectedCol.dayName}(${selectedCol.date.getDate()}) 가용`
    : '오늘 가용';

  const draftCount = Object.keys(draftStatusMap).length;

  const renderColorSquare = (
    rowMemberId: string,
    rowName: string,
    col: WeekDayCol,
    colIdx: number
  ) => {
    const cellKey = makeDraftCellKey(rowMemberId, col.dateKey);
    const hasDraft = Object.prototype.hasOwnProperty.call(draftStatusMap, cellKey);
    const editable = isRowEditable(rowMemberId);

    const savedItems = schedules.filter(
      (s) => s.memberId === rowMemberId && isScheduleActiveOnDate(s, col.dateKey)
    );

    let colors: string[] = [];
    let statusNames: string[] = [];

    if (hasDraft) {
      const draftedLayerId = draftStatusMap[cellKey];
      if (draftedLayerId) {
        const layer = layerMap.get(draftedLayerId);
        if (layer) {
          colors = [layer.colorHex];
          statusNames = [layer.name];
        }
      }
    } else {
      const visibleSaved = savedItems.filter((s) => visibleLayerIds.has(s.layerId));
      for (const item of visibleSaved) {
        const layer = layerMap.get(item.layerId);
        const hex = layer?.colorHex ?? '#487aa1';
        if (!colors.includes(hex)) colors.push(hex);
        statusNames.push(item.title);
      }
    }

    const isFilled = colors.length > 0;
    const bgStyle = isFilled ? buildSquareColorBackground(colors) : undefined;
    const tooltip = isFilled
      ? `${rowName} · ${col.dotMD}(${col.dayName}): ${statusNames.join(', ')}${
          hasDraft ? ' (미반영)' : ''
        }`
      : `${rowName} · ${col.dotMD}(${col.dayName})${hasDraft ? ' (비움 · 미반영)' : ''}`;

    const isColSelected = selectedColKey === col.dateKey;
    const isColDimmed = selectedColKey !== null && !isColSelected;

    const rangeMin =
      rangeSelection && rangeSelection.memberId === rowMemberId
        ? Math.min(rangeSelection.startIdx, rangeSelection.endIdx)
        : -1;
    const rangeMax =
      rangeSelection && rangeSelection.memberId === rowMemberId
        ? Math.max(rangeSelection.startIdx, rangeSelection.endIdx)
        : -1;
    const isInRange = rangeMin !== -1 && colIdx >= rangeMin && colIdx <= rangeMax;
    const isRangeStart = isInRange && colIdx === rangeMin;
    const isRangeEnd = isInRange && colIdx === rangeMax;

    const isPickingSingle =
      !isInRange &&
      fanout?.memberId === rowMemberId &&
      fanout.dateKeys.length === 1 &&
      fanout.dateKeys[0] === col.dateKey;

    const dayToneClass = col.isSat
      ? 'row-square-cell--sat'
      : col.isSun
        ? 'row-square-cell--sun'
        : 'row-square-cell--weekday';

    return (
      <div
        key={`${rowMemberId}-${col.dateKey}`}
        data-col-idx={colIdx}
        className={`row-square-cell ${dayToneClass} ${
          isColSelected
            ? 'row-square-cell--col-selected'
            : isColDimmed
              ? 'row-square-cell--col-dimmed'
              : ''
        } ${isInRange ? 'row-square-cell--in-range' : ''} ${
          isRangeStart ? 'row-square-cell--range-start' : ''
        } ${isRangeEnd ? 'row-square-cell--range-end' : ''}`}
      >
        <button
          id={`cell-${rowMemberId}-${col.dateKey}`}
          type="button"
          data-square-cell="true"
          className={`color-square-box ${isFilled ? 'color-square-box--filled' : ''} ${
            editable ? 'color-square-box--editable' : 'color-square-box--readonly'
          } ${isInRange ? 'color-square-box--in-range' : ''} ${
            isPickingSingle ? 'color-square-box--picking' : ''
          } ${hasDraft ? 'color-square-box--draft' : ''}`}
          style={bgStyle ? { background: bgStyle } : undefined}
          onPointerDown={(e) => handleSquarePointerDown(rowMemberId, colIdx, e)}
          onContextMenu={(e) => {
            if (editable) e.preventDefault();
          }}
          onClick={(e) =>
            handleSquareClick(rowMemberId, rowName, col, savedItems, e.currentTarget)
          }
          title={tooltip}
          aria-label={tooltip}
        />
      </div>
    );
  };

  const activePickerCurrentLayerId: string | null | undefined = (() => {
    if (!fanout || fanout.dateKeys.length === 0) return undefined;
    const resolveForDate = (dk: string): string | null => {
      const key = makeDraftCellKey(fanout.memberId, dk);
      if (Object.prototype.hasOwnProperty.call(draftStatusMap, key)) {
        return draftStatusMap[key];
      }
      return getSavedCellPrimaryLayerId(schedules, fanout.memberId, dk);
    };
    const firstVal = resolveForDate(fanout.dateKeys[0]);
    const allSame = fanout.dateKeys.every((dk) => resolveForDate(dk) === firstVal);
    return allSame ? firstVal : undefined;
  })();

  const dragHudLabel = (() => {
    if (!rangeSelection || !rangeSelection.isDragging) return null;
    const minI = Math.min(rangeSelection.startIdx, rangeSelection.endIdx);
    const maxI = Math.max(rangeSelection.startIdx, rangeSelection.endIdx);
    const first = weekCols[minI];
    const last = weekCols[maxI];
    if (!first || !last) return null;
    const days = maxI - minI + 1;
    if (days === 1) {
      return `${first.dayName} ${first.date.getDate()} · 옆으로 드래그하여 연속 선택`;
    }
    return `${first.dayName} ${first.date.getDate()} ~ ${last.dayName} ${last.date.getDate()} (${days}일 연속)`;
  })();

  const handleOpenPeriodModal = () => {
    setFanout(null);
    setRangeSelection(null);
    // 기간설정은 기본적으로 개인(본인) 기준으로 열림
    setPeriodMemberId(currentUserId);
    setIsPeriodModalOpen(true);
  };

  const handleSubmitPeriodModal = () => {
    if (!periodStart || !periodEnd) {
      onNotify('시작일과 종료일을 선택해 주세요.');
      return;
    }
    if (periodEnd < periodStart) {
      onNotify('종료일은 시작일 이후여야 합니다.');
      return;
    }
    // 일반 개인은 무조건 본인 ID만 적용, 관리자/매니저만 선택한 대상 적용
    const targetMemberId = canSelectOtherMemberForPeriod
      ? periodMemberId
      : currentUserId;
    const resolvedLayer = periodLayerId === '__CLEAR__' ? null : periodLayerId;
    onApplyPeriodRange(targetMemberId, periodStart, periodEnd, resolvedLayer);
    setIsPeriodModalOpen(false);
  };

  return (
    <section
      ref={sectionRef}
      className="schedule-tab-view"
      aria-label="주간 컬러 일정 보드"
    >
      {/* 주간 이동 + 가용 인원 요약 */}
      <div className="week-subbar">
        <div className="week-nav">
          <button
            id="btn-prev-week"
            type="button"
            className="week-arrow-btn"
            onClick={onPrevWeek}
            aria-label="이전 주"
          >
            <ChevronLeft size={13} />
          </button>
          <span className="week-label-text">{weekRangeLabel}</span>
          <button
            id="btn-next-week"
            type="button"
            className="week-arrow-btn"
            onClick={onNextWeek}
            aria-label="다음 주"
          >
            <ChevronRight size={13} />
          </button>
          {!isCurrentWeek && (
            <button
              id="btn-go-today"
              type="button"
              className="today-reset-btn"
              onClick={onGoToday}
            >
              오늘
            </button>
          )}
        </div>

        <span className="avail-mini-text">
          {availabilityPrefix}{' '}
          <strong>{displayedAvailability.availableCount}</strong>/
          {displayedAvailability.totalActive}
        </span>
      </div>

      {/* 초밀착(~1mm 간격) 1.5배 수직 네모칸 그리드 + 하단 1줄 통합 액션 바 */}
      <div className="row-matrix-container">
        <div className="weekday-header-strip">
          <div />
          {weekCols.map((col) => {
            const isSelected = selectedColKey === col.dateKey;
            const headToneClass = col.isSat
              ? 'weekday-col-btn--sat'
              : col.isSun
                ? 'weekday-col-btn--sun'
                : 'weekday-col-btn--weekday';
            return (
              <button
                key={col.dateKey}
                id={`btn-col-${col.dateKey}`}
                type="button"
                onClick={() =>
                  setSelectedColKey((prev) => (prev === col.dateKey ? null : col.dateKey))
                }
                className={`weekday-col-btn ${headToneClass} ${
                  col.isToday ? 'weekday-col-btn--today' : ''
                } ${isSelected ? 'weekday-col-btn--selected' : ''}`}
                aria-pressed={isSelected}
                title={`${col.dotMD}(${col.dayName}) 열 강조`}
              >
                <span>{col.dayName}</span>
                <span>{col.date.getDate()}</span>
              </button>
            );
          })}
        </div>

        <div className="rows-stack">
          {showCommonRow && (
            <div
              data-row-id={COMMON_ROW_ID}
              className="person-row-line person-row-line--common"
            >
              <div className="row-name-label row-name-label--common">공통</div>
              {weekCols.map((col, idx) =>
                renderColorSquare(COMMON_ROW_ID, '공통', col, idx)
              )}
            </div>
          )}

          {activeMembers.map((member) => {
            const isMe = member.id === currentUserId;
            return (
              <div
                key={member.id}
                data-row-id={member.id}
                className={`person-row-line ${isMe ? 'person-row-line--me' : ''}`}
              >
                <div className={`row-name-label ${isMe ? 'row-name-label--me' : ''}`}>
                  {isMe && <span className="row-me-dot" aria-hidden="true" />}
                  <span>{member.name}</span>
                </div>
                {weekCols.map((col, idx) =>
                  renderColorSquare(member.id, member.name, col, idx)
                )}
              </div>
            );
          })}
        </div>

        {/* 1줄 통합 액션 바: 왼쪽 [장기 기간설정] | 오른쪽 [취소 · 초기화 · 전체초기화 · 반영] */}
        <div
          className={`apply-draft-bar ${draftCount > 0 ? 'apply-draft-bar--dirty' : ''}`}
        >
          <div className="apply-left-slot">
            <button
              id="btn-open-period-modal"
              type="button"
              className={`btn btn-xs bar-compact-btn ${
                isPeriodModalOpen ? 'btn-primary' : 'btn-secondary'
              }`}
              onClick={handleOpenPeriodModal}
              title="장기파견·연속휴가 등 기간 지정 반영"
            >
              <CalendarRange size={11} />
              <span>기간설정</span>
            </button>
          </div>

          <div className="apply-right-btns">
            <button
              id="btn-discard-draft"
              type="button"
              className="btn btn-secondary btn-xs bar-compact-btn"
              disabled={draftCount === 0}
              onClick={() => {
                setFanout(null);
                setRangeSelection(null);
                onDiscardDrafts();
              }}
              title="반영 전 선택한 변경 취소"
            >
              <span>취소</span>
            </button>

            <button
              id="btn-reset-my-week"
              type="button"
              className="btn btn-secondary btn-xs bar-compact-btn"
              onClick={() => {
                setFanout(null);
                setRangeSelection(null);
                onRequestResetMyWeek();
              }}
              title="이번 주 내 일정 초기화"
            >
              <RotateCcw size={10} />
              <span>초기화</span>
            </button>

            <button
              id="btn-reset-all-week"
              type="button"
              className="btn btn-danger btn-xs bar-compact-btn"
              disabled={!canResetAllWeek}
              onClick={() => {
                if (!canResetAllWeek) return;
                setFanout(null);
                setRangeSelection(null);
                onRequestResetAllWeek();
              }}
              title={
                canResetAllWeek
                  ? '이번 주 전 인원 일정 초기화 (관리자/매니저)'
                  : '관리자 전용 기능입니다'
              }
            >
              <Users size={10} />
              <span>전체초기화</span>
            </button>

            <button
              id="btn-apply-draft"
              type="button"
              className="btn btn-primary btn-xs bar-compact-btn"
              disabled={draftCount === 0}
              onClick={() => {
                setFanout(null);
                setRangeSelection(null);
                onApplyDrafts();
              }}
            >
              <Check size={11} />
              <span>{draftCount > 0 ? `반영(${draftCount})` : '반영'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 장기 기간설정 대시보드 맞춤 팝업 (개인 기본 · 관리자/매니저만 타인 선택 가능) */}
      {isPeriodModalOpen && (
        <div
          className="confirm-backdrop"
          onClick={() => setIsPeriodModalOpen(false)}
        >
          <div
            className="confirm-dialog-card period-dialog-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="period-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-dialog-head" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="confirm-dialog-icon confirm-dialog-icon--primary">
                  <CalendarRange size={14} />
                </span>
                <h3 id="period-modal-title" className="confirm-dialog-title">
                  장기 기간설정 반영
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setIsPeriodModalOpen(false)}
                aria-label="닫기"
              >
                <X size={14} />
              </button>
            </div>

            <div className="period-modal-body">
              {/* 대상자: 일반 사용자는 본인 고정(선택 불가), 관리자/매니저만 타인 이름 선택 가능 */}
              <div className="period-field-row">
                <span className="period-field-label">대상</span>
                {canSelectOtherMemberForPeriod ? (
                  <select
                    id="period-member-select"
                    className="period-select"
                    style={{ flex: 1 }}
                    value={periodMemberId}
                    onChange={(e) => setPeriodMemberId(e.target.value)}
                    aria-label="기간설정 대상 인원"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id === currentUserId ? `${m.name} (본인)` : m.name}
                      </option>
                    ))}
                    {showCommonRow && <option value={COMMON_ROW_ID}>공통</option>}
                  </select>
                ) : (
                  <span id="period-self-only-label" className="period-me-chip">
                    {currentUserObj?.name ?? '본인'} (본인 일정)
                  </span>
                )}
              </div>

              {/* 시작일 ~ 종료일 */}
              <div className="period-field-col">
                <div className="period-dates-inline">
                  <input
                    id="period-start-date"
                    type="date"
                    className="period-date-input"
                    value={periodStart}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setPeriodStart(nextStart);
                      if (periodEnd < nextStart) setPeriodEnd(nextStart);
                    }}
                    aria-label="기간 시작일"
                  />
                  <span className="period-tilde">~</span>
                  <input
                    id="period-end-date"
                    type="date"
                    className="period-date-input"
                    min={periodStart}
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    aria-label="기간 종료일"
                  />
                </div>

                {/* 빠른 기간 버튼 */}
                <div className="period-quick-chips">
                  {[
                    { label: '3일', days: 2 },
                    { label: '1주', days: 6 },
                    { label: '2주', days: 13 },
                    { label: '1개월', days: 29 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="period-quick-btn"
                      onClick={() =>
                        setPeriodEnd(addDays(periodStart || getTodayDateKey(), preset.days))
                      }
                    >
                      +{preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 상태 색상 선택 (사용자가 설정한 커스텀 색상·항목 그대로 반영) */}
              <div className="period-field-col">
                <span className="period-field-label">상태 선택</span>
                <div className="period-layer-chips">
                  {sortedLayers.map((l) => {
                    const selected = periodLayerId === l.id;
                    return (
                      <button
                        key={l.id}
                        id={`period-layer-chip-${l.id}`}
                        type="button"
                        onClick={() => setPeriodLayerId(l.id)}
                        className={`period-layer-chip ${
                          selected ? 'period-layer-chip--active' : ''
                        }`}
                      >
                        <span
                          className="period-status-dot"
                          style={{ backgroundColor: l.colorHex }}
                        />
                        <span>{l.name}</span>
                      </button>
                    );
                  })}
                  <button
                    id="period-layer-chip-clear"
                    type="button"
                    onClick={() => setPeriodLayerId('__CLEAR__')}
                    className={`period-layer-chip ${
                      periodLayerId === '__CLEAR__' ? 'period-layer-chip--active' : ''
                    }`}
                  >
                    <span className="period-status-dot period-status-dot--clear" />
                    <span>해제</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="confirm-dialog-actions">
              <button
                id="btn-period-cancel"
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => setIsPeriodModalOpen(false)}
              >
                취소
              </button>
              <button
                id="btn-apply-period"
                type="button"
                className="btn btn-primary btn-xs"
                onClick={handleSubmitPeriodModal}
              >
                <Check size={12} />
                <span>기간 반영</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 롱프레스 드래그 중 실시간 기간 배지 */}
      {rangeSelection && rangeSelection.isDragging && dragHudLabel && (
        <div
          className="range-drag-hud"
          style={{
            left: `${rangeSelection.hudX}px`,
            top: `${rangeSelection.hudTop}px`,
          }}
        >
          {dragHudLabel}
        </div>
      )}

      {/* 요일 칸 탭 / 연속 드래그 완료 시 색상이 주르륵 펼쳐지는 상태 팔레트 */}
      {fanout && (
        <div
          ref={popoverRef}
          className="color-fanout-popover"
          role="listbox"
          aria-label="상태 색상 선택"
          style={{
            left: `${fanout.left}px`,
            top: `${fanout.top}px`,
          }}
        >
          <span
            className={`color-fanout-caret ${
              fanout.placeAbove
                ? 'color-fanout-caret--bottom'
                : 'color-fanout-caret--top'
            }`}
            style={{ left: `${fanout.caretX}px` }}
          />

          {fanout.rangeCaption && (
            <div className="color-fanout-range-caption">{fanout.rangeCaption}</div>
          )}

          <div className="color-fanout-swatches-row">
            {sortedLayers.map((layer, idx) => {
              const isSelected = activePickerCurrentLayerId === layer.id;
              return (
                <button
                  key={layer.id}
                  id={`fanout-opt-${layer.id}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`fanout-swatch-btn ${
                    isSelected ? 'fanout-swatch-btn--selected' : ''
                  }`}
                  style={{ animationDelay: `${idx * 20}ms` }}
                  onClick={() => {
                    onSelectDraftStatus(fanout.memberId, fanout.dateKeys, layer.id);
                    setFanout(null);
                    setRangeSelection(null);
                  }}
                >
                  <span
                    className="fanout-swatch-color"
                    style={{ backgroundColor: layer.colorHex }}
                  >
                    {isSelected ? '✓' : ''}
                  </span>
                  <span className="fanout-swatch-label">{layer.name}</span>
                </button>
              );
            })}

            <button
              id="fanout-opt-clear"
              type="button"
              role="option"
              aria-selected={activePickerCurrentLayerId === null}
              className={`fanout-swatch-btn ${
                activePickerCurrentLayerId === null ? 'fanout-swatch-btn--selected' : ''
              }`}
              style={{ animationDelay: `${sortedLayers.length * 20}ms` }}
              onClick={() => {
                onSelectDraftStatus(fanout.memberId, fanout.dateKeys, null);
                setFanout(null);
                setRangeSelection(null);
              }}
            >
              <span className="fanout-swatch-color fanout-swatch-color--empty">
                <X size={11} />
              </span>
              <span className="fanout-swatch-label">기본</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
