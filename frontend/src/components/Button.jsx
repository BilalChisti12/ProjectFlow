import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-accent-btn text-white border border-transparent hover:bg-accent-btn-hover active:bg-accent-btn-active shadow-2xs',
  secondary:
    'bg-surface text-ink border border-line-strong hover:bg-rail hover:border-border-hover active:bg-hover',
  ghost:
    'bg-transparent text-ink-2 border border-transparent hover:bg-hover/80 hover:text-ink active:bg-active-nav',
  danger:
    'bg-danger-btn text-white border border-transparent hover:bg-[#991B1B] dark:hover:bg-red-700 active:bg-[#7F1D1D] shadow-2xs',
};

const SIZES = {
  xs: 'h-7 px-2.5 text-[12px] gap-1',
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-9 px-3.5 text-[13.5px] gap-2',
  lg: 'h-10 px-4 text-[14px] gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex cursor-pointer items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
