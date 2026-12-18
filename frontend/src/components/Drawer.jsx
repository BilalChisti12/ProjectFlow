import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { focusFirstInteractive, handleFocusTrapKeyDown } from '../lib/a11y.js';

export function Drawer({ open, onClose, title, subtitle, headerBadge, headerActions, children }) {
  const titleId = useId();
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
      if (e.key === 'Escape') {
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
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="pf-fade-in fixed inset-0 z-50 flex justify-end bg-[#181816]/35 backdrop-blur-[2px] dark:bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="pf-drawer-enter flex h-full w-full max-w-xl flex-col border-l border-line bg-surface shadow-[0_24px_48px_-12px_rgba(24,24,22,0.22)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)] outline-none"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line bg-canvas px-5 py-4">
          <div className="min-w-0 flex-1">
            {(subtitle || headerBadge) && (
              <div className="mb-1 flex flex-wrap items-center gap-2">
                {subtitle && (
                  <div className="font-mono-tabular text-[12px] text-ink-muted">{subtitle}</div>
                )}
                {headerBadge}
              </div>
            )}
            <h2
              id={titleId}
              title={typeof title === 'string' ? title : undefined}
              className="truncate text-[16px] font-semibold text-ink"
            >
              {title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}
