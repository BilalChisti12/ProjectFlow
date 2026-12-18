import { useQuery } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../app/workspaceContext.js';
import { Button } from '../components/Button.jsx';
import { SearchInput, filterSelectClass } from '../components/Input.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { ACTIVITY_ACTION_META, formatActivityAction } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate, formatRelativeTime } from '../lib/formatters.js';
import { isAdmin } from '../lib/permissions.js';
import { ForbiddenPage } from './StatusPages.jsx';

const ACTION_FILTER_OPTIONS = Object.keys(ACTIVITY_ACTION_META);

export function ActivityLogsPage() {
  const { workspaceId, projects, currentUserRole } = useWorkspace();
  const [projectFilter, setProjectFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const adminUser = isAdmin(currentUserRole);

  const activityQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'activity', { projectFilter, actionFilter, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '30' });
      if (projectFilter) params.set('projectId', projectFilter);
      if (actionFilter) params.set('action', actionFilter);
      return api.get(`/workspaces/${workspaceId}/activity?${params.toString()}`);
    },
    enabled: Boolean(workspaceId && adminUser),
  });

  const rawActivities = useMemo(
    () => activityQuery.data?.activities ?? [],
    [activityQuery.data]
  );
  const activities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rawActivities;
    return rawActivities.filter(
      (item) =>
        item.actorName?.toLowerCase().includes(q) ||
        item.summary?.toLowerCase().includes(q) ||
        item.projectId?.name?.toLowerCase().includes(q) ||
        item.projectId?.key?.toLowerCase().includes(q)
    );
  }, [rawActivities, searchTerm]);

  const meta = activityQuery.data?.meta ?? { page: 1, totalPages: 1, total: rawActivities.length };
  const hasFilters = Boolean(projectFilter || actionFilter || searchTerm.trim());

  const clearFilters = () => {
    setProjectFilter('');
    setActionFilter('');
    setSearchTerm('');
    setPage(1);
  };

  if (!adminUser) {
    return <ForbiddenPage message="Only Workspace Administrators can view workspace audit logs." />;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title="Activity & Audit Timeline"
        description="Immutable chronological record of administrative, project, and task events."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClear={() => setSearchTerm('')}
            placeholder="Filter visible events..."
            ariaLabel="Filter visible audit events"
          />

          <select
            value={projectFilter}
            aria-label="Filter activity by project"
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.key} · {p.name}
              </option>
            ))}
          </select>

          <select
            value={actionFilter}
            aria-label="Filter activity by action type"
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="">All actions</option>
            {ACTION_FILTER_OPTIONS.map((act) => (
              <option key={act} value={act}>
                {formatActivityAction(act).label}
              </option>
            ))}
          </select>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>

        {!activityQuery.isLoading && !activityQuery.isError && meta.total !== undefined && (
          <span className="tabular-nums text-[12px] text-ink-muted">
            {meta.total} {meta.total === 1 ? 'event' : 'events'}
          </span>
        )}
      </div>

      {activityQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : activityQuery.isError ? (
        activityQuery.error?.status === 403 ? (
          <ForbiddenPage message={getErrorMessage(activityQuery.error)} />
        ) : (
          <ErrorRetry
            message={getErrorMessage(activityQuery.error)}
            onRetry={() => activityQuery.refetch()}
          />
        )
      ) : activities.length === 0 ? (
        <EmptyState
          icon={Activity}
          title={hasFilters ? 'No matching activity entries' : 'No activity recorded yet'}
          description="Audit events appear automatically as workspace operations occur."
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {activities.map((item) => {
              const actionMeta = formatActivityAction(item.action);
              return (
                <div
                  key={item._id}
                  className="flex flex-col gap-2 px-4 py-3.5 text-[13px] transition-colors hover:bg-subtle/60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div>
                      <span className="font-medium text-ink">{item.actorName}</span>{' '}
                      <span className="text-ink-2">{item.summary}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-muted">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${actionMeta.tone}`}
                      >
                        {actionMeta.label}
                      </span>
                      {item.projectId && (
                        <span>
                          <span className="font-mono-tabular">{item.projectId.key}</span> ·{' '}
                          {item.projectId.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-left text-[12px] text-ink-muted sm:text-right">
                    <div className="font-medium text-ink-2">
                      {formatRelativeTime(item.createdAt)}
                    </div>
                    <div className="tabular-nums text-[11px]">{formatDate(item.createdAt)}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="tabular-nums text-[12.5px] text-ink-muted">
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
