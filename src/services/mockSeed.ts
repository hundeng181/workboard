import {
  COMMON_ROW_ID,
  type BoardDatabaseSnapshot,
  type Member,
  type PollItem,
  type PollTemplate,
  type ScheduleItem,
  type ScheduleLayer,
} from '../types/board';
import { addDays, formatDateKey, getTodayDateKey, getWeekStart } from '../utils/dateUtils';

export function createInitialSeedSnapshot(): BoardDatabaseSnapshot {
  const todayKey = getTodayDateKey();
  const monDate = getWeekStart(todayKey, 1);
  const monKey = formatDateKey(monDate);
  const tueKey = addDays(monKey, 1);
  const wedKey = addDays(monKey, 2);
  const thuKey = addDays(monKey, 3);
  const friKey = addDays(monKey, 4);
  const satKey = addDays(monKey, 5);
  const sunKey = addDays(monKey, 6);

  const members: Member[] = [
    {
      id: 'm-1',
      email: 'minjun@example.com',
      name: '김민준',
      subLabel: '리드',
      role: 'owner',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 'm-2',
      email: 'seoyeon@example.com',
      name: '이서연',
      subLabel: '운영',
      role: 'sub_admin',
      permissions: {
        canEditSchedules: true,
        canManagePolls: true,
        canExportReports: true,
        canSendReminders: true,
      },
      sortOrder: 2,
      isActive: true,
    },
    {
      id: 'm-3',
      email: 'jihoon@example.com',
      name: '박지훈',
      subLabel: '기획',
      role: 'sub_admin',
      permissions: {
        canEditSchedules: true,
        canManagePolls: true,
        canExportReports: true,
        canSendReminders: false,
      },
      sortOrder: 3,
      isActive: true,
    },
    {
      id: 'm-4',
      email: 'subin@example.com',
      name: '최수빈',
      subLabel: '디자인',
      role: 'member',
      sortOrder: 4,
      isActive: true,
    },
    {
      id: 'm-5',
      email: 'doyun@example.com',
      name: '정도윤',
      subLabel: '개발',
      role: 'member',
      sortOrder: 5,
      isActive: true,
    },
    {
      id: 'm-6',
      email: 'haeun@example.com',
      name: '강하은',
      subLabel: '개발',
      role: 'member',
      sortOrder: 6,
      isActive: true,
    },
    {
      id: 'm-7',
      email: 'hyunwoo@example.com',
      name: '조현우',
      subLabel: '마케팅',
      role: 'member',
      sortOrder: 7,
      isActive: true,
    },
    {
      id: 'm-8',
      email: 'seoa@example.com',
      name: '윤서아',
      subLabel: '데이터',
      role: 'member',
      sortOrder: 8,
      isActive: true,
    },
  ];

  const layers: ScheduleLayer[] = [
    {
      id: 'layer-off',
      name: '휴가',
      colorHex: '#3f9b6e',
      description: '연차, 반차, 휴무',
      countsAsAbsence: true,
      sortOrder: 1,
    },
    {
      id: 'layer-shift',
      name: '근무',
      colorHex: '#487aa1',
      description: '교대근무, 재택, 당번',
      countsAsAbsence: false,
      sortOrder: 2,
    },
    {
      id: 'layer-out',
      name: '외근',
      colorHex: '#cc862c',
      description: '외부 미팅, 출장, 교육',
      countsAsAbsence: true,
      sortOrder: 3,
    },
    {
      id: 'layer-event',
      name: '중요',
      colorHex: '#c6554b',
      description: '전체 회의, 마감, 팀 일정',
      countsAsAbsence: false,
      isCommonDefault: true,
      sortOrder: 4,
    },
  ];

  const schedules: ScheduleItem[] = [
    // 공통 일정
    {
      id: 'sch-c1',
      memberId: COMMON_ROW_ID,
      date: wedKey,
      layerId: 'layer-event',
      title: '주간 정기 싱크',
      timeNote: '15:00~16:00',
      createdBy: 'm-1',
    },
    {
      id: 'sch-c2',
      memberId: COMMON_ROW_ID,
      date: friKey,
      layerId: 'layer-event',
      title: '팀 런치 미팅',
      timeNote: '12:00',
      createdBy: 'm-2',
    },

    // 개인별 컬러 일정
    {
      id: 'sch-1',
      memberId: 'm-1',
      date: tueKey,
      layerId: 'layer-out',
      title: '파트너사 미팅',
      timeNote: '14:00~16:00',
      isAbsenceOverride: false,
      createdBy: 'm-1',
    },
    {
      id: 'sch-2',
      memberId: 'm-2',
      date: thuKey,
      layerId: 'layer-off',
      title: '오후 반차',
      timeNote: '14:00~',
      isAbsenceOverride: true,
      createdBy: 'm-2',
    },
    {
      id: 'sch-3',
      memberId: 'm-3',
      date: friKey,
      layerId: 'layer-shift',
      title: '재택근무',
      isAbsenceOverride: false,
      createdBy: 'm-2',
    },
    {
      id: 'sch-4',
      memberId: 'm-4',
      date: monKey,
      endDate: wedKey,
      layerId: 'layer-off',
      title: '개인 연차',
      timeNote: '3일 휴가',
      createdBy: 'm-1',
    },
    {
      id: 'sch-5',
      memberId: 'm-5',
      date: todayKey,
      layerId: 'layer-out',
      title: '외부 세미나 참석',
      timeNote: '10:00~17:00',
      isAbsenceOverride: true,
      createdBy: 'm-2',
    },
    {
      id: 'sch-6',
      memberId: 'm-6',
      date: satKey,
      layerId: 'layer-shift',
      title: '주말 모니터링 당번',
      isAbsenceOverride: false,
      createdBy: 'm-2',
    },
    {
      id: 'sch-7',
      memberId: 'm-7',
      date: wedKey,
      layerId: 'layer-shift',
      title: '오전 재택',
      timeNote: '09:00~13:00',
      isAbsenceOverride: false,
      createdBy: 'm-7',
    },
    {
      id: 'sch-7b',
      memberId: 'm-7',
      date: wedKey,
      layerId: 'layer-out',
      title: '오후 클라이언트 방문',
      timeNote: '14:30~17:30',
      isAbsenceOverride: false,
      createdBy: 'm-7',
    },
    {
      id: 'sch-8',
      memberId: 'm-7',
      date: todayKey,
      layerId: 'layer-off',
      title: '연차 휴무',
      isAbsenceOverride: true,
      createdBy: 'm-1',
    },
    {
      id: 'sch-9',
      memberId: 'm-8',
      date: thuKey,
      endDate: friKey,
      layerId: 'layer-out',
      title: '컨퍼런스 출장',
      timeNote: '목~금 전일',
      isAbsenceOverride: true,
      createdBy: 'm-1',
    },
    {
      id: 'sch-10',
      memberId: 'm-6',
      date: sunKey,
      layerId: 'layer-off',
      title: '대체 휴무',
      isAbsenceOverride: true,
      createdBy: 'm-2',
    },
  ];

  const now = Date.now();
  const twoHoursLater = new Date(now + 2 * 3600 * 1000).toISOString();
  const tomorrowNoon = new Date(now + 20 * 3600 * 1000).toISOString();
  const threeDaysAgo = new Date(now - 72 * 3600 * 1000).toISOString();

  const polls: PollItem[] = [
    {
      id: 'poll-1',
      title: '주간 공지 확인 및 자료 업데이트 체크',
      description: '확인 완료 후 상태를 전환해 주세요.',
      format: 'check',
      deadline: twoHoursLater,
      autoRemind30Min: true,
      isArchived: false,
      createdAt: new Date(now - 3 * 3600 * 1000).toISOString(),
      createdBy: 'm-1',
      responses: {
        'm-1': { memberId: 'm-1', status: 'done', updatedAt: new Date().toISOString() },
        'm-2': { memberId: 'm-2', status: 'done', updatedAt: new Date().toISOString() },
        'm-3': { memberId: 'm-3', status: 'done', updatedAt: new Date().toISOString() },
        'm-4': { memberId: 'm-4', status: 'exempt', updatedAt: new Date().toISOString() },
        'm-5': { memberId: 'm-5', status: 'done', updatedAt: new Date().toISOString() },
        'm-6': { memberId: 'm-6', status: 'unchecked', updatedAt: new Date().toISOString() },
        'm-7': { memberId: 'm-7', status: 'exempt', updatedAt: new Date().toISOString() },
        'm-8': { memberId: 'm-8', status: 'unchecked', updatedAt: new Date().toISOString() },
      },
    },
    {
      id: 'poll-2',
      title: '금요일 점심 메뉴 취합 & 더치페이 정산',
      description: '메뉴 입력 후 정산 계좌 송금 시 입금 완료를 체크해 주세요.',
      format: 'input_settlement',
      deadline: tomorrowNoon,
      requireSettlement: true,
      accountInfo: '카카오뱅크 3333-09-1234567 (이서연) · 1인 11,000원',
      inputPlaceholder: '메뉴 입력 (예: 연어포케, 우삼겹덮밥)',
      autoRemind30Min: true,
      isArchived: false,
      createdAt: new Date(now - 5 * 3600 * 1000).toISOString(),
      createdBy: 'm-2',
      responses: {
        'm-1': {
          memberId: 'm-1',
          status: 'done',
          textValue: '연어포케',
          isPaid: true,
          updatedAt: new Date().toISOString(),
        },
        'm-2': {
          memberId: 'm-2',
          status: 'done',
          textValue: '우삼겹덮밥',
          isPaid: true,
          updatedAt: new Date().toISOString(),
        },
        'm-3': {
          memberId: 'm-3',
          status: 'done',
          textValue: '아보카도샐러드',
          isPaid: false,
          updatedAt: new Date().toISOString(),
        },
        'm-4': {
          memberId: 'm-4',
          status: 'done',
          textValue: '닭가슴살볼',
          isPaid: true,
          updatedAt: new Date().toISOString(),
        },
        'm-5': {
          memberId: 'm-5',
          status: 'unchecked',
          textValue: '',
          isPaid: false,
          updatedAt: new Date().toISOString(),
        },
        'm-6': {
          memberId: 'm-6',
          status: 'unchecked',
          textValue: '',
          isPaid: false,
          updatedAt: new Date().toISOString(),
        },
        'm-7': {
          memberId: 'm-7',
          status: 'exempt',
          textValue: '',
          isPaid: false,
          updatedAt: new Date().toISOString(),
        },
        'm-8': {
          memberId: 'm-8',
          status: 'exempt',
          textValue: '',
          isPaid: false,
          updatedAt: new Date().toISOString(),
        },
      },
    },
    {
      id: 'poll-archived-1',
      title: '지난주 워크숍 참석 여부 확인',
      description: '전원 응답 완료되어 보관 처리됨',
      format: 'check',
      deadline: threeDaysAgo,
      autoRemind30Min: false,
      isArchived: true,
      createdAt: threeDaysAgo,
      createdBy: 'm-1',
      responses: Object.fromEntries(
        members.map((m) => [
          m.id,
          { memberId: m.id, status: 'done' as const, updatedAt: threeDaysAgo },
        ])
      ),
    },
  ];

  const templates: PollTemplate[] = [
    {
      id: 'tpl-1',
      name: '공지 확인 체크',
      title: '주간 공지사항 확인 체크',
      description: '내용 숙지 후 원클릭 완료 체크 바랍니다.',
      format: 'check',
      defaultHoursUntilDeadline: 4,
      autoRemind30Min: true,
    },
    {
      id: 'tpl-2',
      name: '점심 메뉴 & 정산',
      title: '점심 단체 주문 메뉴 & 정산',
      description: '희망 메뉴 한 줄 입력 및 입금 완료 체크',
      format: 'input_settlement',
      requireSettlement: true,
      accountInfo: '카카오뱅크 3333-09-1234567 (이서연)',
      inputPlaceholder: '희망 메뉴 입력',
      defaultHoursUntilDeadline: 3,
      autoRemind30Min: true,
    },
    {
      id: 'tpl-3',
      name: '일정 참석 조사',
      title: '팀 행사 참석 여부 체크',
      description: '참석 시 완료, 불참 시 해당없음 선택',
      format: 'check',
      defaultHoursUntilDeadline: 24,
      autoRemind30Min: false,
    },
  ];

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: {
      boardName: '워크보드',
      weekStartsOn: 1,
      showCommonRow: true,
      boardWebUrl:
        typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : 'https://hundeng181.github.io/workboard/',
      kakaoTargetRoom: '팀 공지방',
    },
    members,
    layers,
    schedules,
    polls,
    templates,
    reminderQueue: [],
    botHeartbeat: {
      lastPing: new Date(now - 80 * 1000).toISOString(),
      deviceName: '알림봇-디바이스-01',
      targetRoom: '팀 공지방',
      pollIntervalSec: 180,
    },
  };
}
