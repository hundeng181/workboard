import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  message: string;
  subMessage?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  message,
  subMessage,
  confirmLabel = '확인',
  cancelLabel = '취소',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  return (
    <div className="confirm-backdrop" onClick={onCancel}>
      <div
        className="confirm-dialog-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-dialog-head">
          <span
            className={`confirm-dialog-icon ${
              variant === 'danger'
                ? 'confirm-dialog-icon--danger'
                : 'confirm-dialog-icon--primary'
            }`}
          >
            <AlertTriangle size={15} />
          </span>
          <h3 id="confirm-dialog-title" className="confirm-dialog-title">
            {title}
          </h3>
        </div>

        <div id="confirm-dialog-desc" className="confirm-dialog-body">
          <p className="confirm-dialog-msg">{message}</p>
          {subMessage && <p className="confirm-dialog-sub">{subMessage}</p>}
        </div>

        <div className="confirm-dialog-actions">
          <button
            id="btn-confirm-cancel"
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            id="btn-confirm-ok"
            type="button"
            className={`btn btn-xs ${
              variant === 'danger' ? 'btn-danger-solid' : 'btn-primary'
            }`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
