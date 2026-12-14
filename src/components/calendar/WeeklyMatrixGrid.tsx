import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';
import {
  buildSquareColorBackground,
  computeDailyAvailability,
  getSavedCellPrimaryLayerId,
  isScheduleActiveOnDate,
  makeDraftCellKey,
  type DailyAvailabilitySummary,
  type WeekDayCol,
} from '../../utils/dateUtils';

interface ActiveFanoutPicker {
  memberId: string;
  dateKey: string;
  left: number;
  top: number;
  caretX: number;
  placeAbove: boolean;
}

interface WeeklyMatrixGridProps {
  weekCols: WeekDayCol[];
  weekRangeLabel: string;
  isCurrentWeek: boolean;
  todayAvailability: DailyAvailabilitySummary;
  members: Member[];
  currentUserId: string;
  canEditAllRows: boolean;
  layers: ScheduleLayer[];
  visibleLayerIds: Set<string>;
  schedules: ScheduleItem[];
  showCommonRow: boolean;
  draftStatusMap: Record<string, string | null>;
  onSelectDraftStatus: (memberId: string, dateKey: string, layerId: string | null) => void;
  onApplyDrafts: () => void;
  onDiscardDrafts: () => void;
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
  layers,
  visibleLayerIds,
  schedules,
  showCommonRow,
  draftStatusMap,
  onSelectDraftStatus,
  onApplyDrafts,
  onDiscardDrafts,
  onPrevWeek,
  onNextWeek,
  onGoToday,
  onNotify,
}) => {
  const [selectedColKey, setSelectedColKey] = useState<string | null>(null);
  const [fanout, setFanout] = useState<ActiveFanoutPicker | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedColKey && !weekCols.some((c) => c.dateKey === selectedColKey)) {
      setSelectedColKey(null);
    }
    setFanout(null);
  }, [weekCols, currentUserId]);

  // 바깥 영역 터치 시 펼쳐진 색상 팔레트 닫기
  useEffect(() => {
    if (!fanout) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-square-cell="true"]')) return;
      setFanout(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [fanout]);

  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const sortedLayers = layers.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const layerMap = new Map(layers.map((l) => [l.id, l]));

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

  const isRowEditable = (rowMemberId: string): boolean => {
    if (canEditAllRows) return true;
    return rowMemberId === currentUserId;
  };

  const openColorFanout = (
    rowMemberId: string,
    rowName: string,
    col: WeekDayCol,
    savedItems: ScheduleItem[],
    btnEl: HTMLButtonElement
  ) => {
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

    // 이미 같은 칸에 팔레트가 열려 있으면 토글 닫기
    if (fanout && fanout.memberId === rowMemberId && fanout.dateKey === col.dateKey) {
      setFanout(null);
      return;
    }

    const rect = btnEl.getBoundingClientRect();
    const shellRect =
      sectionRef.current?.getBoundingClientRect() ??
      document.documentElement.getBoundingClientRect();

    // 상태 색상 개수 + '비움' 버튼 1개 기준 가로 폭 계산
    const itemCount = sortedLayers.length + 1;
    const estWidth = itemCount * 46 + 14;
    const estHeight = 56;

    const squareCenterX = rect.left + rect.width / 2;
    const minLeft = Math.max(8, shellRect.left + 8);
    const maxLeft = Math.min(window.innerWidth - estWidth - 8, shellRect.right - estWidth - 8);
    const clampedLeft = Math.max(
      minLeft,
      Math.min(squareCenterX - estWidth / 2, Math.max(minLeft, maxLeft))
    );

    const placeAbove = rect.bottom + estHeight + 12 > shellRect.bottom;
    const top = placeAbove ? rect.top - estHeight - 7 : rect.bottom + 7;
    const caretX = Math.max(16, Math.min(estWidth - 16, squareCenterX - clampedLeft));

    setFanout({
      memberId: rowMemberId,
      dateKey: col.dateKey,
      left: clampedLeft,
      top,
      caretX,
      placeAbove,
    });
  };

  const renderColorSquare = (rowMemberId: string, rowName: string, col: WeekDayCol) => {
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
    const isPicking =
      fanout?.memberId === rowMemberId && fanout?.dateKey === col.dateKey;
    const dayToneClass = col.isSat
      ? 'row-square-cell--sat'
      : col.isSun
        ? 'row-square-cell--sun'
        : 'row-square-cell--weekday';

    return (
      <div
        key={`${rowMemberId}-${col.dateKey}`}
        className={`row-square-cell ${dayToneClass} ${
          isColSelected
            ? 'row-square-cell--col-selected'
            : isColDimmed
              ? 'row-square-cell--col-dimmed'
              : ''
        }`}
      >
        <button
          id={`cell-${rowMemberId}-${col.dateKey}`}
          type="button"
          data-square-cell="true"
          className={`color-square-box ${isFilled ? 'color-square-box--filled' : ''} ${
            editable ? 'color-square-box--editable' : 'color-square-box--readonly'
          } ${isPicking ? 'color-square-box--picking' : ''} ${
            hasDraft ? 'color-square-box--draft' : ''
          }`}
          style={bgStyle ? { background: bgStyle } : undefined}
          onClick={(e) =>
            openColorFanout(rowMemberId, rowName, col, savedItems, e.currentTarget)
          }
          title={tooltip}
          aria-label={tooltip}
        />
      </div>
    );
  };

  // 현재 열려 있는 팔레트 셀의 선택된 layerId 계산
  const activePickerCurrentLayerId: string | null = (() => {
    if (!fanout) return null;
    const key = makeDraftCellKey(fanout.memberId, fanout.dateKey);
    if (Object.prototype.hasOwnProperty.call(draftStatusMap, key)) {
      return draftStatusMap[key];
    }
    return getSavedCellPrimaryLayerId(schedules, fanout.memberId, fanout.dateKey);
  })();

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

      {/* 초밀착(~1mm 간격) 1.5배 수직 네모칸 그리드 + 하단 [반영] 바 */}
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
            <div className="person-row-line person-row-line--common">
              <div className="row-name-label row-name-label--common">공통</div>
              {weekCols.map((col) => renderColorSquare(COMMON_ROW_ID, '공통', col))}
            </div>
          )}

          {activeMembers.map((member) => {
            const isMe = member.id === currentUserId;
            return (
              <div
                key={member.id}
                className={`person-row-line ${isMe ? 'person-row-line--me' : ''}`}
              >
                <div className={`row-name-label ${isMe ? 'row-name-label--me' : ''}`}>
                  {isMe && <span className="row-me-dot" aria-hidden="true" />}
                  <span>{member.name}</span>
                </div>
                {weekCols.map((col) => renderColorSquare(member.id, member.name, col))}
              </div>
            );
          })}
        </div>

        {/* 1주일 상태를 채운 뒤 적용하는 하단 [반영] 바 */}
        <div
          className={`apply-draft-bar ${draftCount > 0 ? 'apply-draft-bar--dirty' : ''}`}
        >
          <span
            className={`apply-draft-info ${
              draftCount > 0 ? 'apply-draft-info--dirty' : ''
            }`}
          >
            {draftCount > 0
              ? `변경 상태 ${draftCount}건 선택됨`
              : canEditAllRows
                ? '요일 칸을 눌러 색상을 고른 뒤 반영하세요'
                : '내 이름 행의 요일 칸을 눌러 상태를 채우세요'}
          </span>

          <div className="apply-draft-actions">
            {draftCount > 0 && (
              <button
                id="btn-discard-draft"
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => {
                  setFanout(null);
                  onDiscardDrafts();
                }}
              >
                <RotateCcw size={11} />
                <span>취소</span>
              </button>
            )}

            <button
              id="btn-apply-draft"
              type="button"
              className="btn btn-primary btn-xs"
              disabled={draftCount === 0}
              onClick={() => {
                setFanout(null);
                onApplyDrafts();
              }}
            >
              <Check size={12} />
              <span>{draftCount > 0 ? `반영 (${draftCount})` : '반영'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 요일 칸 클릭 시 색상이 주르륵 펼쳐지는 인라인 상태 선택 팔레트 */}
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
                  onSelectDraftStatus(fanout.memberId, fanout.dateKey, layer.id);
                  setFanout(null);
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

          {/* 기본(비움) 상태 선택 버튼 */}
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
              onSelectDraftStatus(fanout.memberId, fanout.dateKey, null);
              setFanout(null);
            }}
          >
            <span className="fanout-swatch-color fanout-swatch-color--empty">
              <X size={11} />
            </span>
            <span className="fanout-swatch-label">기본</span>
          </button>
        </div>
      )}
    </section>
  );
};
