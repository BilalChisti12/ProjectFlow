import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button.jsx';

export function LoadingSkeleton({ rows = 4, variant = 'list' }) {
  if (variant === 'dashboard') {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-6 w-56 animate-pulse rounded-md bg-line" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-rail" />
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-24 animate-pulse rounded-lg bg-rail" />
            <div className="h-8 w-28 animate-pulse rounded-lg bg-line" />
          </div>
        </div>
        <div className="h-20 animate-pulse rounded-lg border border-line bg-surface" />
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="h-56 animate-pulse rounded-lg border border-line bg-surface" />
            <div className="h-44 animate-pulse rounded-lg border border-line bg-surface" />
          </div>
          <div className="space-y-4 lg:col-span-4">
            <div className="h-40 animate-pulse rounded-lg bg-rail" />
            <div className="h-44 animate-pulse rounded-lg bg-rail" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface"
      aria-busy="true"
      aria-label="Loading content"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex h-13 w-full items-center justify-between gap-4 px-4"
        >
          <div className="flex items-center gap-3">
            <div className="h-3.5 w-14 animate-pulse rounded bg-line" />
            <div className="h-3.5 w-44 max-w-[40vw] animate-pulse rounded bg-rail" />
          </div>
          <div className="h-5 w-16 animate-pulse rounded-full bg-rail" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, headingAs = 'h2' }) {
  const Heading = headingAs;
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-subtle/60 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink-muted">
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </div>
      )}
      <Heading className="text-[15px] font-semibold text-ink">{title}</Heading>
      {description && (
        <p className="mt-1 max-w-md text-[13px] leading-relaxed text-ink-2">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorRetry({ message = 'Unable to load data.', onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50/50 px-6 py-10 text-center dark:border-red-900/60 dark:bg-red-950/30"
    >
      <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-danger-ink dark:bg-red-950/80">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="text-[13.5px] font-medium text-ink">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-3.5">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}
