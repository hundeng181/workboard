import React, { useState } from 'react';
import { Palette, Trash2, X } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';

interface ScheduleModalProps {
  initialItem?: ScheduleItem | null;
  defaultMemberId: string;
  defaultDateKey: string;
  members: Member[];
  layers: ScheduleLayer[];
  canEdit: boolean;
  currentUserId: string;
  onSave: (item: ScheduleItem) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  initialItem,
  defaultMemberId,
  defaultDateKey,
  members,
  layers,
  canEdit,
  currentUserId,
  onSave,
  onDelete,
  onClose,
}) => {
  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const sortedLayers = layers.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const initialMemberId = initialItem?.memberId ?? defaultMemberId;
  const defaultLayerForMember =
    initialMemberId === COMMON_ROW_ID
      ? sortedLayers.find((l) => l.isCommonDefault)?.id ?? sortedLayers[0]?.id ?? ''
      : sortedLayers[0]?.id ?? '';

  const [memberId, setMemberId] = useState<string>(initialMemberId);
  const [layerId, setLayerId] = useState<string>(
    initialItem?.layerId ?? defaultLayerForMember
  );
  const [title, setTitle] = useState<string>(initialItem?.title ?? '');
  const [date, setDate] = useState<string>(initialItem?.date ?? defaultDateKey);
  const [endDate, setEndDate] = useState<string>(initialItem?.endDate ?? '');
  const [timeNote, setTimeNote] = useState<string>(initialItem?.timeNote ?? '');
  const [absenceMode, setAbsenceMode] = useState<'default' | 'absent' | 'present'>(
    initialItem?.isAbsenceOverride === true
      ? 'absent'
      : initialItem?.isAbsenceOverride === false
        ? 'present'
        : 'default'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedLayer = sortedLayers.find((l) => l.id === layerId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    if (endDate && endDate < date) {
      setErrorMsg('종료일은 시작일보다 빠를 수 없습니다.');
      return;
    }

    const finalTitle = title.trim() || selectedLayer?.name || '일정';

    const payload: ScheduleItem = {
      id: initialItem?.id ?? `sch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      memberId,
      layerId,
      title: finalTitle,
      date,
      endDate: endDate && endDate > date ? endDate : undefined,
      timeNote: timeNote.trim() || undefined,
      isAbsenceOverride:
        memberId === COMMON_ROW_ID
          ? false
          : absenceMode === 'absent'
            ? true
            : absenceMode === 'present'
              ? false
              : undefined,
      createdBy: initialItem?.createdBy ?? currentUserId,
    };

    onSave(payload);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-modal-title"
      >
        <div className="modal-header">
          <h2 id="schedule-modal-title" className="modal-title">
            <Palette size={16} style={{ color: 'var(--primary)' }} />
            <span>{initialItem ? '네모칸 일정 수정' : '네모칸 색상 지정'}</span>
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="닫기"
          >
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

            {/* 원탭 색상 카테고리 선택 */}
            <div className="form-field">
              <span className="form-label">네모칸 색상 선택</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {sortedLayers.map((l) => {
                  const selected = l.id === layerId;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setLayerId(l.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: selected
                          ? `2px solid ${l.colorHex}`
                          : '1px solid var(--border-default)',
                        background: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                        fontWeight: selected ? 700 : 600,
                        fontSize: 12.5,
                      }}
                    >
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          backgroundColor: l.colorHex,
                          flexShrink: 0,
                        }}
                      />
                      <span>{l.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="sch-member">
                대상
              </label>
              <select
                id="sch-member"
                className="select-field"
                disabled={!canEdit}
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                <option value={COMMON_ROW_ID}>공통</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label" htmlFor="sch-date">
                  시작일
                </label>
                <input
                  id="sch-date"
                  type="date"
                  className="input-field"
                  disabled={!canEdit}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="sch-end-date">
                  종료일 (연속일 선택)
                </label>
                <input
                  id="sch-end-date"
                  type="date"
                  className="input-field"
                  disabled={!canEdit}
                  min={date}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="sch-title">
                일정 메모 (선택 · 비워두면 '{selectedLayer?.name}' 저장)
              </label>
              <input
                id="sch-title"
                type="text"
                className="input-field"
                disabled={!canEdit}
                placeholder={`예: ${selectedLayer?.description ?? '세부 내용'}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label" htmlFor="sch-time">
                  시간 / 장소 (선택)
                </label>
                <input
                  id="sch-time"
                  type="text"
                  className="input-field"
                  disabled={!canEdit}
                  placeholder="예: 14:00~16:00"
                  value={timeNote}
                  onChange={(e) => setTimeNote(e.target.value)}
                />
              </div>

              {memberId !== COMMON_ROW_ID && (
                <div className="form-field">
                  <label className="form-label" htmlFor="sch-absence">
                    가용 인원 집계
                  </label>
                  <select
                    id="sch-absence"
                    className="select-field"
                    disabled={!canEdit}
                    value={absenceMode}
                    onChange={(e) =>
                      setAbsenceMode(e.target.value as 'default' | 'absent' | 'present')
                    }
                  >
                    <option value="default">
                      기본 ({selectedLayer?.countsAsAbsence ? '부재 제외' : '가용 포함'})
                    </option>
                    <option value="absent">부재로 제외</option>
                    <option value="present">가용 인원 포함</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <div>
              {canEdit && initialItem && (
                <button
                  type="button"
                  className="btn btn-danger btn-xs"
                  onClick={() => onDelete(initialItem.id)}
                >
                  <Trash2 size={13} />
                  <span>삭제</span>
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onClose}>
                취소
              </button>
              {canEdit && (
                <button type="submit" className="btn btn-primary btn-xs">
                  저장
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
