export type UserRole = 'owner' | 'sub_admin' | 'member';
export type ThemeMode = 'light' | 'dark';
export type AppTab =
  | 'schedule'
  | 'polls'
  | 'places'
  | 'games'
  | 'calculator'
  | 'settings';

export interface SubAdminPermissions {
  canEditSchedules: boolean;
  canManagePolls: boolean;
  canExportReports: boolean;
  canSendReminders: boolean;
}

export interface Member {
  id: string;
  email: string;
  googleUid?: string;   // Google OAuth 인증 고유 UID (본인 계정 영구 매칭용)
  name: string;         // 표시 이름 (예: 김민준)
  subLabel?: string;    // 선택 보조 태그 (예: 디자인, 개발, 운영 - 메인 화면에서는 이름만 깔끔히 표시)
  role: UserRole;
  permissions?: SubAdminPermissions;
  sortOrder: number;
  isActive: boolean;
}

export interface ScheduleLayer {
  id: string;
  name: string;             // 예: 휴가, 근무, 외근, 미팅
  colorHex: string;         // 네모칸 색상 (예: #10b981)
  description: string;      // 상세 설명 (예: 연차, 반차, 휴무)
  countsAsAbsence: boolean; // 가용 인원 집계 시 부재(제외) 처리 여부
  isCommonDefault?: boolean;
  sortOrder: number;
}

export const COMMON_ROW_ID = 'TEAM_COMMON';

export interface ScheduleItem {
  id: string;
  memberId: string;     // 멤버 ID 또는 'TEAM_COMMON' (공통 행)
  date: string;         // 'YYYY-MM-DD'
  endDate?: string;     // 연속 일정 종료일 (선택)
  layerId: string;      // ScheduleLayer.id (네모칸 색상 결정)
  title: string;        // 팝업/공유 시 표시될 일정 메모 (비워두면 카테고리명 자동 사용)
  timeNote?: string;    // 시간/장소 메모 (예: 14:00~16:00)
  isAbsenceOverride?: boolean;
  createdBy: string;
}

export type PollFormat = 'check' | 'input_settlement';
export type PollCategory =
  | 'summary' // 종합
  | 'vote'    // 투표
  | 'dutch'   // N빵
  | 'notice'  // 레거시 호환 (-> 종합)
  | 'attend'  // 레거시 호환 (-> 투표)
  | 'collect'; // 레거시 호환 (-> 종합)
export type CheckState = 'unchecked' | 'done' | 'exempt';

export interface PollResponse {
  memberId: string;
  status: CheckState;   // 미참여(unchecked) | 완료(done) | 제외(exempt)
  textValue?: string;   // 투표 선택지 응답 또는 메모
  isPaid?: boolean;
  updatedAt: string;
}

export interface PollItem {
  id: string;
  category?: PollCategory;
  title: string;
  description?: string; // 무슨 종합이고 어떻게 참여하는지 상세 안내
  voteOptions?: string[]; // '투표' 프리셋 선택지 목록 (선택)
  format: PollFormat;
  deadline: string;
  requireSettlement?: boolean;
  accountInfo?: string;
  inputPlaceholder?: string;
  autoRemind30Min: boolean;
  autoRemindQueued?: boolean;
  isArchived: boolean;
  createdAt: string;
  createdBy: string;
  responses: Record<string, PollResponse>;
}

export interface PollTemplate {
  id: string;
  category?: PollCategory;
  name: string;
  title: string;
  description?: string;
  voteOptions?: string[];
  format: PollFormat;
  requireSettlement?: boolean;
  accountInfo?: string;
  inputPlaceholder?: string;
  defaultHoursUntilDeadline: number;
  autoRemind30Min: boolean;
}

export type ReminderQueueStatus = 'pending' | 'sent' | 'failed';

export interface ReminderQueueItem {
  id: string;
  pollId: string;
  pollTitle: string;
  targetRoom: string;
  incompleteNames: string[];
  message: string;
  triggerType: 'manual' | 'auto_30min';
  status: ReminderQueueStatus;
  createdAt: string;
  sentAt?: string;
}

export interface BotHeartbeat {
  lastPing: string | null;
  deviceName: string;
  targetRoom: string;
  pollIntervalSec: number;
}

export type PlaceCategory =
  | '한식'
  | '중식'
  | '일식'
  | '양식'
  | '고기·회식'
  | '분식·간편'
  | '카페·디저트'
  | '기타';

export interface PlaceItem {
  id: string;
  name: string;             // 맛집 상호명
  category: PlaceCategory;  // 음식 분류
  featureNote: string;      // 간단한 특징 (대표 메뉴, 주차, 웨이팅 팁 등)
  lat: number;
  lng: number;
  addressHint?: string;     // 동네/역/위치 메모 (선택)
  naverMapUrl?: string;     // 네이버 지도 공유 링크 (선택)
  createdBy: string;        // 마킹한 멤버 ID
  createdByName: string;    // 마킹한 멤버 이름 (마커·카드에 항상 표시)
  likes?: string[];         // 추천·공감 누른 멤버 ID 목록
  createdAt: string;
}

export interface BoardSettings {
  boardName: string;        // 예: 워크보드
  weekStartsOn: 0 | 1;      // 1 = 월요일 시작, 0 = 일요일 시작
  showCommonRow: boolean;   // 상단 '공통' 행 표시 여부
  boardWebUrl: string;
  kakaoTargetRoom: string;  // 예: 팀 공지방
  naverMapClientId?: string; // 네이버 클라우드 Maps Web Dynamic Map Client ID (ncpKeyId)
  mapDefaultCenter?: { lat: number; lng: number; zoom?: number };
}

export interface GameConfig {
  participantIds: string[];
  maxParticipants: number;
  weights: Record<string, number>;
  winnerCount: number;
}

export interface BoardDatabaseSnapshot {
  version: number;
  exportedAt: string;
  settings: BoardSettings;
  members: Member[];
  layers: ScheduleLayer[];
  schedules: ScheduleItem[];
  polls: PollItem[];
  templates: PollTemplate[];
  reminderQueue: ReminderQueueItem[];
  botHeartbeat: BotHeartbeat;
  gameConfig?: GameConfig;
  places?: PlaceItem[];
}
