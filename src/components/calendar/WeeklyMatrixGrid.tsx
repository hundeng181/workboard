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
  const totalRows = (showCommonRow ? 1 : 0) + activeMembers.length;

  const renderColorSquare = (rowMemberId: string, rowName: string, col: WeekDayCol) => {
    const cellItems = schedules.filter(
      (s) =>
        s.memberId === rowMemberId &&
        visibleLayerIds.has(s.layerId) &&
        isScheduleActiveOnDate(s, col.dateKey)
    );

    // 중복 제거한 카테고리 색상 배열 추출
    const colors: string[] = [];
    for (const item of cellItems) {
      const hex = layerMap.get(item.layerId)?.colorHex ?? '#3b82f6';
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
      <div
        key={`${rowMemberId}-${col.dateKey}`}
        className={`square-cell-slot ${col.isToday ? 'square-cell-slot--today' : ''}`}
      >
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
    <section className="schedule-tab-view" aria-label="주간 컬러 네모칸 일정 보드">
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

      {/* 이름 + 텍스트 없는 순수 컬러 네모칸 매트릭스 */}
      <div
        className="square-matrix-grid"
        style={{
          gridTemplateRows: `24px repeat(${Math.max(1, totalRows)}, minmax(0, 1fr))`,
        }}
      >
        {/* 좌상단 빈 헤더 */}
        <div />

        {/* 요일 헤더 */}
        {weekCols.map((col) => (
          <div
            key={col.dateKey}
            className={`matrix-col-head ${
              col.isToday
                ? 'matrix-col-head--today'
                : col.isSat
                  ? 'matrix-col-head--sat'
                  : col.isSun
                    ? 'matrix-col-head--sun'
                    : ''
            }`}
          >
            <span>{col.dayName}</span>
            <span>{col.date.getDate()}</span>
          </div>
        ))}

        {/* 공통 행 */}
        {showCommonRow && (
          <React.Fragment>
            <div className="matrix-name-cell matrix-name-cell--common">공통</div>
            {weekCols.map((col) => renderColorSquare(COMMON_ROW_ID, '공통', col))}
          </React.Fragment>
        )}

        {/* 멤버별 이름 + 컬러 네모칸 7개 */}
        {activeMembers.map((member) => (
          <React.Fragment key={member.id}>
            <div className="matrix-name-cell">{member.name}</div>
            {weekCols.map((col) => renderColorSquare(member.id, member.name, col))}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
};
