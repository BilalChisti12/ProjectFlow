export const WORKSPACE_ROLES = ['ADMIN', 'EMPLOYEE'];

export const PROJECT_ROLES = ['PROJECT_MANAGER', 'TEAM_LEAD', 'MEMBER'];

export const ROLES = WORKSPACE_ROLES;

export const ROLE_LABELS = {
  ADMIN: 'Administrator',
  EMPLOYEE: 'Employee',
  PROJECT_MANAGER: 'Project Manager',
  TEAM_LEAD: 'Team Lead',
  MEMBER: 'Team Member',
};

export const PROJECT_STATUSES = [
  'PLANNING',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'ARCHIVED',
];

export const PROJECT_STATUS_META = {
  PLANNING: {
    label: 'Planning',
    dot: 'var(--pf-text-muted)',
    bg: 'bg-rail',
    text: 'text-ink-2',
  },
  ACTIVE: {
    label: 'Active',
    dot: 'var(--pf-success)',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
  ON_HOLD: {
    label: 'On Hold',
    dot: 'var(--pf-warning)',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  COMPLETED: {
    label: 'Completed',
    dot: 'var(--pf-accent)',
    bg: 'bg-accent-soft',
    text: 'text-accent-ink',
  },
  ARCHIVED: {
    label: 'Archived',
    dot: 'var(--pf-text-subtle)',
    bg: 'bg-rail',
    text: 'text-ink-muted',
  },
};

export const PROJECT_HEALTH_META = {
  ON_TRACK: {
    label: 'On Track',
    dot: 'var(--pf-success)',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
  AT_RISK: {
    label: 'At Risk',
    dot: 'var(--pf-warning)',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  DELAYED: {
    label: 'Delayed',
    dot: 'var(--pf-danger)',
    bg: 'bg-red-50/90 dark:bg-red-950/60',
    text: 'text-[#991B1B] dark:text-red-300',
  },
  COMPLETED: {
    label: 'Completed',
    dot: 'var(--pf-accent)',
    bg: 'bg-accent-soft',
    text: 'text-accent-ink',
  },
};

/**
 * Omit the health pill when a project is inactive/completed or when its label
 * duplicates the project status pill (e.g. Completed + Completed).
 */
export function shouldShowProjectHealth(status, health) {
  if (!health) return false;
  if (status === 'COMPLETED' || status === 'ARCHIVED') return false;
  if (health === status) return false;
  const statusLabel = PROJECT_STATUS_META[status]?.label;
  const healthLabel = PROJECT_HEALTH_META[health]?.label;
  if (statusLabel && healthLabel && statusLabel === healthLabel) return false;
  return true;
}

export const TASK_STATUSES = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'COMPLETED',
  'BLOCKED',
];

export const TASK_STATUS_META = {
  BACKLOG: { label: 'Backlog', dot: 'var(--pf-text-subtle)', bg: 'bg-rail', text: 'text-ink-2' },
  TODO: { label: 'To Do', dot: 'var(--pf-text-muted)', bg: 'bg-rail', text: 'text-ink' },
  IN_PROGRESS: {
    label: 'In Progress',
    dot: 'var(--pf-progress)',
    bg: 'bg-blue-50/90 dark:bg-blue-950/60',
    text: 'text-[#1E40AF] dark:text-blue-300',
  },
  IN_REVIEW: {
    label: 'In Review',
    dot: 'var(--pf-review)',
    bg: 'bg-violet-50/90 dark:bg-violet-950/60',
    text: 'text-[#5B21B6] dark:text-violet-300',
  },
  CHANGES_REQUESTED: {
    label: 'Changes Requested',
    dot: 'var(--pf-warning)',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  COMPLETED: {
    label: 'Completed',
    dot: 'var(--pf-success)',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
  BLOCKED: {
    label: 'Blocked',
    dot: 'var(--pf-danger)',
    bg: 'bg-red-50/90 dark:bg-red-950/60',
    text: 'text-[#991B1B] dark:text-red-300',
  },
};

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const TASK_PRIORITY_META = {
  LOW: {
    label: 'Low',
    dot: 'var(--pf-text-subtle)',
    color: 'text-ink-muted',
    badge: 'bg-rail text-ink-2',
  },
  MEDIUM: {
    label: 'Medium',
    dot: 'var(--pf-progress)',
    color: 'text-progress-ink',
    badge: 'bg-accent-soft text-accent-ink',
  },
  HIGH: {
    label: 'High',
    dot: 'var(--pf-warning)',
    color: 'text-warning-ink',
    badge: 'bg-amber-50/90 text-[#92400E] dark:bg-amber-950/60 dark:text-amber-300',
  },
  URGENT: {
    label: 'Urgent',
    dot: 'var(--pf-danger)',
    color: 'text-danger-ink',
    badge: 'bg-red-50/90 text-[#991B1B] dark:bg-red-950/60 dark:text-red-300',
  },
};

export const MILESTONE_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED'];

export const MILESTONE_STATUS_META = {
  PLANNED: { label: 'Planned', bg: 'bg-rail', text: 'text-ink-2' },
  IN_PROGRESS: { label: 'In Progress', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  COMPLETED: {
    label: 'Completed',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
};

export const RESOURCE_REQUEST_TYPES = [
  { value: 'ADDITIONAL_RESOURCE', label: 'Additional Resource' },
  { value: 'REASSIGNMENT', label: 'Member Reassignment' },
  { value: 'ESCALATION', label: 'Escalation' },
];

export const RESOURCE_REQUEST_TYPE_LABELS = {
  ADDITIONAL_RESOURCE: 'Additional Resource',
  REASSIGNMENT: 'Member Reassignment',
  ESCALATION: 'Escalation',
};

export const RESOURCE_REQUEST_STATUS_META = {
  PENDING: {
    label: 'Pending',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  APPROVED: {
    label: 'Approved',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
  REJECTED: {
    label: 'Declined',
    bg: 'bg-red-50/90 dark:bg-red-950/60',
    text: 'text-[#991B1B] dark:text-red-300',
  },
  RESOLVED: { label: 'Resolved', bg: 'bg-accent-soft', text: 'text-accent-ink' },
};

export const ANNOUNCEMENT_SCOPE_META = {
  WORKSPACE: { label: 'Workspace', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  PROJECT: { label: 'Project', bg: 'bg-rail', text: 'text-ink-2' },
  TEAM: {
    label: 'Team',
    bg: 'bg-violet-50/90 dark:bg-violet-950/60',
    text: 'text-[#5B21B6] dark:text-violet-300',
  },
};

export const NOTIFICATION_TYPE_META = {
  PROJECT_ASSIGNED: { label: 'Project Assigned', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  TASK_ASSIGNED: { label: 'Task Assigned', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  DEADLINE_APPROACHING: {
    label: 'Deadline Soon',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  TASK_OVERDUE: {
    label: 'Task Overdue',
    bg: 'bg-red-50/90 dark:bg-red-950/60',
    text: 'text-[#991B1B] dark:text-red-300',
  },
  REVIEW_SUBMITTED: {
    label: 'Review Requested',
    bg: 'bg-violet-50/90 dark:bg-violet-950/60',
    text: 'text-[#5B21B6] dark:text-violet-300',
  },
  REVIEW_APPROVED: {
    label: 'Review Approved',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/60',
    text: 'text-[#166534] dark:text-emerald-300',
  },
  CHANGES_REQUESTED: {
    label: 'Changes Requested',
    bg: 'bg-amber-50/90 dark:bg-amber-950/60',
    text: 'text-[#92400E] dark:text-amber-300',
  },
  COMMENT_ADDED: { label: 'New Comment', bg: 'bg-rail', text: 'text-ink-2' },
  ANNOUNCEMENT: { label: 'Announcement', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  EXTENSION_DECISION: { label: 'Deadline Decision', bg: 'bg-accent-soft', text: 'text-accent-ink' },
  ESCALATION: {
    label: 'Blocker Escalation',
    bg: 'bg-red-50/90 dark:bg-red-950/60',
    text: 'text-[#991B1B] dark:text-red-300',
  },
  RESOURCE_REQUEST: {
    label: 'Resource Request',
    bg: 'bg-violet-50/90 dark:bg-violet-950/60',
    text: 'text-[#5B21B6] dark:text-violet-300',
  },
};

export const ACTIVITY_ACTION_META = {
  WORKSPACE_UPDATED: { label: 'Workspace Updated', tone: 'bg-rail text-ink-2' },
  EMPLOYEE_CREATED: { label: 'Employee Created', tone: 'bg-accent-soft text-accent-ink' },
  EMPLOYEE_UPDATED: { label: 'Employee Updated', tone: 'bg-rail text-ink-2' },
  EMPLOYEE_DEACTIVATED: {
    label: 'Employee Deactivated',
    tone: 'bg-red-50/90 text-[#991B1B] dark:bg-red-950/60 dark:text-red-300',
  },
  EMPLOYEE_ACTIVATED: {
    label: 'Employee Activated',
    tone: 'bg-emerald-50/90 text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  MEMBER_ADDED: { label: 'Member Added', tone: 'bg-accent-soft text-accent-ink' },
  MEMBER_UPDATED: { label: 'Member Updated', tone: 'bg-rail text-ink-2' },
  MEMBER_REMOVED: {
    label: 'Member Removed',
    tone: 'bg-red-50/90 text-[#991B1B] dark:bg-red-950/60 dark:text-red-300',
  },
  TEAM_CREATED: { label: 'Team Created', tone: 'bg-accent-soft text-accent-ink' },
  TEAM_UPDATED: { label: 'Team Updated', tone: 'bg-rail text-ink-2' },
  TEAM_ARCHIVED: {
    label: 'Team Archived',
    tone: 'bg-amber-50/90 text-[#92400E] dark:bg-amber-950/60 dark:text-amber-300',
  },
  TEAM_DELETED: {
    label: 'Team Deleted',
    tone: 'bg-red-50/90 text-[#991B1B] dark:bg-red-950/60 dark:text-red-300',
  },
  TEAM_MEMBER_ADDED: { label: 'Team Member Added', tone: 'bg-accent-soft text-accent-ink' },
  TEAM_MEMBER_REMOVED: { label: 'Team Member Removed', tone: 'bg-rail text-ink-2' },
  PROJECT_CREATED: { label: 'Project Created', tone: 'bg-accent-soft text-accent-ink' },
  PROJECT_UPDATED: { label: 'Project Updated', tone: 'bg-rail text-ink-2' },
  PROJECT_COMPLETED: {
    label: 'Project Completed',
    tone: 'bg-emerald-50/90 text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  PROJECT_MANAGER_ASSIGNED: { label: 'PM Assigned', tone: 'bg-accent-soft text-accent-ink' },
  TEAM_LEAD_ASSIGNED: {
    label: 'Team Lead Assigned',
    tone: 'bg-violet-50/90 text-[#5B21B6] dark:bg-violet-950/60 dark:text-violet-300',
  },
  MILESTONE_CREATED: { label: 'Milestone Created', tone: 'bg-accent-soft text-accent-ink' },
  MILESTONE_UPDATED: { label: 'Milestone Updated', tone: 'bg-rail text-ink-2' },
  MILESTONE_COMPLETED: {
    label: 'Milestone Completed',
    tone: 'bg-emerald-50/90 text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  TASK_CREATED: { label: 'Task Created', tone: 'bg-accent-soft text-accent-ink' },
  TASK_UPDATED: { label: 'Task Updated', tone: 'bg-rail text-ink-2' },
  TASK_ASSIGNED: { label: 'Task Assigned', tone: 'bg-accent-soft text-accent-ink' },
  TASK_STATUS_CHANGED: { label: 'Status Changed', tone: 'bg-accent-soft text-accent-ink' },
  TASK_SUBMITTED_REVIEW: {
    label: 'Submitted for Review',
    tone: 'bg-violet-50/90 text-[#5B21B6] dark:bg-violet-950/60 dark:text-violet-300',
  },
  TASK_APPROVED: {
    label: 'Task Approved',
    tone: 'bg-emerald-50/90 text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  TASK_CHANGES_REQUESTED: {
    label: 'Changes Requested',
    tone: 'bg-amber-50/90 text-[#92400E] dark:bg-amber-950/60 dark:text-amber-300',
  },
  TASK_BLOCKED: {
    label: 'Task Blocked',
    tone: 'bg-red-50/90 text-[#991B1B] dark:bg-red-950/60 dark:text-red-300',
  },
  DEADLINE_MODIFIED: {
    label: 'Deadline Modified',
    tone: 'bg-amber-50/90 text-[#92400E] dark:bg-amber-950/60 dark:text-amber-300',
  },
  DEADLINE_EXTENSION_REQUESTED: {
    label: 'Extension Requested',
    tone: 'bg-amber-50/90 text-[#92400E] dark:bg-amber-950/60 dark:text-amber-300',
  },
  DEADLINE_EXTENSION_DECIDED: {
    label: 'Extension Decided',
    tone: 'bg-accent-soft text-accent-ink',
  },
  COMMENT_ADDED: { label: 'Comment Added', tone: 'bg-rail text-ink-2' },
  ATTACHMENT_ADDED: { label: 'File Attached', tone: 'bg-rail text-ink-2' },
  ANNOUNCEMENT_CREATED: { label: 'Announcement Posted', tone: 'bg-accent-soft text-accent-ink' },
  RESOURCE_REQUESTED: {
    label: 'Resource Requested',
    tone: 'bg-violet-50/90 text-[#5B21B6] dark:bg-violet-950/60 dark:text-violet-300',
  },
};

export function formatActivityAction(action = '') {
  if (ACTIVITY_ACTION_META[action]) return ACTIVITY_ACTION_META[action];
  const label = String(action)
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return { label: label || 'Event', tone: 'bg-rail text-ink-2' };
}

export const AVATAR_COLORS = [
  '#1E40AF',
  '#0F766E',
  '#15803D',
  '#B45309',
  '#9D174D',
  '#6D28D9',
  '#334155',
  '#B91C1C',
];
