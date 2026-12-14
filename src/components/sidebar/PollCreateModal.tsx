import React, { useState } from 'react';
import { Edit3, Plus, X } from 'lucide-react';
import type {
  Member,
  PollCategory,
  PollItem,
  PollTemplate,
} from '../../types/board';

interface PollCreateModalProps {
  initialTemplate?: PollTemplate | null;
  editingPoll?: PollItem | null;
  templates: PollTemplate[];
  members: Member[];
  currentUserId: string;
  onSavePoll: (poll: PollItem) => void;
  onClose: () => void;
}

const CATEGORY_OPTIONS: Array<{
  id: PollCategory;
  label: string;
  swatch: string;
  defaultDutch: boolean;
}> = [
  { id: 'notice', label: '공지확인', swatch: '#2f855a', defaultDutch: false },
  { id: 'dutch', label: '더치페이', swatch: '#b76e18', defaultDutch: true },
  { id: 'attend', label: '참석조사', swatch: '#2e6796', defaultDutch: false },
  { id: 'collect', label: '신청취합', swatch: '#b9443b', defaultDutch: false },
];

function toLocalDatetimeInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export const PollCreateModal: React.FC<PollCreateModalProps> = ({
  initialTemplate,
  editingPoll,
  templates,
  members,
  currentUserId,
  onSavePoll,
  onClose,
}) => {
  const defaultHours = initialTemplate?.defaultHoursUntilDeadline ?? 4;
  const initialDeadline = editingPoll
    ? toLocalDatetimeInputValue(new Date(editingPoll.deadline))
    : toLocalDatetimeInputValue(new Date(Date.now() + defaultHours * 3600 * 1000));

  const initialCategory: PollCategory =
    editingPoll?.category ??
    initialTemplate?.category ??
    (editingPoll?.requireSettlement ? 'dutch' : 'notice');

  const [category, setCategory] = useState<PollCategory>(initialCategory);
  const [title, setTitle] = useState<string>(
    editingPoll?.title ?? initialTemplate?.title ?? ''
  );
  const [deadlineLocal, setDeadlineLocal] = useState<string>(initialDeadline);
  const [requireSettlement, setRequireSettlement] = useState<boolean>(
    editingPoll
      ? Boolean(editingPoll.requireSettlement)
      : initialTemplate
        ? Boolean(initialTemplate.requireSettlement)
        : initialCategory === 'dutch'
  );
  const [accountInfo, setAccountInfo] = useState<string>(
    editingPoll?.accountInfo ?? initialTemplate?.accountInfo ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectCategory = (opt: (typeof CATEGORY_OPTIONS)[number]) => {
    setCategory(opt.id);
    setRequireSettlement(opt.defaultDutch);
  };

  const applyTemplate = (tpl: PollTemplate) => {
    const cat = tpl.category ?? (tpl.requireSettlement ? 'dutch' : 'notice');
    setCategory(cat);
    setTitle(tpl.title);
    setRequireSettlement(Boolean(tpl.requireSettlement));
    setAccountInfo(tpl.accountInfo ?? '');
    setDeadlineLocal(
      toLocalDatetimeInputValue(
        new Date(Date.now() + tpl.defaultHoursUntilDeadline * 3600 * 1000)
      )
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('제목을 입력해 주세요.');
      return;
    }

    const parsedDeadline = new Date(deadlineLocal);
    if (Number.isNaN(parsedDeadline.getTime())) {
      setErrorMsg('마감 일시를 확인해 주세요.');
      return;
    }

    if (requireSettlement && !accountInfo.trim()) {
      setErrorMsg('더치페이 정산 계좌를 입력해 주세요.');
      return;
    }

    const baseResponses =
      editingPoll?.responses ??
      Object.fromEntries(
        members
          .filter((m) => m.isActive)
          .map((m) => [
            m.id,
            {
              memberId: m.id,
              status: 'unchecked' as const,
              isPaid: false,
              updatedAt: new Date().toISOString(),
            },
          ])
      );

    const savedPoll: PollItem = {
      id: editingPoll?.id ?? `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category,
      title: title.trim(),
      format: requireSettlement ? 'input_settlement' : 'check',
      deadline: parsedDeadline.toISOString(),
      requireSettlement,
      accountInfo: requireSettlement ? accountInfo.trim() : undefined,
      autoRemind30Min: editingPoll?.autoRemind30Min ?? true,
      isArchived: editingPoll?.isArchived ?? false,
      createdAt: editingPoll?.createdAt ?? new Date().toISOString(),
      createdBy: editingPoll?.createdBy ?? currentUserId,
      responses: baseResponses,
    };

    onSavePoll(savedPoll);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 365 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-modal-title"
      >
        <div className="modal-header">
          <h2 id="poll-modal-title" className="modal-title">
            {editingPoll ? (
              <Edit3 size={15} style={{ color: 'var(--primary)' }} />
            ) : (
              <Plus size={15} style={{ color: 'var(--primary)' }} />
            )}
            <span>{editingPoll ? '종합 사항 수정' : '종합 사항 추가'}</span>
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {errorMsg && (
              <div
                style={{
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  padding: '6px 9px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                {errorMsg}
              </div>
            )}

            {!editingPoll && templates.length > 0 && (
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => applyTemplate(tpl)}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            )}

            <div className="form-field">
              <span className="form-label">유형 (헤더 하이라이트 색상)</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 5,
                }}
              >
                {CATEGORY_OPTIONS.map((opt) => {
                  const selected = category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectCategory(opt)}
                      style={{
                        height: 28,
                        borderRadius: 6,
                        border: selected
                          ? `2px solid ${opt.swatch}`
                          : '1px solid var(--border-default)',
                        background: selected ? opt.swatch : 'var(--card-bg)',
                        color: selected ? '#ffffff' : 'var(--text-secondary)',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-title-input">
                이름 (헤더 제목)
              </label>
              <input
                id="poll-title-input"
                type="text"
                className="input-field"
                placeholder="예: 금요일 점심 단체주문 정산"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-deadline-input">
                마감일 및 시간
              </label>
              <input
                id="poll-deadline-input"
                type="datetime-local"
                className="input-field"
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={requireSettlement}
                onChange={(e) => setRequireSettlement(e.target.checked)}
              />
              <span>더치페이 계좌 버튼 활성화</span>
            </label>

            {requireSettlement && (
              <input
                type="text"
                className="input-field"
                placeholder="은행 계좌번호 · 예금주 · 1인 금액"
                value={accountInfo}
                onChange={(e) => setAccountInfo(e.target.value)}
              />
            )}
          </div>

          <div className="modal-footer">
            <span />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onClose}>
                취소
              </button>
              <button type="submit" className="btn btn-primary btn-xs">
                {editingPoll ? '수정 저장' : '추가'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
