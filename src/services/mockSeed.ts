import {
  COMMON_ROW_ID,
  type BoardDatabaseSnapshot,
  type Member,
  type PlaceItem,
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
      description: '연차, 휴가',
      countsAsAbsence: true,
      sortOrder: 1,
    },
    {
      id: 'layer-half',
      name: '반차',
      colorHex: '#8aa84e',
      description: '오전·오후 반차',
      countsAsAbsence: false,
      sortOrder: 2,
    },
    {
      id: 'layer-remote',
      name: '재택',
      colorHex: '#487aa1',
      description: '재택·원격 근무',
      countsAsAbsence: false,
      sortOrder: 3,
    },
    {
      id: 'layer-out',
      name: '외근',
      colorHex: '#cc862c',
      description: '외근, 미팅',
      countsAsAbsence: true,
      sortOrder: 4,
    },
    {
      id: 'layer-dispatch',
      name: '파견',
      colorHex: '#3d8b8a',
      description: '장기파견, 출장, 교육',
      countsAsAbsence: true,
      sortOrder: 5,
    },
    {
      id: 'layer-event',
      name: '중요',
      colorHex: '#c6554b',
      description: '주요 일정, 마감, 당번',
      countsAsAbsence: false,
      isCommonDefault: true,
      sortOrder: 6,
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
      layerId: 'layer-half',
      title: '반차',
      isAbsenceOverride: false,
      createdBy: 'm-2',
    },
    {
      id: 'sch-3',
      memberId: 'm-3',
      date: friKey,
      layerId: 'layer-remote',
      title: '재택',
      isAbsenceOverride: false,
      createdBy: 'm-2',
    },
    {
      id: 'sch-4',
      memberId: 'm-4',
      date: monKey,
      endDate: wedKey,
      layerId: 'layer-off',
      title: '휴가',
      createdBy: 'm-1',
    },
    {
      id: 'sch-5',
      memberId: 'm-5',
      date: todayKey,
      layerId: 'layer-out',
      title: '외근',
      isAbsenceOverride: true,
      createdBy: 'm-2',
    },
    {
      id: 'sch-6',
      memberId: 'm-6',
      date: satKey,
      layerId: 'layer-remote',
      title: '재택',
      isAbsenceOverride: false,
      createdBy: 'm-2',
    },
    {
      id: 'sch-7',
      memberId: 'm-7',
      date: wedKey,
      layerId: 'layer-remote',
      title: '재택',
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
  const isoAtHours = (deltaHours: number) =>
    new Date(now + deltaHours * 3600 * 1000).toISOString();

  const polls: PollItem[] = [
    {
      id: 'poll-summary',
      category: 'summary',
      title: '이번 주 보안·시설 점검 확인',
      description:
        '자리 멀티탭·창문 잠금 및 주간 전달사항을 확인한 뒤 하단 [참여완료] 배지를 눌러 완료해 주세요. 휴가·파견자는 [제외]를 선택해 주세요.',
      format: 'check',
      deadline: isoAtHours(2.5),
      requireSettlement: false,
      autoRemind30Min: true,
      isArchived: false,
      createdAt: isoAtHours(-6),
      createdBy: 'm-1',
      responses: {
        'm-1': { memberId: 'm-1', status: 'done', updatedAt: isoAtHours(-5) },
        'm-2': { memberId: 'm-2', status: 'done', updatedAt: isoAtHours(-5) },
        'm-3': { memberId: 'm-3', status: 'done', updatedAt: isoAtHours(-4) },
        'm-4': { memberId: 'm-4', status: 'done', updatedAt: isoAtHours(-4) },
        'm-5': { memberId: 'm-5', status: 'done', updatedAt: isoAtHours(-3) },
        'm-6': { memberId: 'm-6', status: 'unchecked', updatedAt: isoAtHours(-6) },
        'm-7': { memberId: 'm-7', status: 'done', updatedAt: isoAtHours(-2) },
        'm-8': { memberId: 'm-8', status: 'unchecked', updatedAt: isoAtHours(-6) },
      },
    },
    {
      id: 'poll-dutch',
      category: 'dutch',
      title: '금요일 점심 단체주문 N빵 정산',
      description:
        '점심 단체주문 1인당 11,000원입니다. 하단 [계좌] 버튼을 눌러 계좌번호를 복사해 입금한 뒤 [참여완료]로 변경해 주세요.',
      format: 'input_settlement',
      deadline: isoAtHours(18),
      requireSettlement: true,
      accountInfo: '카카오뱅크 3333-09-1234567 (이서연) · 1인 11,000원',
      autoRemind30Min: true,
      isArchived: false,
      createdAt: isoAtHours(-0.4),
      createdBy: 'm-2',
      responses: {
        'm-1': { memberId: 'm-1', status: 'unchecked', isPaid: false, updatedAt: isoAtHours(-0.4) },
        'm-2': { memberId: 'm-2', status: 'done', isPaid: true, updatedAt: isoAtHours(-0.3) },
        'm-3': { memberId: 'm-3', status: 'done', isPaid: true, updatedAt: isoAtHours(-0.2) },
        'm-4': { memberId: 'm-4', status: 'done', isPaid: true, updatedAt: isoAtHours(-0.2) },
        'm-5': { memberId: 'm-5', status: 'unchecked', isPaid: false, updatedAt: isoAtHours(-0.4) },
        'm-6': { memberId: 'm-6', status: 'done', isPaid: true, updatedAt: isoAtHours(-0.1) },
        'm-7': { memberId: 'm-7', status: 'unchecked', isPaid: false, updatedAt: isoAtHours(-0.4) },
        'm-8': { memberId: 'm-8', status: 'unchecked', isPaid: false, updatedAt: isoAtHours(-0.4) },
      },
    },
    {
      id: 'poll-vote',
      category: 'vote',
      title: '월말 팀 저녁 모임 참석 투표',
      description:
        '월말 팀 저녁 식사 참석 여부와 선호 메뉴를 아래 투표 버튼에서 선택해 주세요. 항목을 누르면 자동으로 완료 처리됩니다.',
      voteOptions: ['참석 (고기·회식)', '참석 (한식·일식)', '불참'],
      format: 'check',
      deadline: isoAtHours(44),
      requireSettlement: false,
      autoRemind30Min: true,
      isArchived: false,
      createdAt: isoAtHours(-12),
      createdBy: 'm-1',
      responses: {
        'm-1': { memberId: 'm-1', status: 'done', textValue: '참석 (고기·회식)', updatedAt: isoAtHours(-10) },
        'm-2': { memberId: 'm-2', status: 'done', textValue: '참석 (고기·회식)', updatedAt: isoAtHours(-9) },
        'm-3': { memberId: 'm-3', status: 'done', textValue: '참석 (한식·일식)', updatedAt: isoAtHours(-8) },
        'm-4': { memberId: 'm-4', status: 'unchecked', updatedAt: isoAtHours(-12) },
        'm-5': { memberId: 'm-5', status: 'done', textValue: '참석 (고기·회식)', updatedAt: isoAtHours(-7) },
        'm-6': { memberId: 'm-6', status: 'unchecked', updatedAt: isoAtHours(-12) },
        'm-7': { memberId: 'm-7', status: 'exempt', updatedAt: isoAtHours(-6) },
        'm-8': { memberId: 'm-8', status: 'done', textValue: '불참', updatedAt: isoAtHours(-5) },
      },
    },
  ];

  const templates: PollTemplate[] = [
    {
      id: 'tpl-summary',
      category: 'summary',
      name: '종합',
      title: '주간 공지 및 확인 종합',
      description:
        '전달된 내용을 확인하거나 항목을 수행한 뒤 하단 [참여완료] 배지를 눌러 완료 표시해 주세요.',
      format: 'check',
      defaultHoursUntilDeadline: 6,
      autoRemind30Min: true,
    },
    {
      id: 'tpl-vote',
      category: 'vote',
      name: '투표',
      title: '일정·메뉴 의사결정 투표',
      description:
        '우측 선택지 중 본인의 의견을 눌러 투표해 주세요. 선택 시 자동으로 완료 반영됩니다.',
      voteOptions: ['찬성 / 참석', '반대 / 불참'],
      format: 'check',
      defaultHoursUntilDeadline: 24,
      autoRemind30Min: false,
    },
    {
      id: 'tpl-dutch',
      category: 'dutch',
      name: 'N빵',
      title: '단체 주문·모임 N빵 정산',
      description:
        '[계좌] 버튼으로 정산 계좌를 복사해 1인 금액을 송금한 뒤 [참여완료]를 눌러주세요.',
      format: 'input_settlement',
      requireSettlement: true,
      accountInfo: '카카오뱅크 3333-09-1234567 (이서연)',
      defaultHoursUntilDeadline: 12,
      autoRemind30Min: true,
    },
  ];

  const places: PlaceItem[] = [
    {
      id: 'place-seed-1',
      name: '을지로 골목곰탕',
      category: '한식',
      featureNote: '국물이 깔끔해서 점심 해장 최고 · 11시 40분 전 방문 추천',
      lat: 37.5663,
      lng: 126.9912,
      addressHint: '을지로3가역 도보 3분',
      createdBy: 'm-1',
      createdByName: '김민준',
      likes: ['m-1', 'm-2', 'm-5'],
      createdAt: isoAtHours(-30),
    },
    {
      id: 'place-seed-2',
      name: '시청 로스터리 라운지',
      category: '카페·디저트',
      featureNote: '드립커피 가성비 좋고 좌석 넓어서 팀 티타임하기 좋음',
      lat: 37.5655,
      lng: 126.9784,
      addressHint: '시청역 인근',
      createdBy: 'm-2',
      createdByName: '이서연',
      likes: ['m-2', 'm-4'],
      createdAt: isoAtHours(-14),
    },
  ];

  return {
    version: 8,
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
    gameConfig: {
      participantIds: members.map((m) => m.id),
      maxParticipants: members.length,
      weights: Object.fromEntries(members.map((m) => [m.id, 10])),
      winnerCount: 1,
    },
    places,
  };
}
