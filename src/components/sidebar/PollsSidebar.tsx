import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  CheckState,
  Member,
  PollItem,
  PollResponse,
  PollTemplate,
} from '../../types/board';
import { evaluatePollCompletion } from '../../services/botService';
import { formatDeadlineCountdown } from '../../utils/dateUtils';

interface PollsSidebarProps {
  polls: PollItem[];
  templates: PollTemplate[];
  members: Member[];
  currentUser: Member;
  canManagePolls: boolean;
  canSendReminders: boolean;
  onOpenCreateModal: (template?: PollTemplate) => void;
  onUpdateResponse: (pollId: string, memberId: string, next: Partial<PollResponse>) => void;
  onTriggerKakaoReminder: (poll: PollItem) => void;
  onToggleArchivePoll: (pollId: string, archive: boolean) => void;
  onDeletePoll: (pollId: string) => void;
  onNotify: (msg: string) => void;
}

export const PollsSidebar: React.FC<PollsSidebarProps> = ({
  polls,
  members,
  currentUser,
  canManagePolls,
  canSendReminders,
  onOpenCreateModal,
  onUpdateResponse,
  onTriggerKakaoReminder,
  onToggleArchivePoll,
  onDeletePoll,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'active' | 'archived'>('active');
  const [expandedPollIds, setExpandedPollIds] = useState<Record<string, boolean>>({});

  const activePolls = polls.filter((p) => !p.isArchived);
  const archivedPolls = polls.filter((p) => p.isArchived);
  const displayedPolls = subTab === 'active' ? activePolls : archivedPolls;

  return (
    <section className="tab-scroll-pane" aria-label="취합 목록">
      {/* 초슬림 상단 컨트롤: 진행중 / 보관 텍스트 탭 + [+ 추가] 버튼 하나만 */}
      <div className="polls-top-row">
        <div className="polls-filter-links">
          <button
            type="button"
            className={`polls-filter-link ${
              subTab === 'active' ? 'polls-filter-link--active' : ''
            }`}
            onClick={() => setSubTab('active')}
          >
            진행 중 {activePolls.length}
          </button>
          <button
            type="button"
            className={`polls-filter-link ${
              subTab === 'archived' ? 'polls-filter-link--active' : ''
            }`}
            onClick={() => setSubTab('archived')}
          >
            보관 {archivedPolls.length}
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

      {displayedPolls.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '36px 12px',
            color: 'var(--text-muted)',
            fontSize: 12,
          }}
        >
          {subTab === 'active' ? '진행 중인 취합이 없습니다.' : '보관된 항목이 없습니다.'}
        </div>
      ) : (
        <div className="compact-poll-list">
          {displayedPolls.map((poll) => (
            <CompactPollRow
              key={poll.id}
              poll={poll}
              members={members}
              currentUser={currentUser}
              canManagePolls={canManagePolls}
              canSendReminders={canSendReminders}
              isExpanded={Boolean(expandedPollIds[poll.id])}
              onToggleExpand={() =>
                setExpandedPollIds((prev) => ({ ...prev, [poll.id]: !prev[poll.id] }))
              }
              onUpdateResponse={onUpdateResponse}
              onTriggerKakaoReminder={onTriggerKakaoReminder}
              onToggleArchivePoll={onToggleArchivePoll}
              onDeletePoll={onDeletePoll}
              onNotify={onNotify}
            />
          ))}
        </div>
      )}
    </section>
  );
};

interface CompactPollRowProps {
  poll: PollItem;
  members: Member[];
  currentUser: Member;
  canManagePolls: boolean;
  canSendReminders: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onUpdateResponse: (pollId: string, memberId: string, next: Partial<PollResponse>) => void;
  onTriggerKakaoReminder: (poll: PollItem) => void;
  onToggleArchivePoll: (pollId: string, archive: boolean) => void;
  onDeletePoll: (pollId: string) => void;
  onNotify: (msg: string) => void;
}

const CompactPollRow: React.FC<CompactPollRowProps> = ({
  poll,
  members,
  currentUser,
  canManagePolls,
  canSendReminders,
  isExpanded,
  onToggleExpand,
  onUpdateResponse,
  onTriggerKakaoReminder,
  onToggleArchivePoll,
  onDeletePoll,
  onNotify,
}) => {
  const metrics = evaluatePollCompletion(poll, members);
  const countdown = formatDeadlineCountdown(poll.deadline);
  const myResp: PollResponse = poll.responses[currentUser.id] ?? {
    memberId: currentUser.id,
    status: 'unchecked',
    textValue: '',
    isPaid: false,
    updatedAt: '',
  };

  const [draftText, setDraftText] = useState<string>(myResp.textValue ?? '');

  useEffect(() => {
    setDraftText(myResp.textValue ?? '');
  }, [myResp.textValue, currentUser.id]);

  const handleSaveText = () => {
    const trimmed = draftText.trim();
    onUpdateResponse(poll.id, currentUser.id, {
      textValue: trimmed,
      status: trimmed.length > 0 ? 'done' : 'unchecked',
    });
    onNotify(trimmed ? '저장됨' : '초기화됨');
  };

  const copySummaryText = async () => {
    const lines: string[] = [
      `[${poll.title} (${metrics.doneOrExemptCount}/${metrics.eligibleMembers.length})]`,
    ];
    for (const m of metrics.eligibleMembers) {
      const r = poll.responses[m.id];
      const st = r?.status ?? 'unchecked';
      if (poll.format === 'check') {
        lines.push(
          `- ${m.name}: ${st === 'done' ? '완료' : st === 'exempt' ? '제외' : '미확인'}`
        );
      } else if (st === 'exempt') {
        lines.push(`- ${m.name}: 제외`);
      } else if (st === 'done' && r?.textValue) {
        const paid = poll.requireSettlement ? (r.isPaid ? ' (입금)' : ' (미입금)') : '';
        lines.push(`- ${m.name}: ${r.textValue}${paid}`);
      } else {
        lines.push(`- ${m.name}: 미입력`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('취합 결과 복사됨');
    } catch {
      onNotify('복사 실패');
    }
  };

  const setCheckState = (next: CheckState) => {
    onUpdateResponse(poll.id, currentUser.id, { status: next });
  };

  const hasRemaining =
    metrics.incompleteMembers.length > 0 ||
    (Boolean(poll.requireSettlement) && metrics.unpaidDoneMembers.length > 0);

  return (
    <article className="compact-poll-row">
      {/* 1줄차: 제목 + 완료수(6/8) · 남은시간 + 미니 아이콘 버튼들 */}
      <div className="compact-poll-head">
        <h3 className="compact-poll-title" title={poll.title}>
          {poll.title}
        </h3>

        <div className="compact-poll-meta">
          <span className="compact-poll-count">
            {metrics.doneOrExemptCount}/{metrics.eligibleMembers.length}
          </span>
          {!poll.isArchived && (
            <span>· {countdown.label.replace(' 남음', '')}</span>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={copySummaryText}
            title="결과 복사"
            aria-label="결과 복사"
          >
            <Copy size={12} />
          </button>

          {!poll.isArchived && canSendReminders && hasRemaining && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ color: 'var(--warning)' }}
              onClick={() => onTriggerKakaoReminder(poll)}
              title="미완료 알림 복사 및 봇 발송"
              aria-label="미완료 알림"
            >
              <Zap size={13} />
            </button>
          )}

          {canManagePolls && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => onToggleArchivePoll(poll.id, !poll.isArchived)}
              title={poll.isArchived ? '진행 중으로 복원' : '마감/보관'}
              aria-label={poll.isArchived ? '복원' : '보관'}
            >
              {poll.isArchived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
            </button>
          )}

          {canManagePolls && poll.isArchived && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ color: 'var(--danger)' }}
              onClick={() => onDeletePoll(poll.id)}
              title="삭제"
              aria-label="삭제"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* 2줄차: 중첩 박스 없는 직관적 1줄 내 응답 컨트롤 */}
      {!poll.isArchived &&
        (poll.format === 'check' ? (
          <div className="mini-state-group" role="group" aria-label="내 상태 선택">
            <button
              type="button"
              className={`mini-state-btn ${
                myResp.status === 'unchecked' ? 'mini-state-btn--active-none' : ''
              }`}
              onClick={() => setCheckState('unchecked')}
            >
              미확인
            </button>
            <button
              type="button"
              className={`mini-state-btn ${
                myResp.status === 'done' ? 'mini-state-btn--active-done' : ''
              }`}
              onClick={() => setCheckState('done')}
            >
              완료
            </button>
            <button
              type="button"
              className={`mini-state-btn ${
                myResp.status === 'exempt' ? 'mini-state-btn--active-exempt' : ''
              }`}
              onClick={() => setCheckState('exempt')}
            >
              제외
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="text"
              className="input-field"
              style={{ height: 27, padding: '0 8px', fontSize: 12 }}
              disabled={myResp.status === 'exempt'}
              placeholder={
                myResp.status === 'exempt'
                  ? '제외됨'
                  : poll.inputPlaceholder || '내용 입력'
              }
              value={myResp.status === 'exempt' ? '' : draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveText();
                }
              }}
            />

            {myResp.status !== 'exempt' && (
              <button
                type="button"
                className="btn btn-primary btn-xs"
                style={{ height: 27 }}
                onClick={handleSaveText}
              >
                저장
              </button>
            )}

            {poll.requireSettlement && myResp.status !== 'exempt' && (
              <button
                type="button"
                className={`btn btn-xs ${myResp.isPaid ? 'btn-primary' : 'btn-secondary'}`}
                style={{ height: 27 }}
                onClick={() =>
                  onUpdateResponse(poll.id, currentUser.id, {
                    isPaid: !myResp.isPaid,
                  })
                }
                title="입금 완료 토글"
              >
                {myResp.isPaid ? '입금✓' : '미입금'}
              </button>
            )}

            {poll.requireSettlement && poll.accountInfo && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                style={{ height: 27 }}
                onClick={async () => {
                  await navigator.clipboard.writeText(poll.accountInfo ?? '');
                  onNotify(`계좌 복사됨: ${poll.accountInfo}`);
                }}
                title={poll.accountInfo}
              >
                계좌
              </button>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-xs"
              style={{ height: 27 }}
              onClick={() => {
                const nextExempt = myResp.status !== 'exempt';
                onUpdateResponse(poll.id, currentUser.id, {
                  status: nextExempt
                    ? 'exempt'
                    : draftText.trim()
                      ? 'done'
                      : 'unchecked',
                });
              }}
            >
              {myResp.status === 'exempt' ? '복귀' : '제외'}
            </button>
          </div>
        ))}

      {/* 3줄차: 조용한 1줄 미완료 요약 (탭하면 전체 멤버 상세 토글) */}
      <div className="compact-poll-subline">
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {!hasRemaining ? (
            <span style={{ color: 'var(--primary)', fontWeight: 600 }}>전원 완료</span>
          ) : (
            <>
              {metrics.incompleteMembers.length > 0 &&
                `미완료: ${metrics.incompleteMembers.map((m) => m.name).join(', ')}`}
              {metrics.incompleteMembers.length > 0 &&
                poll.requireSettlement &&
                metrics.unpaidDoneMembers.length > 0 &&
                ' · '}
              {poll.requireSettlement &&
                metrics.unpaidDoneMembers.length > 0 &&
                `미입금: ${metrics.unpaidDoneMembers.map((m) => m.name).join(', ')}`}
            </>
          )}
        </span>

        <button
          type="button"
          className="btn btn-ghost btn-xs"
          style={{ padding: '1px 4px', fontSize: 10.5 }}
          onClick={onToggleExpand}
        >
          <span>현황</span>
          {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
        </button>
      </div>

      {isExpanded && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '3px 10px',
            padding: '6px 8px',
            background: 'var(--bg-subtle)',
            borderRadius: 'var(--radius-xs)',
            fontSize: 11,
          }}
        >
          {metrics.eligibleMembers.map((m) => {
            const r = poll.responses[m.id];
            const st = r?.status ?? 'unchecked';
            const valueText =
              poll.format === 'check'
                ? st === 'done'
                  ? '✓'
                  : st === 'exempt'
                    ? '제외'
                    : '-'
                : st === 'exempt'
                  ? '제외'
                  : st === 'done' && r?.textValue
                    ? `${r.textValue}${
                        poll.requireSettlement ? (r.isPaid ? '✓' : '') : ''
                      }`
                    : '-';

            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 4,
                  overflow: 'hidden',
                }}
              >
                <span style={{ fontWeight: 600, flexShrink: 0 }}>{m.name}</span>
                <span
                  style={{
                    color: st === 'done' ? 'var(--primary)' : 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {valueText}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
};
