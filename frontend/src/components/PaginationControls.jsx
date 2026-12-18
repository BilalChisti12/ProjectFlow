import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button.jsx';

export function PaginationControls({ meta, page, onPageChange, className = '' }) {
  if (!meta || (meta.totalPages || 1) <= 1) return null;

  const currentPage = meta.page || page || 1;
  const totalPages = meta.totalPages || 1;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[12.5px] text-ink-muted ${className}`}
    >
      <div className="tabular-nums">
        Page <strong className="font-medium text-ink">{currentPage}</strong> of{' '}
        <strong className="font-medium text-ink">{totalPages}</strong>
        {typeof meta.total === 'number' ? ` · ${meta.total} items` : ''}
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Previous
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
