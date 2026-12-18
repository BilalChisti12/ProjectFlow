import { useQuery } from '@tanstack/react-query';
import { Outlet, useParams } from 'react-router-dom';
import { ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { ForbiddenPage, NotFoundPage } from '../pages/StatusPages.jsx';
import { useAuth } from './authContext.js';
import { WorkspaceContext } from './workspaceContext.js';

export function WorkspaceProvider() {
  const { slug } = useParams();
  const { isAuthenticated } = useAuth();

  const wsQuery = useQuery({
    queryKey: ['workspace', 'by-slug', slug],
    queryFn: () => api.get(`/workspaces/by-slug/${slug}`),
    enabled: Boolean(slug) && isAuthenticated,
    retry: (failureCount, error) =>
      error?.status !== 404 && error?.status !== 403 && failureCount < 1,
  });

  const workspace = wsQuery.data?.workspace ?? null;
  const workspaceRole = wsQuery.data?.currentUserRole ?? 'EMPLOYEE';
  const currentUserRole = wsQuery.data?.effectiveRole ?? workspaceRole;
  const projectRoles = wsQuery.data?.projectRoles ?? null;
  const workspaceId = workspace?._id ?? null;

  const projectsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'projects', { sidebar: true }],
    queryFn: () => api.get(`/workspaces/${workspaceId}/projects?limit=25`),
    enabled: Boolean(workspaceId),
  });

  const notificationsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'notifications'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/notifications?limit=20`),
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  if (wsQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (wsQuery.isError) {
    if (wsQuery.error?.status === 404) {
      return (
        <NotFoundPage
          title="Workspace not found"
          message="This workspace does not exist or you do not have access to it."
        />
      );
    }
    if (wsQuery.error?.status === 403) {
      return <ForbiddenPage message={getErrorMessage(wsQuery.error)} />;
    }
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorRetry
          message={getErrorMessage(wsQuery.error, 'Failed to load workspace')}
          onRetry={() => wsQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        workspaceId,
        workspaceRole,
        currentUserRole,
        projectRoles,
        projects: projectsQuery.data?.data ?? [],
        members: [],
        notifications: notificationsQuery.data?.notifications ?? [],
        unreadNotifications: notificationsQuery.data?.unreadCount ?? 0,
        refetchWorkspace: wsQuery.refetch,
        refetchNotifications: notificationsQuery.refetch,
      }}
    >
      <Outlet />
    </WorkspaceContext.Provider>
  );
}
