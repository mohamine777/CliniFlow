'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cf-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cf-modal-title"
        className={`cf-modal cf-modal-${size}`}
      >
        <div className="cf-modal-head">
          <div>
            <h2 id="cf-modal-title" className="cf-modal-title">
              {title}
            </h2>
            {description && <p className="cf-modal-desc">{description}</p>}
          </div>
          <button
            type="button"
            className="cf-icon-btn"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        {children && <div className="cf-modal-body">{children}</div>}
        {footer && <div className="cf-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
