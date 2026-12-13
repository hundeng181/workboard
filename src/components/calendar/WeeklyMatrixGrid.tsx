import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';
import {
  buildSquareColorBackground,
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
  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const layerMap = new Map(layers.map((l) => [l.id, l]));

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

    return (
      <div key={`${rowMemberId}-${col.dateKey}`} className="row-square-cell">
        <button
          type="button"
          className={`color-square-box ${isFilled ? 'color-square-box--filled' : ''}`}
          style={bgStyle ? { background: bgStyle } : undefined}
          onClick={() => onSquareTap(rowMemberId, col.dateKey, cellItems)}
          title={tooltip}
          aria-label={tooltip}
        />
      </div>
    );
  };

  return (
    <section className="schedule-tab-view" aria-label="주간 행 중심 컬러 일정 보드">
      {/* 주간 이동 + 오늘 가용 인원 요약 바 */}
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
          오늘 가용 <strong>{todayAvailability.availableCount}</strong>/
          {todayAvailability.totalActive}
        </span>
      </div>

      {/* 열(요일)은 상단에 작고 차분하게 두고, 각 사람별 행(Row)을 독립 가로 스트립으로 강조 */}
      <div className="row-matrix-container">
        <div className="weekday-header-strip">
          <div />
          {weekCols.map((col) => (
            <div
              key={col.dateKey}
              className={`weekday-col-label ${
                col.isToday ? 'weekday-col-label--today' : ''
              }`}
            >
              <span>{col.dayName}</span>
              <span>{col.date.getDate()}</span>
            </div>
          ))}
        </div>

        <div className="rows-stack">
          {/* 상단 공통 가로 행 */}
          {showCommonRow && (
            <div className="person-row-strip person-row-strip--common">
              <div className="row-name-label row-name-label--common">공통</div>
              {weekCols.map((col) => renderColorSquare(COMMON_ROW_ID, '공통', col))}
            </div>
          )}

          {/* 멤버별 가로 스트립 행 (홀짝 톤 교차 + 본인 행 좌측 카키 포인트) */}
          {activeMembers.map((member, idx) => {
            const parityClass =
              idx % 2 === 0 ? 'person-row-strip--odd' : 'person-row-strip--even';
            const meClass = member.id === currentUserId ? 'person-row-strip--me' : '';

            return (
              <div
                key={member.id}
                className={`person-row-strip ${parityClass} ${meClass}`}
              >
                <div className="row-name-label">{member.name}</div>
                {weekCols.map((col) => renderColorSquare(member.id, member.name, col))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
