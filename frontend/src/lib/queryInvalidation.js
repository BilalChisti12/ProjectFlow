export function invalidateTasksAndBoard(queryClient, workspaceId, projectId = null) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'tasks'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'tasks-hub'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'review-queue'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'schedule-tasks'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'reports'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'activity'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'projects'] });
  if (projectId) {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project', projectId] });
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'projects', projectId] });
  } else {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project'] });
  }
}

export function invalidateProjects(queryClient, workspaceId, projectId = null) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'projects'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'reports'] });
  if (projectId) {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project', projectId] });
  } else {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project'] });
  }
}

export function invalidateMembers(queryClient, workspaceId) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'members'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'employees'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'employee-profile'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'dashboard'] });
}

export function invalidateTeams(queryClient, workspaceId) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'teams'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'team'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'dashboard'] });
}

export function invalidateMilestones(queryClient, workspaceId, projectId = null) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'milestones'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'reports'] });
  if (projectId) {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project', projectId] });
  } else {
    queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project'] });
  }
}

export function invalidateAnnouncements(queryClient, workspaceId) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'announcements'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'notifications'] });
}

export function invalidateResourceRequests(queryClient, workspaceId) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'resource-requests'] });
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'notifications'] });
}

export function invalidateNotifications(queryClient, workspaceId) {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'notifications'] });
}
