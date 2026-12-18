export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function extractCalendarDateParts(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const isoDateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.000)?Z)?$/);
    if (isoDateOnly) {
      return {
        year: Number(isoDateOnly[1]),
        month: Number(isoDateOnly[2]),
        day: Number(isoDateOnly[3]),
        isDateOnly: true,
      };
    }
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    isDateOnly: false,
    date,
  };
}

export function formatDateInputValue(value) {
  const parts = extractCalendarDateParts(value);
  if (!parts) return '';
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function formatRelativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(value);
}

export function isDueToday(dueDate, status) {
  if (!dueDate || status === 'COMPLETED' || status === 'DONE') return false;
  const parts = extractCalendarDateParts(dueDate);
  if (!parts) return false;
  const now = new Date();
  return (
    parts.year === now.getFullYear() &&
    parts.month === now.getMonth() + 1 &&
    parts.day === now.getDate()
  );
}

export function isOverdue(dueDate, status) {
  if (!dueDate || status === 'COMPLETED' || status === 'DONE') return false;
  const parts = extractCalendarDateParts(dueDate);
  if (!parts) return false;
  if (parts.isDateOnly) {
    const now = new Date();
    const todayKey =
      now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    const dueKey = parts.year * 10000 + parts.month * 100 + parts.day;
    return dueKey < todayKey;
  }
  return parts.date.getTime() < Date.now() && !isDueToday(dueDate, status);
}

export function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
