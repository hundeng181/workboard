import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type {
  Member,
  PollFormat,
  PollItem,
  PollTemplate,
} from '../../types/board';

interface PollCreateModalProps {
  initialTemplate?: PollTemplate | null;
  templates: PollTemplate[];
  members: Member[];
  currentUserId: string;
  onCreatePoll: (poll: PollItem, newTemplateToSave?: PollTemplate) => void;
  onClose: () => void;
}

function toLocalDatetimeInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export const PollCreateModal: React.FC<PollCreateModalProps> = ({
  initialTemplate,
  templates,
  members,
  currentUserId,
  onCreatePoll,
  onClose,
}) => {
  const defaultHours = initialTemplate?.defaultHoursUntilDeadline ?? 4;
  const initialDeadline = toLocalDatetimeInputValue(
    new Date(Date.now() + defaultHours * 3600 * 1000)
  );

  const [format, setFormat] = useState<PollFormat>(initialTemplate?.format ?? 'check');
  const [title, setTitle] = useState<string>(initialTemplate?.title ?? '');
  const [deadlineLocal, setDeadlineLocal] = useState<string>(initialDeadline);
  const [requireSettlement, setRequireSettlement] = useState<boolean>(
    Boolean(initialTemplate?.requireSettlement)
  );
  const [accountInfo, setAccountInfo] = useState<string>(
    initialTemplate?.accountInfo ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyTemplate = (tpl: PollTemplate) => {
    setFormat(tpl.format);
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

    const initialResponses = Object.fromEntries(
      members
        .filter((m) => m.isActive)
        .map((m) => [
          m.id,
          {
            memberId: m.id,
            status: 'unchecked' as const,
            textValue: '',
            isPaid: false,
            updatedAt: new Date().toISOString(),
          },
        ])
    );

    const newPoll: PollItem = {
      id: `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      format,
      deadline: parsedDeadline.toISOString(),
      requireSettlement: format === 'input_settlement' ? requireSettlement : false,
      accountInfo:
        format === 'input_settlement' && requireSettlement
          ? accountInfo.trim()
          : undefined,
      inputPlaceholder: '내용 입력',
      autoRemind30Min: true,
      isArchived: false,
      createdAt: new Date().toISOString(),
      createdBy: currentUserId,
      responses: initialResponses,
    };

    onCreatePoll(newPoll);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 360 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-create-title"
      >
        <div className="modal-header">
          <h2 id="poll-create-title" className="modal-title">
            <Plus size={15} style={{ color: 'var(--primary)' }} />
            <span>취합 추가</span>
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

            {templates.length > 0 && (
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

            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-btn ${format === 'check' ? 'segmented-btn--active' : ''}`}
                onClick={() => setFormat('check')}
              >
                체크형
              </button>
              <button
                type="button"
                className={`segmented-btn ${
                  format === 'input_settlement' ? 'segmented-btn--active' : ''
                }`}
                onClick={() => setFormat('input_settlement')}
              >
                입력 · 정산형
              </button>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-title-input">
                제목
              </label>
              <input
                id="poll-title-input"
                type="text"
                className="input-field"
                placeholder="예: 점심 메뉴 취합, 공지 확인"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-deadline-input">
                마감
              </label>
              <input
                id="poll-deadline-input"
                type="datetime-local"
                className="input-field"
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
              />
            </div>

            {format === 'input_settlement' && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={requireSettlement}
                    onChange={(e) => setRequireSettlement(e.target.checked)}
                  />
                  <span>정산 계좌 포함</span>
                </label>

                {requireSettlement && (
                  <input
                    type="text"
                    className="input-field"
                    placeholder="은행 계좌번호 · 금액"
                    value={accountInfo}
                    onChange={(e) => setAccountInfo(e.target.value)}
                  />
                )}
              </>
            )}
          </div>

          <div className="modal-footer">
            <span />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onClose}>
                취소
              </button>
              <button type="submit" className="btn btn-primary btn-xs">
                추가
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
