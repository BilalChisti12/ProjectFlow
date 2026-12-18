export const ADMIN_ONLY = ['ADMIN'];

export const REVIEWER_ROLES = ['ADMIN', 'PROJECT_MANAGER', 'TEAM_LEAD'];

export const WORKSPACE_ROLE_RANK = {
  ADMIN: 0,
  EMPLOYEE: 1,
};

export const PROJECT_ROLE_RANK = {
  ADMIN: 0,
  PROJECT_MANAGER: 1,
  TEAM_LEAD: 2,
  MEMBER: 3,
};

export const PERMISSIONS = {
  USER_CREATE: 'user:create',
  USER_READ_ALL: 'user:read_all',
  USER_UPDATE: 'user:update',
  USER_DEACTIVATE: 'user:deactivate',
  ROLE_ASSIGN: 'role:assign',
  WORKSPACE_MANAGE: 'workspace:manage',
  PROJECT_CREATE: 'project:create',
  PROJECT_READ: 'project:read',
  PROJECT_UPDATE: 'project:update',
  PROJECT_DELETE: 'project:delete',
  PROJECT_ASSIGN_MANAGER: 'project:assign_manager',
  PROJECT_ASSIGN_TEAM: 'project:assign_team',
  TEAM_CREATE: 'team:create',
  TEAM_MANAGE: 'team:manage',
  TEAM_READ: 'team:read',
  MILESTONE_MANAGE: 'milestone:manage',
  TASK_CREATE: 'task:create',
  TASK_CREATE_SUBTASK: 'task:create_subtask',
  TASK_ASSIGN: 'task:assign',
  TASK_UPDATE: 'task:update',
  TASK_REVIEW: 'task:review',
  TASK_COMPLETE: 'task:complete',
  TASK_DELETE: 'task:delete',
  ANNOUNCEMENT_CREATE: 'announcement:create',
  REPORT_VIEW_ORG: 'report:view_org',
  REPORT_VIEW_PROJECT: 'report:view_project',
  REPORT_VIEW_TEAM: 'report:view_team',
  REPORT_VIEW_PERSONAL: 'report:view_personal',
  AUDIT_VIEW: 'audit:view',
};

const WORKSPACE_ROLE_PERMISSIONS = {
  ADMIN: Object.values(PERMISSIONS),
  EMPLOYEE: [
    PERMISSIONS.PROJECT_READ,
    PERMISSIONS.TEAM_READ,
    PERMISSIONS.TASK_UPDATE,
    PERMISSIONS.REPORT_VIEW_PERSONAL,
  ],
};

export function hasPermission(role, permission) {
  if (!role || !WORKSPACE_ROLE_PERMISSIONS[role]) return false;
  return WORKSPACE_ROLE_PERMISSIONS[role].includes(permission);
}
