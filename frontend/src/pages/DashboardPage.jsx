import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../app/workspaceContext.js';
import { ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { AdminDashboard } from '../features/dashboards/AdminDashboard.jsx';
import { MemberDashboard } from '../features/dashboards/MemberDashboard.jsx';
import { PMDashboard } from '../features/dashboards/PMDashboard.jsx';
import { TeamLeadDashboard } from '../features/dashboards/TeamLeadDashboard.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';

export function DashboardPage() {
  const { workspace, workspaceId, currentUserRole } = useWorkspace();
  const tzOffsetMinutes = new Date().getTimezoneOffset();

  const dashQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'dashboard'],
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/dashboard?tzOffsetMinutes=${tzOffsetMinutes}`),
    enabled: Boolean(workspaceId),
  });

  if (dashQuery.isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-8">
        <LoadingSkeleton variant="dashboard" />
      </div>
    );
  }

  if (dashQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
        <ErrorRetry
          message={getErrorMessage(dashQuery.error, 'Could not load dashboard metrics')}
          onRetry={() => dashQuery.refetch()}
        />
      </div>
    );
  }

  const data = dashQuery.data;
  const role = data.role || currentUserRole;

  if (role === 'ADMIN') {
    return <AdminDashboard workspace={workspace} data={data} />;
  }
  if (role === 'PROJECT_MANAGER') {
    return <PMDashboard workspace={workspace} data={data} />;
  }
  if (role === 'TEAM_LEAD') {
    return <TeamLeadDashboard workspace={workspace} data={data} />;
  }
  return <MemberDashboard workspace={workspace} data={data} />;
}
