import { Eye, EyeOff, Search, X } from 'lucide-react';
import { forwardRef, useId, useState } from 'react';

const baseInputClass =
  'w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[16px] sm:text-[13.5px] text-ink placeholder:text-ink-muted transition-colors hover:border-border-hover focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:bg-rail disabled:text-ink-subtle';

export const Input = forwardRef(function Input(
  { label, error, hint, id, type = 'text', className = '', ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  const feedbackId = error || hint ? `${fieldId}-feedback` : undefined;
  const isPassword = type === 'password';
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-ink">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={ref}
          id={fieldId}
          type={isPassword && revealed ? 'text' : type}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={feedbackId}
          className={`${baseInputClass} ${isPassword ? 'pr-9' : ''} ${error ? 'border-danger-ink focus:border-danger-ink focus:ring-red-600/20' : ''} ${className}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex items-center px-2.5 text-ink-muted transition-colors hover:text-ink"
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error ? (
        <p id={feedbackId} className="text-[12px] text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={feedbackId} className="text-[12px] text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  { label, error, hint, id, rows = 3, className = '', ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  const feedbackId = error || hint ? `${fieldId}-feedback` : undefined;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-ink">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={feedbackId}
        className={`${baseInputClass} resize-y ${error ? 'border-danger-ink focus:border-danger-ink focus:ring-red-600/20' : ''} ${className}`}
        {...props}
      />
      {error ? (
        <p id={feedbackId} className="text-[12px] text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={feedbackId} className="text-[12px] text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { label, error, hint, id, children, className = '', ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  const feedbackId = error || hint ? `${fieldId}-feedback` : undefined;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-ink">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={feedbackId}
        className={`${baseInputClass} ${error ? 'border-danger-ink focus:border-danger-ink focus:ring-red-600/20' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p id={feedbackId} className="text-[12px] text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={feedbackId} className="text-[12px] text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const filterSelectClass =
  'h-9 rounded-lg border border-line-strong bg-surface px-2.5 text-[16px] sm:text-[13px] text-ink transition-colors hover:border-border-hover focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';

export function SearchInput({
  value,
  onChange,
  onClear,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
}) {
  return (
    <div className={`relative min-w-[200px] flex-1 max-w-xs ${className}`}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`h-9 w-full rounded-lg border border-line-strong bg-surface pl-9 text-[16px] sm:text-[13.5px] text-ink placeholder:text-ink-muted transition-colors hover:border-border-hover focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 ${
          value && onClear ? 'pr-8' : 'pr-3'
        }`}
      />
      {value && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-ink-muted hover:bg-rail hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
