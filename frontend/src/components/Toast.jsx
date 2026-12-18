import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ToastContext } from './ToastContext.js';

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((id) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (id, type) => {
      clearTimer(id);
      const duration = type === 'error' ? 8000 : 3600;
      const timer = window.setTimeout(() => {
        dismiss(id);
      }, duration);
      timersRef.current.set(id, timer);
    },
    [clearTimer, dismiss]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      map.forEach((t) => window.clearTimeout(t));
      map.clear();
    };
  }, []);

  const showToast = useCallback(
    (message, type = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      scheduleDismiss(id, type);
    },
    [scheduleDismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
            onMouseEnter={() => clearTimer(toast.id)}
            onMouseLeave={() => scheduleDismiss(toast.id, toast.type)}
            onFocus={() => clearTimer(toast.id)}
            onBlur={() => scheduleDismiss(toast.id, toast.type)}
            className={`pf-toast-enter pointer-events-auto flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] shadow-[0_10px_25px_-5px_rgba(24,24,22,0.16)] ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-[#991B1B] dark:border-red-900/70 dark:bg-red-950/95 dark:text-red-200'
                : 'border-line bg-[#181816] text-[#FCFBF9] dark:border-line-strong dark:bg-[#F2F0EA] dark:text-[#181816]'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-danger-ink" aria-hidden="true" />
            ) : (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#4ADE80] dark:text-[#15803D]"
                aria-hidden="true"
              />
            )}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className={`rounded p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                toast.type === 'error'
                  ? 'text-[#991B1B] hover:bg-red-100 hover:text-[#7F1D1D] dark:text-red-200 dark:hover:bg-red-900/60'
                  : 'text-[#C6C3B8] hover:bg-white/10 hover:text-white dark:text-[#52504A] dark:hover:bg-black/10 dark:hover:text-[#181816]'
              }`}
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
