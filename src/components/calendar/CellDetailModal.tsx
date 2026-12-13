import React from 'react';
import { Calendar, Clock, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  COMMON_ROW_ID,
  type Member,
  type ScheduleItem,
  type ScheduleLayer,
} from '../../types/board';
import { hexToSoftTint, isScheduleAbsence, parseDateKey } from '../../utils/dateUtils';

interface CellDetailModalProps {
  memberId: string;
  dateKey: string;
  items: ScheduleItem[];
  members: Member[];
  layers: ScheduleLayer[];
  canEdit: boolean;
  onEditItem: (item: ScheduleItem) => void;
  onDeleteItem: (id: string) => void;
  onAddNewOnCell: (memberId: string, dateKey: string) => void;
  onClose: () => void;
}

const KOR_DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

export const CellDetailModal: React.FC<CellDetailModalProps> = ({
  memberId,
  dateKey,
  items,
  members,
  layers,
  canEdit,
  onEditItem,
  onDeleteItem,
  onAddNewOnCell,
  onClose,
}) => {
  const d = parseDateKey(dateKey);
  const dateTitle = `${d.getMonth() + 1}월 ${d.getDate()}일 (${KOR_DAYS[d.getDay()]})`;
  const member = members.find((m) => m.id === memberId);
  const targetLabel = memberId === COMMON_ROW_ID ? '공통 일정' : member?.name ?? '';

  const layerMap = new Map(layers.map((l) => [l.id, l]));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 360 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cell-detail-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="cell-detail-title" className="modal-title">
              <Calendar size={15} style={{ color: 'var(--primary)' }} />
              <span>
                {targetLabel} · {dateTitle}
              </span>
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="닫기"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 8 }}>
          {items.map((item) => {
            const layer = layerMap.get(item.layerId);
            const color = layer?.colorHex ?? '#3b82f6';
            const isAbsent = isScheduleAbsence(item, layerMap);

            return (
              <div
                key={item.id}
                style={{
                  border: `1px solid ${hexToSoftTint(color, 0.35)}`,
                  background: hexToSoftTint(color, 0.1),
                  borderRadius: 'var(--radius-sm)',
                  padding: '9px 11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 3,
                        backgroundColor: color,
                        display: 'inline-block',
                      }}
                    />
                    {layer?.name ?? '일정'}
                    {memberId !== COMMON_ROW_ID && isAbsent && (
                      <span
                        style={{
                          padding: '0 5px',
                          borderRadius: 4,
                          background: 'var(--danger-soft)',
                          color: 'var(--danger)',
                          fontSize: 10,
                        }}
                      >
                        부재
                      </span>
                    )}
                  </span>

                  {canEdit && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        style={{ padding: '2px 6px', fontSize: 10.5 }}
                        onClick={() => onEditItem(item)}
                      >
                        <Edit3 size={11} />
                        <span>수정</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        style={{ padding: '2px 5px' }}
                        onClick={() => onDeleteItem(item.id)}
                        aria-label="삭제"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {item.title}
                </div>

                {(item.timeNote || (item.endDate && item.endDate > item.date)) && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Clock size={12} style={{ color: 'var(--text-muted)' }} />
                    {item.endDate && item.endDate > item.date && (
                      <span>
                        {item.date.slice(5).replace('-', '.')} ~{' '}
                        {item.endDate.slice(5).replace('-', '.')}
                      </span>
                    )}
                    {item.timeNote && <span>{item.timeNote}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary btn-xs" onClick={onClose}>
            닫기
          </button>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => onAddNewOnCell(memberId, dateKey)}
            >
              <Plus size={12} />
              <span>색상 일정 추가</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
