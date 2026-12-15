import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../types/board';

const KOR_DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

export interface WeekDayCol {
  dateKey: string;
  date: Date;
  dayName: string;
  shortMD: string;
  dotMD: string;
  isToday: boolean;
  isSat: boolean;
  isSun: boolean;
}

export function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKey(d);
}

export function getTodayDateKey(): string {
  return formatDateKey(new Date());
}

export function getWeekStart(referenceDateKey: string, weekStartsOn: 0 | 1): Date {
  const d = parseDateKey(referenceDateKey);
  const currentDay = d.getDay();
  const diff =
    weekStartsOn === 1
      ? (currentDay === 0 ? -6 : 1 - currentDay)
      : -currentDay;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getWeekDays(referenceDateKey: string, weekStartsOn: 0 | 1): WeekDayCol[] {
  const start = getWeekStart(referenceDateKey, weekStartsOn);
  const todayKey = getTodayDateKey();
  const cols: WeekDayCol[] = [];

  for (let i = 0; i < 7; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const key = formatDateKey(cur);
    const dow = cur.getDay();
    const mm = cur.getMonth() + 1;
    const dd = cur.getDate();

    cols.push({
      dateKey: key,
      date: cur,
      dayName: KOR_DAYS[dow],
      shortMD: `${mm}/${dd}`,
      dotMD: `${String(mm).padStart(2, '0')}.${String(dd).padStart(2, '0')}`,
      isToday: key === todayKey,
      isSat: dow === 6,
      isSun: dow === 0,
    });
  }
  return cols;
}

export function formatWeekHeaderLabel(cols: WeekDayCol[]): string {
  if (cols.length === 0) return '';
  const first = cols[0];
  const last = cols[cols.length - 1];
  return `${first.dotMD} ~ ${last.dotMD}`;
}

export function isScheduleActiveOnDate(item: ScheduleItem, dateKey: string): boolean {
  if (item.endDate && item.endDate >= item.date) {
    return dateKey >= item.date && dateKey <= item.endDate;
  }
  return item.date === dateKey;
}

export function isScheduleAbsence(
  item: ScheduleItem,
  layerMap: Map<string, ScheduleLayer>
): boolean {
  if (item.memberId === COMMON_ROW_ID) return false;
  if (typeof item.isAbsenceOverride === 'boolean') {
    return item.isAbsenceOverride;
  }
  const layer = layerMap.get(item.layerId);
  return Boolean(layer?.countsAsAbsence);
}

export interface AbsentDetail {
  member: Member;
  items: ScheduleItem[];
}

export interface DailyAvailabilitySummary {
  dateKey: string;
  totalActive: number;
  availableCount: number;
  absentCount: number;
  absentDetails: AbsentDetail[];
  commonEvents: ScheduleItem[];
}

export function computeDailyAvailability(
  dateKey: string,
  members: Member[],
  schedules: ScheduleItem[],
  layers: ScheduleLayer[]
): DailyAvailabilitySummary {
  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const layerMap = new Map(layers.map((l) => [l.id, l]));
  const daySchedules = schedules.filter((s) => isScheduleActiveOnDate(s, dateKey));
  const commonEvents = daySchedules.filter((s) => s.memberId === COMMON_ROW_ID);

  const absentDetails: AbsentDetail[] = [];

  for (const member of activeMembers) {
    const memberAbsenceItems = daySchedules.filter(
      (s) => s.memberId === member.id && isScheduleAbsence(s, layerMap)
    );
    if (memberAbsenceItems.length > 0) {
      absentDetails.push({ member, items: memberAbsenceItems });
    }
  }

  const totalActive = activeMembers.length;
  const absentCount = absentDetails.length;
  const availableCount = Math.max(0, totalActive - absentCount);

  return {
    dateKey,
    totalActive,
    availableCount,
    absentCount,
    absentDetails,
    commonEvents,
  };
}

function formatShortSpan(item: ScheduleItem): string {
  const start = parseDateKey(item.date);
  const sm = String(start.getMonth() + 1).padStart(2, '0');
  const sd = String(start.getDate()).padStart(2, '0');
  if (item.endDate && item.endDate > item.date) {
    const end = parseDateKey(item.endDate);
    const em = end.getMonth() + 1;
    const ed = String(end.getDate()).padStart(2, '0');
    if (em === start.getMonth() + 1) {
      return `${sm}.${sd}~${ed}`;
    }
    return `${sm}.${sd}~${String(em).padStart(2, '0')}.${ed}`;
  }
  return '';
}

export type ReportTemplateMode = 'daily_summary' | 'weekly_by_date' | 'weekly_by_member';

export function generateSummaryExportText(params: {
  mode: ReportTemplateMode;
  boardName: string;
  targetDateKey: string;
  weekCols: WeekDayCol[];
  members: Member[];
  schedules: ScheduleItem[];
  layers: ScheduleLayer[];
}): string {
  const { mode, boardName, targetDateKey, weekCols, members, schedules, layers } = params;
  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const layerMap = new Map(layers.map((l) => [l.id, l]));

  if (mode === 'daily_summary') {
    const d = parseDateKey(targetDateKey);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dow = KOR_DAYS[d.getDay()];
    const summary = computeDailyAvailability(targetDateKey, activeMembers, schedules, layers);

    const lines: string[] = [
      `[${boardName} 일일 일정 요약 (${mm}.${dd} ${dow})]`,
      `- 전체: ${summary.totalActive}명 / 가용: ${summary.availableCount}명 / 부재: ${summary.absentCount}명`,
    ];

    if (summary.commonEvents.length > 0) {
      const commonText = summary.commonEvents
        .map((e) => (e.timeNote ? `${e.title}(${e.timeNote})` : e.title))
        .join(', ');
      lines.push(`- 공통 일정: ${commonText}`);
    }

    if (summary.absentDetails.length === 0) {
      lines.push(`- 부재/휴무: 없음`);
    } else {
      const grouped = new Map<string, string[]>();
      for (const detail of summary.absentDetails) {
        const primary = detail.items[0];
        const layer = layerMap.get(primary.layerId);
        const categoryLabel = layer?.name ?? '기타';
        const span = formatShortSpan(primary);
        const detailNotes = [primary.title, span, primary.timeNote]
          .filter(Boolean)
          .join(' ');
        const entry = detailNotes ? `${detail.member.name}(${detailNotes})` : detail.member.name;

        const arr = grouped.get(categoryLabel) ?? [];
        arr.push(entry);
        grouped.set(categoryLabel, arr);
      }

      for (const [cat, entries] of grouped.entries()) {
        lines.push(`- ${cat}(${entries.length}): ${entries.join(', ')}`);
      }
    }

    const activeDuty: string[] = [];
    for (const member of activeMembers) {
      const items = schedules.filter(
        (s) =>
          s.memberId === member.id &&
          isScheduleActiveOnDate(s, targetDateKey) &&
          !isScheduleAbsence(s, layerMap)
      );
      for (const item of items) {
        activeDuty.push(
          `${member.name}(${item.title}${item.timeNote ? ' ' + item.timeNote : ''})`
        );
      }
    }
    if (activeDuty.length > 0) {
      lines.push(`- 기타 일정: ${activeDuty.join(', ')}`);
    }

    return lines.join('\n');
  }

  if (mode === 'weekly_by_date') {
    const weekTitle = formatWeekHeaderLabel(weekCols);
    const lines: string[] = [`[${boardName} 주간 일정 요약 (${weekTitle})]`, ''];

    for (const col of weekCols) {
      const summary = computeDailyAvailability(col.dateKey, activeMembers, schedules, layers);
      lines.push(
        `■ ${col.dotMD}(${col.dayName}) · 가용 ${summary.availableCount}/${summary.totalActive}명`
      );

      if (summary.commonEvents.length > 0) {
        lines.push(
          `  · [공통] ${summary.commonEvents
            .map((e) => (e.timeNote ? `${e.title}(${e.timeNote})` : e.title))
            .join(', ')}`
        );
      }

      const dayMemberItems = schedules.filter(
        (s) => s.memberId !== COMMON_ROW_ID && isScheduleActiveOnDate(s, col.dateKey)
      );
      if (dayMemberItems.length === 0 && summary.commonEvents.length === 0) {
        lines.push('  · 등록된 일정 없음');
      } else {
        for (const item of dayMemberItems) {
          const m = activeMembers.find((mem) => mem.id === item.memberId);
          if (!m) continue;
          const layer = layerMap.get(item.layerId);
          lines.push(
            `  · [${layer?.name ?? '일정'}] ${m.name}: ${item.title}${
              item.timeNote ? ` (${item.timeNote})` : ''
            }`
          );
        }
      }
    }
    return lines.join('\n');
  }

  const weekTitle = formatWeekHeaderLabel(weekCols);
  const lines: string[] = [`[${boardName} 멤버별 주간 일정 (${weekTitle})]`, ''];
  const firstKey = weekCols[0]?.dateKey ?? targetDateKey;
  const lastKey = weekCols[weekCols.length - 1]?.dateKey ?? targetDateKey;

  for (const m of activeMembers) {
    const memberItems = schedules.filter((s) => {
      if (s.memberId !== m.id) return false;
      const end = s.endDate ?? s.date;
      return end >= firstKey && s.date <= lastKey;
    });

    if (memberItems.length === 0) {
      lines.push(`- ${m.name}: 일정 없음`);
    } else {
      const formatted = memberItems
        .map((item) => {
          const d = parseDateKey(item.date);
          const dateLabel = item.endDate
            ? formatShortSpan(item)
            : `${d.getMonth() + 1}/${d.getDate()}(${KOR_DAYS[d.getDay()]})`;
          return `${dateLabel} ${item.title}`;
        })
        .join(', ');
      lines.push(`- ${m.name}: ${formatted}`);
    }
  }

  return lines.join('\n');
}

export function formatDeadlineCountdown(deadlineIso: string): {
  label: string;
  isUrgent: boolean;
  isExpired: boolean;
} {
  const diffMs = new Date(deadlineIso).getTime() - Date.now();
  if (Number.isNaN(diffMs)) {
    return { label: '기한 없음', isUrgent: false, isExpired: false };
  }
  if (diffMs <= 0) {
    return { label: '마감됨', isUrgent: true, isExpired: true };
  }
  const totalMin = Math.floor(diffMs / 60000);
  if (totalMin < 60) {
    return { label: `${totalMin}분 남음`, isUrgent: true, isExpired: false };
  }
  const hours = Math.floor(totalMin / 60);
  if (hours < 24) {
    return {
      label: `${hours}시간 남음`,
      isUrgent: hours <= 3,
      isExpired: false,
    };
  }
  const days = Math.ceil(hours / 24);
  return { label: `D-${days}`, isUrgent: false, isExpired: false };
}

/**
 * 한 셀(네모칸)에 1개 또는 여러 개 카테고리 색상이 겹칠 때
 * 글자 없이 색상만으로 깔끔히 구분되도록 배경 스타일을 생성합니다.
 */
export function buildSquareColorBackground(colors: string[]): string {
  if (colors.length === 0) return 'var(--square-empty)';
  if (colors.length === 1) return colors[0];
  if (colors.length === 2) {
    return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[0]} 50%, ${colors[1]} 50%, ${colors[1]} 100%)`;
  }
  if (colors.length === 3) {
    return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[0]} 33.3%, ${colors[1]} 33.3%, ${colors[1]} 66.6%, ${colors[2]} 66.6%, ${colors[2]} 100%)`;
  }
  return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[0]} 25%, ${colors[1]} 25%, ${colors[1]} 50%, ${colors[2]} 50%, ${colors[2]} 75%, ${colors[3]} 75%, ${colors[3]} 100%)`;
}

export function hexToSoftTint(hex: string, alpha = 0.14): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(59, 130, 246, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function makeDraftCellKey(memberId: string, dateKey: string): string {
  return `${memberId}::${dateKey}`;
}

export function getSavedCellPrimaryLayerId(
  schedules: ScheduleItem[],
  memberId: string,
  dateKey: string
): string | null {
  const found = schedules.find(
    (s) => s.memberId === memberId && isScheduleActiveOnDate(s, dateKey)
  );
  return found ? found.layerId : null;
}

/**
 * 주간 임시 선택(draftMap)을 기존 schedules 배열에 일괄 반영합니다.
 * 연속 일정(endDate) 중 특정 요일만 변경해도 앞·뒤 날짜는 보존되도록 분할 처리합니다.
 */
export function applyDraftStatusMapToSchedules(params: {
  schedules: ScheduleItem[];
  draftMap: Record<string, string | null>;
  layers: ScheduleLayer[];
  actorId: string;
}): ScheduleItem[] {
  const { schedules, draftMap, layers, actorId } = params;
  const entries = Object.entries(draftMap);
  if (entries.length === 0) return schedules;

  const layerMap = new Map(layers.map((l) => [l.id, l]));
  let working = [...schedules];

  for (const [cellKey, targetLayerId] of entries) {
    const sepIdx = cellKey.indexOf('::');
    if (sepIdx === -1) continue;
    const memberId = cellKey.slice(0, sepIdx);
    const targetDate = cellKey.slice(sepIdx + 2);

    const nextWorking: ScheduleItem[] = [];

    for (const item of working) {
      if (item.memberId !== memberId || !isScheduleActiveOnDate(item, targetDate)) {
        nextWorking.push(item);
        continue;
      }

      // 연속 일정 분할 보존
      if (item.endDate && item.endDate > item.date) {
        if (item.date < targetDate) {
          const prevDay = addDays(targetDate, -1);
          nextWorking.push({
            ...item,
            id: `${item.id}-L-${targetDate}`,
            endDate: prevDay > item.date ? prevDay : undefined,
          });
        }
        if (item.endDate > targetDate) {
          const nextDay = addDays(targetDate, 1);
          nextWorking.push({
            ...item,
            id: `${item.id}-R-${targetDate}`,
            date: nextDay,
            endDate: item.endDate > nextDay ? item.endDate : undefined,
          });
        }
      }
      // 단일 일자 항목은 제거 후 아래에서 새 상태로 교체
    }

    if (targetLayerId !== null) {
      const layer = layerMap.get(targetLayerId);
      nextWorking.push({
        id: `sch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        memberId,
        date: targetDate,
        layerId: targetLayerId,
        title: layer?.name ?? '일정',
        createdBy: actorId,
      });
    }

    working = nextWorking;
  }

  return working;
}

/**
 * 지정된 기간 [startDate .. endDate]의 기존 일정을 정리(겹치는 앞·뒤 구간은 분할 보존)합니다.
 */
function subtractDateIntervalFromSchedules(params: {
  schedules: ScheduleItem[];
  startDate: string;
  endDate: string;
  targetMemberId: string | 'ALL';
}): ScheduleItem[] {
  const { schedules, startDate, endDate, targetMemberId } = params;
  const result: ScheduleItem[] = [];

  for (const item of schedules) {
    const matchesTarget =
      targetMemberId === 'ALL' || item.memberId === targetMemberId;
    if (!matchesTarget) {
      result.push(item);
      continue;
    }

    const itemEnd = item.endDate && item.endDate >= item.date ? item.endDate : item.date;
    // 구간이 전혀 겹치지 않으면 그대로 유지
    if (itemEnd < startDate || item.date > endDate) {
      result.push(item);
      continue;
    }

    // 시작일 이전 구간 분할 보존
    if (item.date < startDate) {
      const leftEnd = addDays(startDate, -1);
      result.push({
        ...item,
        id: `${item.id}-pre-${startDate}`,
        endDate: leftEnd > item.date ? leftEnd : undefined,
      });
    }

    // 종료일 이후 구간 분할 보존
    if (itemEnd > endDate) {
      const rightStart = addDays(endDate, 1);
      result.push({
        ...item,
        id: `${item.id}-post-${endDate}`,
        date: rightStart,
        endDate: itemEnd > rightStart ? itemEnd : undefined,
      });
    }
  }

  return result;
}

/**
 * 장기파견·연속휴가 등 기간 지정 일정을 추가(또는 비움)합니다.
 */
export function applyPeriodRangeToSchedules(params: {
  schedules: ScheduleItem[];
  memberId: string;
  startDate: string;
  endDate: string;
  layerId: string | null;
  layers: ScheduleLayer[];
  actorId: string;
}): ScheduleItem[] {
  const { schedules, memberId, startDate, endDate, layerId, layers, actorId } = params;
  const cleaned = subtractDateIntervalFromSchedules({
    schedules,
    startDate,
    endDate,
    targetMemberId: memberId,
  });

  if (layerId === null) {
    return cleaned;
  }

  const layer = layers.find((l) => l.id === layerId);
  return [
    ...cleaned,
    {
      id: `sch-period-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      memberId,
      date: startDate,
      endDate: endDate > startDate ? endDate : undefined,
      layerId,
      title: layer?.name ?? '파견',
      createdBy: actorId,
    },
  ];
}

/**
 * 현재 보고 있는 이번 주(weekStartKey ~ weekEndKey)의 본인 또는 전 인원 일정을 초기화합니다.
 */
export function resetWeekSchedules(params: {
  schedules: ScheduleItem[];
  weekStartKey: string;
  weekEndKey: string;
  targetMemberId: string | 'ALL';
}): ScheduleItem[] {
  return subtractDateIntervalFromSchedules({
    schedules: params.schedules,
    startDate: params.weekStartKey,
    endDate: params.weekEndKey,
    targetMemberId: params.targetMemberId,
  });
}


