import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { focusFirstInteractive, handleFocusTrapKeyDown } from '../lib/a11y.js';

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
  closeOnBackdrop = true,
  closeOnEscape = true,
}) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      focusFirstInteractive(panelRef.current);
    });

    const handleKey = (e) => {
      if (e.key === 'Escape' && closeOnEscape) {
        onCloseRef.current?.();
        return;
      }
      handleFocusTrapKeyDown(e, panelRef.current);
    };

    const handleFocusIn = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        focusFirstInteractive(panelRef.current);
      }
    };

    window.addEventListener('keydown', handleKey);
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('focusin', handleFocusIn);
      document.body.style.overflow = prevOverflow;
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    };
  }, [open, closeOnEscape]);

  if (!open) return null;

  return (
    <div
      className="pf-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#181816]/40 p-4 backdrop-blur-[2px] dark:bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`pf-modal-enter flex max-h-[calc(100vh-2rem)] w-full flex-col ${maxWidth} rounded-xl border border-line bg-canvas shadow-[0_20px_50px_-12px_rgba(24,24,22,0.22)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)] outline-none`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 rounded-t-xl border-b border-line bg-surface px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[16px] font-semibold text-ink">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-0.5 text-[13px] text-ink-2">
                {description}
              </p>
            )}
          </div>
          {closeOnEscape && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="shrink-0 rounded-md p-2 text-ink-muted transition-colors hover:bg-rail hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="overflow-y-auto rounded-b-xl bg-surface px-5 py-5">{children}</div>
      </div>
    </div>
  );
}
