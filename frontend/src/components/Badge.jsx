import {
  MILESTONE_STATUS_META,
  PROJECT_HEALTH_META,
  PROJECT_STATUS_META,
  ROLE_LABELS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  shouldShowProjectHealth,
} from '../constants/enums.js';

export function StatusDotBadge({ status, type = 'task' }) {
  const meta =
    type === 'project'
      ? PROJECT_STATUS_META[status] || PROJECT_STATUS_META.ACTIVE
      : TASK_STATUS_META[status] || TASK_STATUS_META.TODO;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ${meta.bg} ${meta.text}`}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: meta.dot }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

export function HealthBadge({ health }) {
  const meta = PROJECT_HEALTH_META[health] || PROJECT_HEALTH_META.ON_TRACK;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ${meta.bg} ${meta.text}`}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: meta.dot }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

export function ProjectStatusBadges({ status, health }) {
  return (
    <>
      <StatusDotBadge status={status} type="project" />
      {shouldShowProjectHealth(status, health) && <HealthBadge health={health} />}
    </>
  );
}

export function MilestoneBadge({ status }) {
  const meta = MILESTONE_STATUS_META[status] || MILESTONE_STATUS_META.PLANNED;
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ${meta.bg} ${meta.text}`}
    >
      {meta.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const meta = TASK_PRIORITY_META[priority] || TASK_PRIORITY_META.MEDIUM;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${meta.badge}`}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: meta.dot }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

export function RoleBadge({ role }) {
  const label = ROLE_LABELS[role] || role;
  const tone =
    role === 'ADMIN'
      ? 'border-accent-border bg-accent-soft text-accent-ink'
      : role === 'PROJECT_MANAGER'
        ? 'border-[#B8D7DC] bg-[#EDF6F8] text-[#115E67] dark:border-teal-800/70 dark:bg-teal-950/60 dark:text-teal-300'
        : role === 'TEAM_LEAD'
          ? 'border-violet-200 bg-violet-50/90 text-[#5B21B6] dark:border-violet-800/70 dark:bg-violet-950/60 dark:text-violet-300'
          : 'border-line bg-rail text-ink-2';

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${tone}`}
    >
      {label}
    </span>
  );
}
