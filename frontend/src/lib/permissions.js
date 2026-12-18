export function isAdmin(role) {
  return role === 'ADMIN';
}

export function isPM(role) {
  return role === 'PROJECT_MANAGER';
}

export function isTeamLead(role) {
  return role === 'TEAM_LEAD';
}

export function isMember(role) {
  return role === 'MEMBER';
}

export function canCreateEmployees(role) {
  return role === 'ADMIN';
}

export function canManageWorkspace(role) {
  return role === 'ADMIN';
}

export function canCreateTeams(role) {
  return role === 'ADMIN';
}

export function canManageTeams(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canCreateProjects(role) {
  return role === 'ADMIN';
}

export function canManageProjects(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER';
}

export function getEffectiveProjectRole(project, fallbackRole = 'MEMBER', workspaceRole = null) {
  if (workspaceRole === 'ADMIN' || fallbackRole === 'ADMIN') return 'ADMIN';
  return project?.myProjectRole || fallbackRole || 'MEMBER';
}

export function canAssignManager(role) {
  return role === 'ADMIN';
}

export function canAssignProjectTeam(role) {
  return role === 'ADMIN';
}

export function canCreateMajorTasks(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER';
}

export function canCreateSubtasks(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canAssignTasks(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canReviewTasks(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canManageMilestones(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER';
}

export function canPostAnnouncements(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canViewReports(role) {
  return role === 'ADMIN' || role === 'PROJECT_MANAGER' || role === 'TEAM_LEAD';
}

export function canAddMembers(role) {
  return role === 'ADMIN';
}

export function canChangeMemberRole(role) {
  return role === 'ADMIN';
}

export function canRemoveMember(actorRole, _targetRole, isSelf) {
  if (actorRole === 'ADMIN') return true;
  return Boolean(isSelf);
}

export function canDeleteTask(actorRole, reporterId, currentUserId) {
  if (actorRole === 'ADMIN' || actorRole === 'PROJECT_MANAGER') return true;
  return Boolean(reporterId && currentUserId && String(reporterId) === String(currentUserId));
}

export function canDeleteComment(actorRole, authorId, currentUserId) {
  if (actorRole === 'ADMIN' || actorRole === 'PROJECT_MANAGER') return true;
  return Boolean(authorId && currentUserId && String(authorId) === String(currentUserId));
}
