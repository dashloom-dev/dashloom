'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { translateDashboard } from './dashboard-translations';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  eyebrow?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'default';
  pending?: boolean;
  zh?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
};

const FOCUSABLE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function ConfirmDialog({
  open,
  title,
  description,
  eyebrow = 'CONFIRM ACTION',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  pending = false,
  zh,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCancelRef = useRef(onCancel);
  const pendingRef = useRef(pending);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frameId = window.requestAnimationFrame(() => {
      cancelButtonRef.current?.focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!pendingRef.current) {
          event.preventDefault();
          onCancelRef.current();
        }
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frameId);
      document.removeEventListener('keydown', onKeyDown);
      const restoreTarget = previousFocusRef.current;
      previousFocusRef.current = null;
      if (restoreTarget && restoreTarget.isConnected) {
        window.requestAnimationFrame(() => restoreTarget.focus());
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const chinese = zh ?? document.documentElement.lang.toLowerCase().startsWith('zh');
  const localize = (value: string) => (chinese ? translateDashboard(value) : value);
  const portalTarget = document.querySelector('.product-app') || document.body;

  return createPortal(
    <div
      className="confirm-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-tone={tone}
      >
        <span className="confirm-dialog-eyebrow">{localize(eyebrow)}</span>
        <h2 id={titleId}>{localize(title)}</h2>
        <p id={descriptionId}>{localize(description)}</p>
        <div className="confirm-dialog-actions">
          <button
            ref={cancelButtonRef}
            className="app-secondary"
            type="button"
            disabled={pending}
            onClick={onCancel}
          >
            {localize(cancelLabel)}
          </button>
          <button
            className="confirm-dialog-confirm"
            type="button"
            disabled={pending}
            onClick={onConfirm}
          >
            {localize(confirmLabel)}
          </button>
        </div>
      </section>
    </div>,
    portalTarget,
  );
}
