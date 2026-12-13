import React, { useState } from 'react';
import { ClipboardPlus, Sparkles, X } from 'lucide-react';
import type {
  Member,
  PollFormat,
  PollItem,
  PollTemplate,
} from '../../types/board';

interface PollCreateModalProps {
  initialTemplate?: PollTemplate | null;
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
  const [description, setDescription] = useState<string>(initialTemplate?.description ?? '');
  const [deadlineLocal, setDeadlineLocal] = useState<string>(initialDeadline);
  const [requireSettlement, setRequireSettlement] = useState<boolean>(
    Boolean(initialTemplate?.requireSettlement)
  );
  const [accountInfo, setAccountInfo] = useState<string>(
    initialTemplate?.accountInfo ?? ''
  );
  const inputPlaceholder =
    initialTemplate?.inputPlaceholder ?? '예: 메뉴명 또는 희망 항목 입력';
  const [autoRemind30Min, setAutoRemind30Min] = useState<boolean>(
    initialTemplate?.autoRemind30Min ?? true
  );
  const [saveAsTemplate, setSaveAsTemplate] = useState<boolean>(false);
  const [templateName, setTemplateName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
      description: description.trim() || undefined,
      format,
      deadline: parsedDeadline.toISOString(),
      requireSettlement: format === 'input_settlement' ? requireSettlement : false,
      accountInfo:
        format === 'input_settlement' && requireSettlement
          ? accountInfo.trim()
          : undefined,
      inputPlaceholder:
        format === 'input_settlement' ? inputPlaceholder.trim() : undefined,
      autoRemind30Min,
      isArchived: false,
      createdAt: new Date().toISOString(),
      createdBy: currentUserId,
      responses: initialResponses,
    };

    let tplToSave: PollTemplate | undefined;
    if (saveAsTemplate) {
      tplToSave = {
        id: `tpl-${Date.now()}`,
        name: (templateName.trim() || title.trim()).slice(0, 24),
        title: title.trim(),
        description: description.trim() || undefined,
        format,
        requireSettlement: format === 'input_settlement' ? requireSettlement : false,
        accountInfo: accountInfo.trim() || undefined,
        inputPlaceholder: inputPlaceholder.trim() || undefined,
        defaultHoursUntilDeadline: 4,
        autoRemind30Min,
      };
    }

    onCreatePoll(newPoll, tplToSave);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-create-title"
      >
        <div className="modal-header">
          <h2 id="poll-create-title" className="modal-title">
            <ClipboardPlus size={16} style={{ color: 'var(--primary)' }} />
            <span>{initialTemplate ? `${initialTemplate.name} 열기` : '새 취합 만들기'}</span>
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {errorMsg && (
              <div
                style={{
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {errorMsg}
              </div>
            )}

            <div className="form-grid-2">
              <button
                type="button"
                className={`btn ${format === 'check' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFormat('check')}
              >
                ✅ 원클릭 체크형
              </button>
              <button
                type="button"
                className={`btn ${
                  format === 'input_settlement' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setFormat('input_settlement')}
              >
                ✍️ 입력 + 정산형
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
                placeholder="예: 금요일 점심 메뉴 취합"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-desc-input">
                안내 메모 (선택)
              </label>
              <input
                id="poll-desc-input"
                type="text"
                className="input-field"
                placeholder="예: 11:30까지 입력해 주세요."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-deadline-input">
                마감 기한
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
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={requireSettlement}
                    onChange={(e) => setRequireSettlement(e.target.checked)}
                  />
                  <span>정산 계좌 안내 및 입금 완료 체크 포함</span>
                </label>

                {requireSettlement && (
                  <input
                    type="text"
                    className="input-field"
                    placeholder="예: 카카오뱅크 3333-09-XXXX (1인 11,000원)"
                    value={accountInfo}
                    onChange={(e) => setAccountInfo(e.target.value)}
                  />
                )}
              </>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={autoRemind30Min}
                onChange={(e) => setAutoRemind30Min(e.target.checked)}
              />
              <span>마감 30분 전 미완료자 자동 알림봇 큐 등록</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(e) => setSaveAsTemplate(e.target.checked)}
              />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Sparkles size={12} style={{ color: 'var(--primary)' }} />
                템플릿으로도 저장
              </span>
            </label>

            {saveAsTemplate && (
              <input
                type="text"
                className="input-field"
                placeholder="템플릿 이름"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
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
                시작하기
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
