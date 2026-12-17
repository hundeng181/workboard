import React, { useState } from 'react';
import { Edit3, Plus, X } from 'lucide-react';
import type {
  Member,
  PollItem,
  PollTemplate,
} from '../../types/board';
import {
  resolvePollPreset,
  type CanonicalPollPreset,
} from './PollsSidebar';

interface PollCreateModalProps {
  initialTemplate?: PollTemplate | null;
  editingPoll?: PollItem | null;
  templates: PollTemplate[];
  members: Member[];
  currentUserId: string;
  onSavePoll: (poll: PollItem) => void;
  onClose: () => void;
}

const PRESET_OPTIONS: Array<{
  id: CanonicalPollPreset;
  label: string;
  swatch: string;
  defaultDutch: boolean;
  defaultHours: number;
  titlePlaceholder: string;
  defaultDescription: string;
}> = [
  {
    id: 'summary',
    label: '종합',
    swatch: '#2f855a',
    defaultDutch: false,
    defaultHours: 6,
    titlePlaceholder: '예: 이번 주 보안·시설 점검 확인',
    defaultDescription:
      '공지 내용을 확인하거나 항목을 수행한 뒤 하단 [참여완료] 배지를 눌러 완료 표시해 주세요.',
  },
  {
    id: 'vote',
    label: '투표',
    swatch: '#2e6796',
    defaultDutch: false,
    defaultHours: 24,
    titlePlaceholder: '예: 월말 팀 저녁 모임 참석 투표',
    defaultDescription:
      '항목을 펼쳐 우측 투표 선택지 중 본인의 의견을 선택해 주세요. 선택 시 자동으로 완료 처리됩니다.',
  },
  {
    id: 'dutch',
    label: 'N빵',
    swatch: '#b76e18',
    defaultDutch: true,
    defaultHours: 12,
    titlePlaceholder: '예: 금요일 점심 단체주문 N빵 정산',
    defaultDescription:
      '[계좌] 버튼을 눌러 계좌번호를 복사하고 1인 정산 금액 송금 후 [참여완료]로 변경해 주세요.',
  },
];

function toLocalDatetimeInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function resolveTemplatePreset(tpl?: PollTemplate | null): CanonicalPollPreset {
  if (!tpl) return 'summary';
  if (tpl.category === 'dutch' || tpl.requireSettlement) return 'dutch';
  if (tpl.category === 'vote' || tpl.category === 'attend') return 'vote';
  return 'summary';
}

export const PollCreateModal: React.FC<PollCreateModalProps> = ({
  initialTemplate,
  editingPoll,
  members,
  currentUserId,
  onSavePoll,
  onClose,
}) => {
  const initialPreset: CanonicalPollPreset = editingPoll
    ? resolvePollPreset(editingPoll)
    : resolveTemplatePreset(initialTemplate);

  const presetConfig =
    PRESET_OPTIONS.find((p) => p.id === initialPreset) ?? PRESET_OPTIONS[0];

  const defaultHours =
    initialTemplate?.defaultHoursUntilDeadline ?? presetConfig.defaultHours;
  const initialDeadline = editingPoll
    ? toLocalDatetimeInputValue(new Date(editingPoll.deadline))
    : toLocalDatetimeInputValue(
        new Date(Date.now() + defaultHours * 3600 * 1000)
      );

  const [preset, setPreset] = useState<CanonicalPollPreset>(initialPreset);
  const [title, setTitle] = useState<string>(
    editingPoll?.title ?? initialTemplate?.title ?? ''
  );
  const [description, setDescription] = useState<string>(
    editingPoll?.description ??
      initialTemplate?.description ??
      presetConfig.defaultDescription
  );
  const [isDescTouched, setIsDescTouched] = useState<boolean>(
    Boolean(editingPoll?.description)
  );
  const [voteOptionsText, setVoteOptionsText] = useState<string>(() => {
    const opts = editingPoll?.voteOptions ?? initialTemplate?.voteOptions;
    return opts && opts.length > 0 ? opts.join(', ') : '찬성 / 참석, 반대 / 불참';
  });
  const [deadlineLocal, setDeadlineLocal] = useState<string>(initialDeadline);
  const [requireSettlement, setRequireSettlement] = useState<boolean>(
    editingPoll
      ? Boolean(editingPoll.requireSettlement)
      : initialTemplate
        ? Boolean(initialTemplate.requireSettlement)
        : initialPreset === 'dutch'
  );
  const [accountInfo, setAccountInfo] = useState<string>(
    editingPoll?.accountInfo ?? initialTemplate?.accountInfo ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectPreset = (opt: (typeof PRESET_OPTIONS)[number]) => {
    setPreset(opt.id);
    setRequireSettlement(opt.defaultDutch);
    if (!isDescTouched) {
      setDescription(opt.defaultDescription);
    }
    if (!editingPoll) {
      setDeadlineLocal(
        toLocalDatetimeInputValue(
          new Date(Date.now() + opt.defaultHours * 3600 * 1000)
        )
      );
    }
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

    const parsedVoteOptions =
      preset === 'vote'
        ? voteOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    if (preset === 'vote' && (!parsedVoteOptions || parsedVoteOptions.length < 2)) {
      setErrorMsg('투표 선택지를 쉼표(,)로 구분해 2개 이상 입력해 주세요.');
      return;
    }

    const needAccount = preset === 'dutch' || requireSettlement;
    if (needAccount && !accountInfo.trim()) {
      setErrorMsg('N빵 정산 계좌 및 금액 정보를 입력해 주세요.');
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
      id:
        editingPoll?.id ??
        `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: preset,
      title: title.trim(),
      description: description.trim() || undefined,
      voteOptions: parsedVoteOptions,
      format: needAccount ? 'input_settlement' : 'check',
      deadline: parsedDeadline.toISOString(),
      requireSettlement: needAccount,
      accountInfo: needAccount ? accountInfo.trim() : undefined,
      autoRemind30Min: editingPoll?.autoRemind30Min ?? true,
      isArchived: editingPoll?.isArchived ?? false,
      createdAt: editingPoll?.createdAt ?? new Date().toISOString(),
      createdBy: editingPoll?.createdBy ?? currentUserId,
      responses: baseResponses,
    };

    onSavePoll(savedPoll);
  };

  const activePresetMeta =
    PRESET_OPTIONS.find((p) => p.id === preset) ?? PRESET_OPTIONS[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 368 }}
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
            <span>{editingPoll ? '종합 항목 수정' : '종합 항목 추가'}</span>
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
          >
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

            {/* 기본 프리셋 3종 (종합 / 투표 / N빵) */}
            <div className="form-field">
              <span className="form-label">기본 프리셋 선택 (3종)</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                }}
              >
                {PRESET_OPTIONS.map((opt) => {
                  const selected = preset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      id={`btn-preset-${opt.id}`}
                      type="button"
                      onClick={() => handleSelectPreset(opt)}
                      style={{
                        height: 30,
                        borderRadius: 6,
                        border: selected
                          ? `2px solid ${opt.swatch}`
                          : '1px solid var(--border-default)',
                        background: selected ? opt.swatch : 'var(--card-bg)',
                        color: selected ? '#ffffff' : 'var(--text-secondary)',
                        fontSize: 12,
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
                이름 (헤더 제목) *
              </label>
              <input
                id="poll-title-input"
                type="text"
                className="input-field"
                placeholder={activePresetMeta.titlePlaceholder}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="poll-desc-input">
                설명 · 참여 방법 (펼쳤을 때 우측 그리드에 표시)
              </label>
              <textarea
                id="poll-desc-input"
                className="textarea-field"
                rows={2}
                placeholder="이게 무슨 종합이고 어떻게 참여하는지 적어 주세요"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setIsDescTouched(true);
                }}
              />
            </div>

            {preset === 'vote' && (
              <div className="form-field">
                <label className="form-label" htmlFor="poll-vote-options-input">
                  투표 선택지 (쉼표로 구분)
                </label>
                <input
                  id="poll-vote-options-input"
                  type="text"
                  className="input-field"
                  placeholder="예: 참석 (고기), 참석 (한식), 불참"
                  value={voteOptionsText}
                  onChange={(e) => setVoteOptionsText(e.target.value)}
                />
              </div>
            )}

            {(preset === 'dutch' || requireSettlement) && (
              <div className="form-field">
                <label className="form-label" htmlFor="poll-account-input">
                  N빵 정산 계좌 · 1인 금액 *
                </label>
                <input
                  id="poll-account-input"
                  type="text"
                  className="input-field"
                  placeholder="예: 카카오뱅크 3333-09-1234567 (이서연) · 1인 11,000원"
                  value={accountInfo}
                  onChange={(e) => setAccountInfo(e.target.value)}
                />
              </div>
            )}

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
          </div>

          <div className="modal-footer">
            <span />
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={onClose}
              >
                취소
              </button>
              <button
                id="btn-save-poll"
                type="submit"
                className="btn btn-primary btn-xs"
              >
                {editingPoll ? '수정 저장' : '추가'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
