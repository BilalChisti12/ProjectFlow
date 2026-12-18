import { useQuery } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { PriorityBadge, StatusDotBadge } from '../components/Badge.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { ANNOUNCEMENT_SCOPE_META } from '../constants/enums.js';
import { TaskDrawer } from '../features/kanban/TaskDrawer.jsx';
import { useWorkspaceMemberOptions } from '../hooks/useWorkspaceMemberOptions.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate, formatRelativeTime, isDueToday, isOverdue } from '../lib/formatters.js';
import { getEffectiveProjectRole } from '../lib/permissions.js';

export function MySchedulePage() {
  const { workspace, workspaceId, workspaceRole, currentUserRole, projects, members: contextMembers } =
    useWorkspace();
  const members = useWorkspaceMemberOptions(workspaceId, contextMembers);
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedTaskId = searchParams.get('task');

  const openTask = (id) => setSearchParams({ task: id });
  const closeTask = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next);
  };

  const projectById = useMemo(
    () => new Map(projects.map((p) => [String(p._id), p])),
    [projects]
  );

  const tasksQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'schedule-tasks'],
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/tasks?assigneeScope=me&excludeStatus=COMPLETED&limit=200`),
    enabled: Boolean(workspaceId),
  });

  const announcementsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'announcements'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/announcements`),
    enabled: Boolean(workspaceId),
  });

  if (tasksQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-7 md:px-8">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (tasksQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-7 md:px-8">
        <ErrorRetry
          message={getErrorMessage(tasksQuery.error)}
          onRetry={() => tasksQuery.refetch()}
        />
      </div>
    );
  }

  const openTasks = (tasksQuery.data?.data ?? []).filter((t) => t.status !== 'COMPLETED');
  const totalTasksCount = tasksQuery.data?.meta?.total ?? (tasksQuery.data?.data?.length ?? 0);
  const overdue = openTasks.filter((t) => isOverdue(t.dueDate, t.status));
  const dueToday = openTasks.filter(
    (t) => !isOverdue(t.dueDate, t.status) && isDueToday(t.dueDate, t.status)
  );
  const upcoming = openTasks.filter(
    (t) => t.dueDate && !isOverdue(t.dueDate, t.status) && !isDueToday(t.dueDate, t.status)
  );
  const unscheduled = openTasks.filter((t) => !t.dueDate);
  const announcements = announcementsQuery.data?.announcements ?? [];
  const base = `/w/${workspace.slug}`;

  const renderGroup = (label, list, tone = 'border-line', hideWhenEmpty = false) => {
    if (hideWhenEmpty && list.length === 0) return null;
    return (
      <section className="space-y-2.5">
        <h2 className="text-[14.5px] font-semibold text-ink">
          {label} ({list.length})
        </h2>
        {list.length === 0 ? (
          <div className="border-t border-line py-3.5 text-[13px] text-ink-muted">
            Nothing in this window.
          </div>
        ) : (
          <div
            className={`divide-y divide-line overflow-hidden rounded-lg border ${tone} bg-surface`}
          >
            {list.map((t) => {
              const taskOverdue = isOverdue(t.dueDate, t.status);
              return (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => openTask(t._id)}
                  className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <span className="font-mono-tabular mr-2 text-[12px] text-ink-muted">
                      {t.taskKey}
                    </span>
                    <span className="text-[13.5px] font-medium text-ink">{t.title}</span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <PriorityBadge priority={t.priority} />
                    <StatusDotBadge status={t.status} />
                    <span
                      className={`tabular-nums text-[12px] ${
                        taskOverdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
                      }`}
                    >
                      {formatDate(t.dueDate)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  const summaryItems = [
    {
      label: 'Overdue',
      value: overdue.length,
      valueClassName: overdue.length > 0 ? 'text-danger-ink' : 'text-ink',
    },
    { label: 'Due Today', value: dueToday.length, valueClassName: 'text-accent' },
    { label: 'Upcoming', value: upcoming.length, valueClassName: 'text-progress-ink' },
    { label: 'Unscheduled', value: unscheduled.length, valueClassName: 'text-ink-muted' },
  ];

  const selectedTaskObj = selectedTaskId
    ? openTasks.find((t) => String(t._id) === String(selectedTaskId))
    : null;
  const selectedProjectId = selectedTaskObj?.projectId?._id || selectedTaskObj?.projectId || null;
  const selectedProject = selectedProjectId
    ? projectById.get(String(selectedProjectId))
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="My Schedule & Announcements"
        description="Track deadlines across your assigned work alongside team broadcasts."
      />

      {totalTasksCount > (tasksQuery.data?.data?.length ?? 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-2 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200">
          Showing the first {tasksQuery.data.data.length} of {totalTasksCount} tasks. Use Tasks Hub for complete backlog filtering.
        </div>
      )}

      <MetricRail items={summaryItems} />

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {openTasks.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No scheduled tasks"
              description="Your upcoming assigned deadlines will appear here."
            />
          ) : (
            <>
              {renderGroup('Overdue', overdue, 'border-red-200 dark:border-red-900/60', true)}
              {renderGroup('Due Today', dueToday, 'border-accent-border', true)}
              {renderGroup('Upcoming', upcoming)}
              {renderGroup('Unscheduled', unscheduled, 'border-line', true)}
            </>
          )}
        </div>

        <aside aria-label="Workspace announcements" className="space-y-3 lg:col-span-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[14.5px] font-semibold text-ink">Announcements</h2>
            <Link
              to={`${base}/announcements`}
              className="text-[12px] font-medium text-accent hover:text-accent-ink"
            >
              View all
            </Link>
          </div>
          {announcements.length === 0 ? (
            <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
              No announcements right now.
            </p>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {announcements.slice(0, 6).map((a) => {
                const scopeMeta =
                  ANNOUNCEMENT_SCOPE_META[a.scope] || ANNOUNCEMENT_SCOPE_META.WORKSPACE;
                return (
                  <div key={a._id} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13.5px] font-semibold text-ink">{a.title}</div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${scopeMeta.bg} ${scopeMeta.text}`}
                      >
                        {scopeMeta.label}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[12.5px] text-ink-2">
                      {a.body}
                    </p>
                    <div className="mt-1.5 text-[11.5px] text-ink-muted">
                      {a.authorId?.name} · {formatRelativeTime(a.createdAt)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      <TaskDrawer
        taskId={selectedTaskId}
        onClose={closeTask}
        onSelectTask={openTask}
        workspaceId={workspaceId}
        projectId={selectedProjectId}
        members={members}
        currentUserRole={
          selectedTaskObj
            ? getEffectiveProjectRole(selectedProject, currentUserRole, workspaceRole)
            : currentUserRole
        }
        isArchived={selectedProject?.status === 'ARCHIVED'}
      />
    </div>
  );
}
