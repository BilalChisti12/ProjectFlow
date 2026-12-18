import { Link } from 'react-router-dom';

const DEFAULT_COLUMNS_BY_COUNT = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 md:grid-cols-5',
};

/**
 * Unified horizontal metric strip replacing repetitive multi-card KPI templates.
 */
export function MetricRail({ items = [], columnsClass = '' }) {
  const count = items.length;
  const gridCols = columnsClass || DEFAULT_COLUMNS_BY_COUNT[count] || 'grid-cols-2 lg:grid-cols-4';
  const spanLastFullOnMobile = count > 2 && count % 2 === 1 && !columnsClass;

  return (
    <section
      className={`grid gap-px overflow-hidden rounded-lg border border-line bg-line ${gridCols}`}
    >
      {items.map((item, idx) => {
        const isTrailingOdd = spanLastFullOnMobile && idx === count - 1;
        const cellSpan = isTrailingOdd
          ? count === 5
            ? 'col-span-2 md:col-span-1'
            : 'col-span-2 lg:col-span-1'
          : '';

        const inner = (
          <div className="flex h-full flex-col justify-between px-4 py-3.5 sm:px-5">
            <div className="text-[12px] font-medium text-ink-muted">{item.label}</div>
            <div
              className={`tabular-nums mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.02em] ${
                item.valueClassName || 'text-ink'
              }`}
            >
              {item.value}
            </div>
            {item.hint && (
              <div className="mt-1.5 text-[12px] text-ink-2">{item.hint}</div>
            )}
          </div>
        );

        if (item.to) {
          return (
            <Link
              key={item.label}
              to={item.to}
              className={`block bg-surface transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${cellSpan}`}
            >
              {inner}
            </Link>
          );
        }

        return (
          <div key={item.label} className={`bg-surface ${cellSpan}`}>
            {inner}
          </div>
        );
      })}
    </section>
  );
}
