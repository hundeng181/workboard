import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CreditCard,
  Edit3,
  MoreVertical,
  Plus,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import type {
  Member,
  PollCategory,
  PollItem,
  PollResponse,
  PollTemplate,
} from '../../types/board';
import { evaluatePollCompletion } from '../../services/botService';

export type PollSortMode = 'deadline_asc' | 'created_desc' | 'my_included';

interface CategoryMeta {
  label: string;
  headerClass: string;
}

const CATEGORY_META: Record<PollCategory, CategoryMeta> = {
  notice: { label: '공지확인', headerClass: 'poll-preset-header--notice' },
  dutch: { label: '더치페이', headerClass: 'poll-preset-header--dutch' },
  attend: { label: '참석조사', headerClass: 'poll-preset-header--attend' },
  collect: { label: '신청취합', headerClass: 'poll-preset-header--collect' },
};

function resolvePollCategory(poll: PollItem): PollCategory {
  if (poll.category && CATEGORY_META[poll.category]) return poll.category;
  if (poll.requireSettlement) return 'dutch';
  return 'notice';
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

interface PollsSidebarProps {
  polls: PollItem[];
  templates: PollTemplate[];
  members: Member[];
  currentUser: Member;
  canManagePolls: boolean;
  canSendReminders: boolean;
  onOpenCreateModal: (template?: PollTemplate) => void;
  onOpenEditModal: (poll: PollItem) => void;
  onUpdateResponse: (pollId: string, memberId: string, next: Partial<PollResponse>) => void;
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
  const [peekMembersPollId, setPeekMembersPollId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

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

  const sortedPolls = useMemo(() => {
    const activeList = polls.filter((p) => !p.isArchived);

    return activeList.slice().sort((a, b) => {
      if (sortMode === 'deadline_asc') {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortMode === 'created_desc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }

      // 본인 포함순 ('my_included'):
      // 본인이 제외('exempt')되지 않고 대상자에 포함된 항목을 우선 배치 (미참여 -> 참여완료 -> 제외됨 순)
      const myA = a.responses[currentUser.id]?.status ?? 'unchecked';
      const myB = b.responses[currentUser.id]?.status ?? 'unchecked';
      const rankOf = (st: string) => (st === 'unchecked' ? 0 : st === 'done' ? 1 : 2);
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

      {/* 각 항목 외곽선 구분 및 위·아래 4mm 이상(18px) 이격된 통일 프리셋 그리드 */}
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
            const cat = resolvePollCategory(poll);
            const meta = CATEGORY_META[cat];
            const metrics = evaluatePollCompletion(poll, members);
            const myResp: PollResponse = poll.responses[currentUser.id] ?? {
              memberId: currentUser.id,
              status: 'unchecked',
              isPaid: false,
              updatedAt: '',
            };

            const isDutchActive = Boolean(
              poll.requireSettlement && poll.accountInfo && poll.accountInfo.trim()
            );
            const isExempt = myResp.status === 'exempt';
            const isDone = myResp.status === 'done';
            const isMenuOpen = openMenuPollId === poll.id;
            const isPeekOpen = peekMembersPollId === poll.id;

            const handleToggleMyParticipation = () => {
              const nextDone = !isDone;
              onUpdateResponse(poll.id, currentUser.id, {
                status: nextDone ? 'done' : 'unchecked',
                isPaid: poll.requireSettlement ? nextDone : myResp.isPaid,
              });
              onNotify(
                nextDone
                  ? `「${poll.title}」 참여 완료로 변경됨`
                  : `「${poll.title}」 미참여로 변경됨`
              );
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
              <article key={poll.id} className="poll-preset-card">
                {/* 1줄차: 유형별 하이라이트 헤더 (좌: 구분 표시 + 이름 / 우측 끝: 마감일·시간) */}
                <div className={`poll-preset-header ${meta.headerClass}`}>
                  <div className="poll-header-left">
                    <span className="poll-cat-highlight">{meta.label}</span>
                    <h3 className="poll-header-title" title={poll.title}>
                      {poll.title}
                    </h3>
                  </div>

                  <span className="poll-header-deadline">
                    {formatDeadlineDateTime(poll.deadline)}
                  </span>
                </div>

                {/* 2줄차: 모든 프리셋이 동일한 하단 바
                    [참여현황 6/8] [본인 참여 하이라이트 배지] | [계좌(활성/비활성)] [제외] [⋮ 관리자 메뉴] */}
                <div className="poll-preset-footer">
                  <div className="poll-footer-left">
                    <button
                      type="button"
                      className="poll-ratio-chip"
                      onClick={() =>
                        setPeekMembersPollId((prev) =>
                          prev === poll.id ? null : poll.id
                        )
                      }
                      title="클릭하여 인원별 참여 현황 보기"
                    >
                      <Users size={11} style={{ color: 'var(--text-muted)' }} />
                      <span>
                        {metrics.participatedCount}/{metrics.targetCount}
                      </span>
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
                      title="클릭하여 본인 참여 상태 전환"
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
                          : '더치페이 항목이 아닙니다'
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

                {/* 참여현황(6/8) 클릭 시 열람 가능한 간결한 명단 */}
                {isPeekOpen && (
                  <div className="poll-members-peek">
                    {metrics.eligibleMembers.map((m) => {
                      const st = poll.responses[m.id]?.status ?? 'unchecked';
                      return (
                        <span
                          key={m.id}
                          style={{
                            padding: '2px 6px',
                            borderRadius: 4,
                            background:
                              st === 'done'
                                ? 'var(--success-soft)'
                                : st === 'exempt'
                                  ? 'var(--bg-subtle)'
                                  : 'var(--warning-soft)',
                            color:
                              st === 'done'
                                ? 'var(--success)'
                                : st === 'exempt'
                                  ? 'var(--text-muted)'
                                  : 'var(--warning)',
                            fontWeight: 600,
                          }}
                        >
                          {m.name}{' '}
                          {st === 'done' ? '✓' : st === 'exempt' ? '제외' : '미참여'}
                        </span>
                      );
                    })}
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
