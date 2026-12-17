import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  MoreVertical,
  Plus,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import type {
  Member,
  PollItem,
  PollResponse,
  PollTemplate,
} from '../../types/board';
import { evaluatePollCompletion } from '../../services/botService';

export type PollSortMode = 'deadline_asc' | 'created_desc' | 'my_included';
export type CanonicalPollPreset = 'summary' | 'vote' | 'dutch';

interface PresetMeta {
  label: string;
  headerClass: string;
  defaultGuide: string;
}

const PRESET_META: Record<CanonicalPollPreset, PresetMeta> = {
  summary: {
    label: '종합',
    headerClass: 'poll-preset-header--summary',
    defaultGuide:
      '안내된 공지 내용을 확인하거나 해당 항목을 수행한 뒤 하단 [미참여] 배지를 눌러 완료로 변경해 주세요. 대상이 아니면 [제외]를 눌러주세요.',
  },
  vote: {
    label: '투표',
    headerClass: 'poll-preset-header--vote',
    defaultGuide:
      '아래 투표 선택지 중 본인의 의견을 누르면 자동으로 완료 처리됩니다. 대상이 아니면 [제외]를 눌러주세요.',
  },
  dutch: {
    label: 'N빵',
    headerClass: 'poll-preset-header--dutch',
    defaultGuide:
      '정산 계좌를 복사해 1인 금액을 송금한 뒤 하단 [미참여] 배지를 눌러 완료로 변경해 주세요.',
  },
};

export function resolvePollPreset(poll: PollItem): CanonicalPollPreset {
  if (poll.category === 'dutch') return 'dutch';
  if (poll.category === 'vote' || poll.category === 'attend') return 'vote';
  if (
    poll.category === 'summary' ||
    poll.category === 'notice' ||
    poll.category === 'collect'
  ) {
    return 'summary';
  }
  if (poll.requireSettlement) return 'dutch';
  return 'summary';
}

function formatDeadlineDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '기한 미정';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}.${dd} ${hh}:${min}`;
}

function computeRemainingTimeInfo(
  deadlineIso: string,
  nowMs: number
): {
  label: string;
  tone: 'normal' | 'urgent' | 'expired';
} {
  const targetMs = new Date(deadlineIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { label: '기한 미정', tone: 'normal' };
  }

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { label: '마감됨 (기한 종료)', tone: 'expired' };
  }

  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days >= 1) {
    return {
      label: hours > 0 ? `${days}일 ${hours}시간 남음` : `${days}일 남음`,
      tone: 'normal',
    };
  }

  if (hours >= 1) {
    return {
      label: `${hours}시간 ${mins}분 남음`,
      tone: hours < 3 ? 'urgent' : 'normal',
    };
  }

  return {
    label: `${mins}분 남음 (마감 임박)`,
    tone: 'urgent',
  };
}

interface PollsSidebarProps {
  polls: PollItem[];
  templates: PollTemplate[];
  members: Member[];
  currentUser: Member;
  canManagePolls: boolean;
  canSendReminders: boolean;
  onOpenCreateModal: (template?: PollTemplate) => void;
  onOpenEditModal: (poll: PollItem) => void;
  onUpdateResponse: (
    pollId: string,
    memberId: string,
    next: Partial<PollResponse>
  ) => void;
  onTriggerKakaoReminder: (poll: PollItem) => void;
  onDeletePoll: (pollId: string) => void;
  onNotify: (msg: string) => void;
}

export const PollsSidebar: React.FC<PollsSidebarProps> = ({
  polls,
  members,
  currentUser,
  canManagePolls,
  onOpenCreateModal,
  onOpenEditModal,
  onUpdateResponse,
  onTriggerKakaoReminder,
  onDeletePoll,
  onNotify,
}) => {
  const [sortMode, setSortMode] = useState<PollSortMode>('deadline_asc');
  const [openMenuPollId, setOpenMenuPollId] = useState<string | null>(null);
  const [expandedPollIds, setExpandedPollIds] = useState<Set<string>>(
    () => new Set()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const listRef = useRef<HTMLDivElement | null>(null);

  // 남은 시간 실시간 갱신 (30초 간격)
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // 바깥 클릭 시 열려있는 세로점 3개(⋮) 메뉴 닫기
  useEffect(() => {
    if (!openMenuPollId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-kebab-root="true"]')) return;
      setOpenMenuPollId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenuPollId]);

  const toggleExpandPoll = (pollId: string) => {
    setNowMs(Date.now());
    setExpandedPollIds((prev) => {
      const next = new Set(prev);
      if (next.has(pollId)) {
        next.delete(pollId);
      } else {
        next.add(pollId);
      }
      return next;
    });
  };

  const sortedPolls = useMemo(() => {
    const activeList = polls.filter((p) => !p.isArchived);

    return activeList.slice().sort((a, b) => {
      if (sortMode === 'deadline_asc') {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortMode === 'created_desc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }

      // 본인 포함순 ('my_included'): 미참여 -> 완료 -> 제외됨 순
      const myA = a.responses[currentUser.id]?.status ?? 'unchecked';
      const myB = b.responses[currentUser.id]?.status ?? 'unchecked';
      const rankOf = (st: string) =>
        st === 'unchecked' ? 0 : st === 'done' ? 1 : 2;
      const diff = rankOf(myA) - rankOf(myB);
      if (diff !== 0) return diff;
      return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
    });
  }, [polls, sortMode, currentUser.id]);

  return (
    <section className="tab-scroll-pane" aria-label="종합 목록">
      {/* 상단 정렬 버튼 3종 (마감 임박순 / 최신 등록순 / 본인 포함순) + 관리자 [+ 추가] */}
      <div className="polls-sort-toolbar">
        <div className="polls-sort-group" role="group" aria-label="종합 정렬 기준">
          <button
            id="btn-sort-deadline"
            type="button"
            className={`polls-sort-btn ${
              sortMode === 'deadline_asc' ? 'polls-sort-btn--active' : ''
            }`}
            onClick={() => setSortMode('deadline_asc')}
          >
            마감 임박순
          </button>
          <button
            id="btn-sort-recent"
            type="button"
            className={`polls-sort-btn ${
              sortMode === 'created_desc' ? 'polls-sort-btn--active' : ''
            }`}
            onClick={() => setSortMode('created_desc')}
          >
            최신 등록순
          </button>
          <button
            id="btn-sort-included"
            type="button"
            className={`polls-sort-btn ${
              sortMode === 'my_included' ? 'polls-sort-btn--active' : ''
            }`}
            onClick={() => setSortMode('my_included')}
          >
            본인 포함순
          </button>
        </div>

        {canManagePolls && (
          <button
            id="btn-new-poll"
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => onOpenCreateModal()}
          >
            <Plus size={12} />
            <span>추가</span>
          </button>
        )}
      </div>

      {/* 각 항목 외곽선 구분 및 위·아래 4mm 이상(18px) 이격된 통일 프리셋(종합/투표/N빵) 그리드 */}
      {sortedPolls.length === 0 ? (
        <div
          className="section-card"
          style={{
            textAlign: 'center',
            padding: '36px 12px',
            color: 'var(--text-muted)',
            fontSize: 12,
          }}
        >
          등록된 종합 사항이 없습니다.
        </div>
      ) : (
        <div ref={listRef} className="polls-cards-stack">
          {sortedPolls.map((poll) => {
            const preset = resolvePollPreset(poll);
            const meta = PRESET_META[preset];
            const metrics = evaluatePollCompletion(poll, members);
            const myResp: PollResponse = poll.responses[currentUser.id] ?? {
              memberId: currentUser.id,
              status: 'unchecked',
              isPaid: false,
              updatedAt: '',
            };

            const isDutchActive = Boolean(
              (preset === 'dutch' || poll.requireSettlement) &&
                poll.accountInfo &&
                poll.accountInfo.trim()
            );
            const isExempt = myResp.status === 'exempt';
            const isDone = myResp.status === 'done';
            const isMenuOpen = openMenuPollId === poll.id;
            const isExpanded = expandedPollIds.has(poll.id);

            const remainInfo = computeRemainingTimeInfo(poll.deadline, nowMs);
            const effectiveDesc =
              poll.description && poll.description.trim()
                ? poll.description.trim()
                : meta.defaultGuide;

            const voteChoices =
              preset === 'vote'
                ? poll.voteOptions && poll.voteOptions.length > 0
                  ? poll.voteOptions
                  : ['찬성 / 참석', '반대 / 불참']
                : [];

            const handleToggleMyParticipation = () => {
              const nextDone = !isDone;
              onUpdateResponse(poll.id, currentUser.id, {
                status: nextDone ? 'done' : 'unchecked',
                isPaid: poll.requireSettlement ? nextDone : myResp.isPaid,
              });
              onNotify(
                nextDone
                  ? `「${poll.title}」 완료로 변경됨`
                  : `「${poll.title}」 미완료로 변경됨`
              );
            };

            const handleSelectVoteOption = (optionLabel: string) => {
              const alreadySame =
                isDone && myResp.textValue === optionLabel;
              if (alreadySame) {
                onUpdateResponse(poll.id, currentUser.id, {
                  status: 'unchecked',
                  textValue: undefined,
                });
                onNotify(`「${poll.title}」 투표 선택이 해제되었습니다.`);
              } else {
                onUpdateResponse(poll.id, currentUser.id, {
                  status: 'done',
                  textValue: optionLabel,
                });
                onNotify(`「${optionLabel}」 항목으로 투표 완료되었습니다.`);
              }
            };

            const handleToggleExempt = () => {
              const nextStatus = isExempt ? 'unchecked' : 'exempt';
              onUpdateResponse(poll.id, currentUser.id, {
                status: nextStatus,
              });
              onNotify(
                nextStatus === 'exempt'
                  ? '대상자 제외 처리되었습니다.'
                  : '제외가 해제되었습니다.'
              );
            };

            const handleCopyAccount = async () => {
              if (!isDutchActive || !poll.accountInfo) return;
              try {
                await navigator.clipboard.writeText(poll.accountInfo);
                onNotify(`계좌 복사됨: ${poll.accountInfo}`);
              } catch {
                onNotify(`정산 계좌: ${poll.accountInfo}`);
              }
            };

            return (
              <article
                key={poll.id}
                data-poll-card-id={poll.id}
                className={`poll-preset-card ${
                  isExpanded ? 'poll-preset-card--expanded' : ''
                }`}
              >
                {/* 1줄차: 유형별 하이라이트 헤더 (클릭 시 펼침/접힘) */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  className={`poll-preset-header ${meta.headerClass}`}
                  onClick={() => toggleExpandPoll(poll.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpandPoll(poll.id);
                    }
                  }}
                >
                  <div className="poll-header-left">
                    <span className="poll-cat-highlight">{meta.label}</span>
                    <h3 className="poll-header-title" title={poll.title}>
                      {poll.title}
                    </h3>
                  </div>

                  <div className="poll-header-right">
                    <span className="poll-header-deadline">
                      {formatDeadlineDateTime(poll.deadline)}
                    </span>
                    <span className="poll-expand-chevron" aria-hidden="true">
                      {isExpanded ? (
                        <ChevronUp size={14} />
                      ) : (
                        <ChevronDown size={14} />
                      )}
                    </span>
                  </div>
                </div>

                {/* 2줄차: 통일 프리셋 컨트롤 바 */}
                <div className="poll-preset-footer">
                  <div className="poll-footer-left">
                    <button
                      type="button"
                      className={`poll-ratio-chip ${
                        isExpanded ? 'poll-ratio-chip--open' : ''
                      }`}
                      onClick={() => toggleExpandPoll(poll.id)}
                      title="클릭하여 명단 및 상세 설명 펼치기"
                    >
                      <Users size={11} style={{ color: 'var(--text-muted)' }} />
                      <span>
                        {metrics.participatedCount}/{metrics.targetCount}
                      </span>
                      {isExpanded ? (
                        <ChevronUp size={11} />
                      ) : (
                        <ChevronDown size={11} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleMyParticipation}
                      className={`my-participation-badge ${
                        isDone
                          ? 'my-participation-badge--done'
                          : isExempt
                            ? 'my-participation-badge--exempt'
                            : 'my-participation-badge--unchecked'
                      }`}
                      title="클릭하여 본인 완료 상태 전환"
                    >
                      {isDone ? (
                        <>
                          <Check size={11} />
                          <span>참여완료</span>
                        </>
                      ) : isExempt ? (
                        <span>제외됨</span>
                      ) : (
                        <span>● 미참여</span>
                      )}
                    </button>
                  </div>

                  <div className="poll-footer-right">
                    <button
                      type="button"
                      disabled={!isDutchActive}
                      onClick={handleCopyAccount}
                      className={`poll-ctrl-btn ${
                        isDutchActive ? 'poll-ctrl-btn--account-on' : ''
                      }`}
                      title={
                        isDutchActive
                          ? `정산 계좌 복사 (${poll.accountInfo})`
                          : 'N빵 정산 항목이 아닙니다'
                      }
                    >
                      <CreditCard size={11} />
                      <span>계좌</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleExempt}
                      className={`poll-ctrl-btn ${
                        isExempt ? 'poll-ctrl-btn--exempt-on' : ''
                      }`}
                      title="본인이 대상자가 아닌 경우 제외 전환"
                    >
                      <span>제외</span>
                    </button>

                    {canManagePolls && (
                      <div className="poll-kebab-wrap" data-kebab-root="true">
                        <button
                          id={`btn-kebab-${poll.id}`}
                          type="button"
                          className="poll-kebab-btn"
                          aria-label="관리자 메뉴 열기"
                          aria-expanded={isMenuOpen}
                          onClick={() =>
                            setOpenMenuPollId((prev) =>
                              prev === poll.id ? null : poll.id
                            )
                          }
                        >
                          <MoreVertical size={14} />
                        </button>

                        {isMenuOpen && (
                          <div className="poll-kebab-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              className="poll-kebab-action"
                              onClick={() => {
                                setOpenMenuPollId(null);
                                onOpenEditModal(poll);
                              }}
                            >
                              <Edit3 size={11} />
                              <span>수정</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="poll-kebab-action poll-kebab-action--delete"
                              onClick={() => {
                                setOpenMenuPollId(null);
                                onDeletePoll(poll.id);
                              }}
                            >
                              <Trash2 size={11} />
                              <span>삭제</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="poll-kebab-action poll-kebab-action--remind"
                              onClick={() => {
                                setOpenMenuPollId(null);
                                onTriggerKakaoReminder(poll);
                              }}
                            >
                              <Zap size={11} />
                              <span>독촉</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 펼침 상세 2단 그리드:
                    [좌측: 인원 세로 명단 + 옆에 완료/미완료 여부] | [우측 그리드: 남은 시간 + 무슨 종합이고 어떻게 하는지 설명] */}
                {isExpanded && (
                  <div className="poll-expanded-grid">
                    {/* 좌측: 참여 인원 세로 명단 및 완료/미완료 상태 */}
                    <div className="poll-expanded-left">
                      <div className="poll-pane-label">
                        <span>인원 현황</span>
                        <span className="poll-pane-subcount">
                          완료 {metrics.participatedCount}/{metrics.targetCount}
                        </span>
                      </div>

                      <ul className="poll-member-vlist">
                        {metrics.eligibleMembers.map((m) => {
                          const resp = poll.responses[m.id];
                          const st = resp?.status ?? 'unchecked';
                          const isMe = m.id === currentUser.id;
                          return (
                            <li
                              key={m.id}
                              className={`poll-member-vrow ${
                                isMe ? 'poll-member-vrow--me' : ''
                              }`}
                            >
                              <span className="poll-member-vname">
                                {m.name}
                                {isMe && <em className="poll-me-dot">나</em>}
                              </span>

                              <span
                                className={`poll-st-tag ${
                                  st === 'done'
                                    ? 'poll-st-tag--done'
                                    : st === 'exempt'
                                      ? 'poll-st-tag--exempt'
                                      : 'poll-st-tag--pending'
                                }`}
                              >
                                {st === 'done'
                                  ? '완료'
                                  : st === 'exempt'
                                    ? '제외'
                                    : '미완료'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* 우측: 남은 시간 그리드 + 종합 설명 및 참여 방법 그리드 */}
                    <div className="poll-expanded-right">
                      {/* 1) 완료까지 남은 시간 표시 셀 */}
                      <div
                        className={`poll-remain-box poll-remain-box--${remainInfo.tone}`}
                      >
                        <div className="poll-remain-head">
                          <Clock size={11} />
                          <span>완료까지 남은 시간</span>
                        </div>
                        <div className="poll-remain-value">{remainInfo.label}</div>
                      </div>

                      {/* 2) 무슨 종합이고 어떻게 하는지 설명 그리드 셀 */}
                      <div className="poll-desc-box">
                        <div className="poll-pane-label">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <FileText size={11} />
                            <span>설명 · 참여 방법</span>
                          </span>
                        </div>
                        <p className="poll-desc-text">{effectiveDesc}</p>

                        {/* 투표 프리셋일 경우 우측 그리드 안에서 바로 투표 선택 가능 */}
                        {preset === 'vote' && voteChoices.length > 0 && (
                          <div className="poll-vote-choices">
                            {voteChoices.map((opt) => {
                              const voteCount = metrics.eligibleMembers.filter(
                                (m) =>
                                  poll.responses[m.id]?.status === 'done' &&
                                  poll.responses[m.id]?.textValue === opt
                              ).length;
                              const isMyChoice =
                                isDone && myResp.textValue === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={isExempt}
                                  className={`poll-vote-opt-btn ${
                                    isMyChoice ? 'poll-vote-opt-btn--selected' : ''
                                  }`}
                                  onClick={() => handleSelectVoteOption(opt)}
                                >
                                  <span className="poll-vote-opt-label">
                                    {isMyChoice ? `✓ ${opt}` : opt}
                                  </span>
                                  <span className="poll-vote-opt-count">
                                    {voteCount}명
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* N빵 프리셋일 경우 정산 계좌·금액 안내 및 원탭 복사 */}
                        {isDutchActive && poll.accountInfo && (
                          <div className="poll-account-detail-box">
                            <span className="poll-account-detail-text">
                              {poll.accountInfo}
                            </span>
                            <button
                              type="button"
                              className="poll-account-copy-chip"
                              onClick={handleCopyAccount}
                            >
                              <Copy size={10} />
                              <span>복사</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
