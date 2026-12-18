import { getInitials } from '../lib/formatters.js';

const SIZE_MAP = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-6 w-6 text-[11px]',
  md: 'h-8 w-8 text-[12px]',
  lg: 'h-10 w-10 text-[13.5px]',
};

export function Avatar({ name, color = '#1E40AF', size = 'sm', className = '' }) {
  return (
    <span
      title={name}
      aria-label={name}
      style={{ backgroundColor: color || '#1E40AF' }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white select-none ${SIZE_MAP[size] || SIZE_MAP.sm} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}
