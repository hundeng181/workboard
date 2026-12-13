import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';
import {
  buildSquareColorBackground,
  computeDailyAvailability,
  isScheduleActiveOnDate,
  type DailyAvailabilitySummary,
  type WeekDayCol,
} from '../../utils/dateUtils';

interface WeeklyMatrixGridProps {
  weekCols: WeekDayCol[];
  weekRangeLabel: string;
  isCurrentWeek: boolean;
  todayAvailability: DailyAvailabilitySummary;
  members: Member[];
  currentUserId: string;
  layers: ScheduleLayer[];
  visibleLayerIds: Set<string>;
  schedules: ScheduleItem[];
  showCommonRow: boolean;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onGoToday: () => void;
  onSquareTap: (memberId: string, dateKey: string, cellItems: ScheduleItem[]) => void;
}

export const WeeklyMatrixGrid: React.FC<WeeklyMatrixGridProps> = ({
  weekCols,
  weekRangeLabel,
  isCurrentWeek,
  todayAvailability,
  members,
  currentUserId,
  layers,
  visibleLayerIds,
  schedules,
  showCommonRow,
  onPrevWeek,
  onNextWeek,
  onGoToday,
  onSquareTap,
}) => {
  // 상단 날짜 헤더 클릭 시 해당 세로 열 강조 상태 (다시 누르면 해제)
  const [selectedColKey, setSelectedColKey] = useState<string | null>(null);

  // 주간이 바뀌면 열 선택 해제
  useEffect(() => {
    if (selectedColKey && !weekCols.some((c) => c.dateKey === selectedColKey)) {
      setSelectedColKey(null);
    }
  }, [weekCols, selectedColKey]);

  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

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

  const handleHeaderDateClick = (dateKey: string) => {
    setSelectedColKey((prev) => (prev === dateKey ? null : dateKey));
  };

  const renderColorSquare = (rowMemberId: string, rowName: string, col: WeekDayCol) => {
    const cellItems = schedules.filter(
      (s) =>
        s.memberId === rowMemberId &&
        visibleLayerIds.has(s.layerId) &&
        isScheduleActiveOnDate(s, col.dateKey)
    );

    const colors: string[] = [];
    for (const item of cellItems) {
      const hex = layerMap.get(item.layerId)?.colorHex ?? '#487aa1';
      if (!colors.includes(hex)) {
        colors.push(hex);
      }
    }

    const isFilled = colors.length > 0;
    const bgStyle = isFilled ? buildSquareColorBackground(colors) : undefined;
    const tooltip = isFilled
      ? `${rowName} · ${col.dotMD}(${col.dayName}): ${cellItems
          .map((i) => i.title)
          .join(', ')}`
      : `${rowName} · ${col.dotMD}(${col.dayName})`;

    const isColSelected = selectedColKey === col.dateKey;
    const isColDimmed = selectedColKey !== null && !isColSelected;

    return (
      <div
        key={`${rowMemberId}-${col.dateKey}`}
        className={`row-square-cell ${
          isColSelected
            ? 'row-square-cell--col-selected'
            : isColDimmed
              ? 'row-square-cell--col-dimmed'
              : ''
        }`}
      >
        <button
          type="button"
          className="color-square-box"
          style={bgStyle ? { background: bgStyle } : undefined}
          onClick={() => onSquareTap(rowMemberId, col.dateKey, cellItems)}
          title={tooltip}
          aria-label={tooltip}
        />
      </div>
    );
  };

  return (
    <section className="schedule-tab-view" aria-label="주간 컬러 일정 보드">
      {/* 주간 이동 + 가용 인원 요약 (날짜 열 선택 시 해당 날짜 가용 인원 즉시 표시) */}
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

      {/* 외곽선 없이 밑줄로만 구분된 행 + 날짜 클릭 시 열 강조 */}
      <div className="row-matrix-container">
        <div className="weekday-header-strip">
          <div />
          {weekCols.map((col) => {
            const isSelected = selectedColKey === col.dateKey;
            return (
              <button
                key={col.dateKey}
                id={`btn-col-${col.dateKey}`}
                type="button"
                onClick={() => handleHeaderDateClick(col.dateKey)}
                className={`weekday-col-btn ${
                  col.isToday ? 'weekday-col-btn--today' : ''
                } ${isSelected ? 'weekday-col-btn--selected' : ''}`}
                aria-pressed={isSelected}
                title={`${col.dotMD}(${col.dayName}) 열 강조 토글`}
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
              <div key={member.id} className="person-row-line">
                <div
                  className={`row-name-label ${isMe ? 'row-name-label--me' : ''}`}
                >
                  {member.name}
                </div>
                {weekCols.map((col) => renderColorSquare(member.id, member.name, col))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
