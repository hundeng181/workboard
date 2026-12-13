import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  MinusCircle,
  Plus,
  Sparkles,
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

const NEXT_CHECK_CYCLE: Record<CheckState, CheckState> = {
  unchecked: 'done',
  done: 'exempt',
  exempt: 'unchecked',
};

export const PollsSidebar: React.FC<PollsSidebarProps> = ({
  polls,
  templates,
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
  const [showPresetMenu, setShowPresetMenu] = useState(false);

  const activePolls = polls.filter((p) => !p.isArchived);
  const archivedPolls = polls.filter((p) => p.isArchived);
  const displayedPolls = subTab === 'active' ? activePolls : archivedPolls;

  return (
    <section className="tab-scroll-pane" aria-label="취합 및 체크리스트">
      {/* 상단 필터 + 새 취합 버튼 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div className="segmented-bar" style={{ flex: 1 }}>
          <button
            type="button"
            className={`segmented-btn ${subTab === 'active' ? 'segmented-btn--active' : ''}`}
            onClick={() => setSubTab('active')}
          >
            진행 중 ({activePolls.length})
          </button>
          <button
            type="button"
            className={`segmented-btn ${subTab === 'archived' ? 'segmented-btn--active' : ''}`}
            onClick={() => setSubTab('archived')}
          >
            보관함 ({archivedPolls.length})
          </button>
        </div>

        {canManagePolls && (
          <div style={{ display: 'flex', gap: 5, position: 'relative' }}>
            {templates.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => setShowPresetMenu((v) => !v)}
              >
                <Sparkles size={12} />
                <span>템플릿</span>
              </button>
            )}

            <button
              id="btn-new-poll"
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => onOpenCreateModal()}
            >
              <Plus size={12} />
              <span>새 취합</span>
            </button>

            {showPresetMenu && (
              <div
                style={{
                  position: 'absolute',
                  top: '115%',
                  right: 0,
                  width: 200,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-sm)',
                  boxShadow: 'var(--shadow-md)',
                  padding: 6,
                  zIndex: 40,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setShowPresetMenu(false);
                      onOpenCreateModal(tpl);
                    }}
                  >
                    ⚡ {tpl.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {displayedPolls.length === 0 ? (
        <div
          className="section-card"
          style={{
            textAlign: 'center',
            padding: '32px 14px',
            color: 'var(--text-muted)',
          }}
        >
          {subTab === 'active'
            ? '현재 진행 중인 취합 항목이 없습니다.'
            : '보관된 지난 항목이 없습니다.'}
        </div>
      ) : (
        displayedPolls.map((poll) => (
          <PollCardItem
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
        ))
      )}
    </section>
  );
};

interface PollCardItemProps {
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

const PollCardItem: React.FC<PollCardItemProps> = ({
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

  const handleSaveInputText = () => {
    const trimmed = draftText.trim();
    onUpdateResponse(poll.id, currentUser.id, {
      textValue: trimmed,
      status: trimmed.length > 0 ? 'done' : 'unchecked',
    });
    onNotify(trimmed ? `입력 저장됨: ${trimmed}` : '입력이 초기화되었습니다.');
  };

  const copySummaryText = async () => {
    const lines: string[] = [
      `[${poll.title} (${metrics.doneOrExemptCount}/${metrics.eligibleMembers.length}명)]`,
    ];
    for (const m of metrics.eligibleMembers) {
      const r = poll.responses[m.id];
      const st = r?.status ?? 'unchecked';
      if (poll.format === 'check') {
        const label = st === 'done' ? '✅ 완료' : st === 'exempt' ? '➖ 해당없음' : '⬜ 미확인';
        lines.push(`- ${m.name}: ${label}`);
      } else if (st === 'exempt') {
        lines.push(`- ${m.name}: ➖ 해당없음`);
      } else if (st === 'done' && r?.textValue) {
        const paidStr = poll.requireSettlement
          ? r.isPaid
            ? ' (입금완료)'
            : ' (미입금)'
          : '';
        lines.push(`- ${m.name}: ${r.textValue}${paidStr}`);
      } else {
        lines.push(`- ${m.name}: ⬜ 미입력`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('취합 결과가 클립보드에 복사되었습니다.');
    } catch {
      onNotify('클립보드 복사를 사용할 수 없습니다.');
    }
  };

  return (
    <article className="section-card" style={{ opacity: poll.isArchived ? 0.82 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          className={`poll-type-tag ${
            poll.format === 'check' ? 'poll-type-tag--check' : 'poll-type-tag--input'
          }`}
        >
          {poll.format === 'check'
            ? '원클릭 체크'
            : poll.requireSettlement
              ? '입력 + 정산'
              : '한 줄 입력'}
        </span>

        <span
          className={`deadline-badge ${
            !poll.isArchived && countdown.isUrgent ? 'deadline-badge--urgent' : ''
          }`}
        >
          {poll.isArchived ? '보관됨' : countdown.label}
        </span>
      </div>

      <div>
        <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 700 }}>{poll.title}</h3>
        {poll.description && (
          <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--text-muted)' }}>
            {poll.description}
          </p>
        )}
      </div>

      {/* 진행률 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <span>
            {metrics.doneOrExemptCount}/{metrics.eligibleMembers.length}명 완료
          </span>
          <span style={{ color: 'var(--text-muted)' }}>{metrics.completionPercent}%</span>
        </div>
        <div className="progress-track">
          <div
            className={`progress-fill ${
              metrics.completionPercent === 100 ? 'progress-fill--complete' : ''
            }`}
            style={{ width: `${metrics.completionPercent}%` }}
          />
        </div>
      </div>

      {/* 내 응답 */}
      {!poll.isArchived && (
        <div className="my-action-box">
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
            내 상태 ({currentUser.name})
          </div>

          {poll.format === 'check' ? (
            <button
              type="button"
              className={`check-cycle-btn ${
                myResp.status === 'done'
                  ? 'check-cycle-btn--done'
                  : myResp.status === 'exempt'
                    ? 'check-cycle-btn--exempt'
                    : ''
              }`}
              onClick={() =>
                onUpdateResponse(poll.id, currentUser.id, {
                  status: NEXT_CHECK_CYCLE[myResp.status],
                })
              }
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {myResp.status === 'done' && <CheckCircle2 size={14} />}
                {myResp.status === 'exempt' && <MinusCircle size={14} />}
                {myResp.status === 'unchecked' && '⬜ 미확인 (탭하여 완료)'}
                {myResp.status === 'done' && '✅ 완료 (다시 탭하면 해당없음)'}
                {myResp.status === 'exempt' && '➖ 해당없음'}
              </span>
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {poll.requireSettlement && poll.accountInfo && (
                <div className="account-info-box">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <CreditCard size={12} style={{ flexShrink: 0 }} />
                    <span>{poll.accountInfo}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ padding: '2px 5px' }}
                    onClick={async () => {
                      await navigator.clipboard.writeText(poll.accountInfo ?? '');
                      onNotify('계좌 정보가 복사되었습니다.');
                    }}
                  >
                    <Copy size={11} />
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: 5 }}>
                <input
                  type="text"
                  className="input-field"
                  style={{ padding: '5px 8px', fontSize: 12 }}
                  disabled={myResp.status === 'exempt'}
                  placeholder={
                    myResp.status === 'exempt'
                      ? '해당없음 상태'
                      : poll.inputPlaceholder || '내용 입력'
                  }
                  value={myResp.status === 'exempt' ? '' : draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveInputText();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  disabled={myResp.status === 'exempt'}
                  onClick={handleSaveInputText}
                >
                  저장
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 11.5,
                }}
              >
                {poll.requireSettlement ? (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontWeight: 600,
                      color: myResp.isPaid ? 'var(--success)' : 'var(--text-secondary)',
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={myResp.status === 'exempt'}
                      checked={Boolean(myResp.isPaid)}
                      onChange={(e) =>
                        onUpdateResponse(poll.id, currentUser.id, {
                          isPaid: e.target.checked,
                        })
                      }
                    />
                    입금 완료
                  </label>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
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
                  {myResp.status === 'exempt' ? '참여로 전환' : '해당없음'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 미완료 요약 */}
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
        {metrics.incompleteMembers.length === 0 && metrics.unpaidDoneMembers.length === 0 ? (
          <span style={{ color: 'var(--success)', fontWeight: 600 }}>전원 응답 완료</span>
        ) : (
          <>
            {metrics.incompleteMembers.length > 0 && (
              <div>
                <strong style={{ color: 'var(--danger)' }}>
                  미완료({metrics.incompleteMembers.length}):
                </strong>{' '}
                {metrics.incompleteMembers.map((m) => m.name).join(', ')}
              </div>
            )}
            {poll.requireSettlement && metrics.unpaidDoneMembers.length > 0 && (
              <div>
                <strong style={{ color: 'var(--warning)' }}>
                  미정산({metrics.unpaidDoneMembers.length}):
                </strong>{' '}
                {metrics.unpaidDoneMembers.map((m) => m.name).join(', ')}
              </div>
            )}
          </>
        )}
      </div>

      {/* 멤버별 현황 보기 + 복사 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          style={{ paddingLeft: 2 }}
          onClick={onToggleExpand}
        >
          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          <span>멤버별 현황 {isExpanded ? '접기' : '보기'}</span>
        </button>

        <button type="button" className="btn btn-ghost btn-xs" onClick={copySummaryText}>
          <Copy size={11} />
          <span>결과 복사</span>
        </button>
      </div>

      {isExpanded && (
        <div
          style={{
            borderTop: '1px dashed var(--border-default)',
            paddingTop: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {metrics.eligibleMembers.map((m) => {
            const r = poll.responses[m.id];
            const st = r?.status ?? 'unchecked';
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 11.5,
                  padding: '2px 3px',
                }}
              >
                <span style={{ fontWeight: 500 }}>{m.name}</span>
                <span>
                  {poll.format === 'check'
                    ? st === 'done'
                      ? '✅ 완료'
                      : st === 'exempt'
                        ? '➖ 해당없음'
                        : '⬜ 미확인'
                    : st === 'exempt'
                      ? '➖ 해당없음'
                      : st === 'done' && r?.textValue
                        ? `${r.textValue}${
                            poll.requireSettlement ? (r.isPaid ? ' · 입금' : ' · 미입금') : ''
                          }`
                        : '⬜ 미입력'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {(canSendReminders || canManagePolls) && (
        <div
          style={{
            display: 'flex',
            gap: 6,
            paddingTop: 6,
            borderTop: '1px solid var(--border-light)',
          }}
        >
          {!poll.isArchived && canSendReminders && (
            <button
              type="button"
              className="btn btn-kakao btn-xs"
              style={{ flex: 1 }}
              disabled={
                metrics.incompleteMembers.length === 0 &&
                metrics.unpaidDoneMembers.length === 0
              }
              onClick={() => onTriggerKakaoReminder(poll)}
            >
              <Zap size={12} />
              <span>미완료 알림 복사 · 봇 발송</span>
            </button>
          )}

          {canManagePolls && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => onToggleArchivePoll(poll.id, !poll.isArchived)}
              >
                {poll.isArchived ? (
                  <>
                    <ArchiveRestore size={12} />
                    <span>다시 열기</span>
                  </>
                ) : (
                  <>
                    <Archive size={12} />
                    <span>마감</span>
                  </>
                )}
              </button>
              {poll.isArchived && (
                <button
                  type="button"
                  className="btn btn-danger btn-xs"
                  onClick={() => onDeletePoll(poll.id)}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
};
