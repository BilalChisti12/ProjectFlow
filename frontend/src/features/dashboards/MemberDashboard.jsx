import { CalendarDays, CheckSquare, Clock, Megaphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PriorityBadge, StatusDotBadge } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { MetricRail } from '../../components/MetricRail.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { EmptyState } from '../../components/StateViews.jsx';
import { formatRelativeTime, formatShortDate, isOverdue } from '../../lib/formatters.js';

export function MemberDashboard({ workspace, data }) {
  const {
    personalStats = {},
    dueToday = [],
    myTasks = [],
    overdueTasks = [],
    recentNotifications = [],
    recentActivity = [],
  } = data;

  const base = `/w/${workspace.slug}`;
  const dueTodayIds = new Set(dueToday.map((t) => String(t._id)));
  const remainingTasks = myTasks.filter((t) => !dueTodayIds.has(String(t._id)));

  const metrics = [
    {
      label: 'Assigned Tasks',
      value: personalStats.totalTasks ?? 0,
      hint: `Across ${personalStats.assignedProjects ?? 0} projects`,
    },
    {
      label: 'Due Today',
      value: personalStats.dueTodayCount ?? 0,
      valueClassName: 'text-accent',
      hint:
        (personalStats.overdueCount ?? 0) > 0 ? (
          <span className="font-medium text-danger-ink">
            {personalStats.overdueCount} overdue
          </span>
        ) : (
          'On schedule'
        ),
    },
    {
      label: 'In Progress',
      value: personalStats.inProgressCount ?? 0,
      valueClassName: 'text-progress-ink',
      hint: `${personalStats.awaitingReviewCount ?? 0} awaiting review`,
    },
    {
      label: 'Completion',
      value: `${personalStats.completionRate ?? 0}%`,
      valueClassName: 'text-success-ink',
      hint: 'Personal delivery rate',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="My Workspace"
        description="Focus on your assigned tasks, deadlines, review status, and updates."
        actions={
          <>
            <Link to={`${base}/announcements`}>
              <Button variant="ghost" size="sm">
                <Megaphone className="h-3.5 w-3.5" />
                Announcements
              </Button>
            </Link>
            <Link to={`${base}/schedule`}>
              <Button variant="secondary" size="sm">
                <CalendarDays className="h-3.5 w-3.5" />
                My Schedule
              </Button>
            </Link>
            <Link to={`${base}/tasks`}>
              <Button size="sm">
                <CheckSquare className="h-3.5 w-3.5" />
                My Tasks
              </Button>
            </Link>
          </>
        }
      />

      <MetricRail items={metrics} />

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <div className="space-y-8 lg:col-span-8">
          {dueToday.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                Due Today ({dueToday.length})
              </div>
              <div className="divide-y divide-accent-border overflow-hidden rounded-lg border border-accent-border bg-accent-soft/50">
                {dueToday.map((t) => (
                  <Link
                    key={t._id}
                    to={`${base}/projects/${t.projectId?._id || t.projectId}/board?task=${t._id}`}
                    className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-surface sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular mr-2 text-[12px] text-ink-2">
                        {t.taskKey}
                      </span>
                      <span className="text-[13.5px] font-medium text-ink">
                        {t.title}
                      </span>
                    </div>
                    <StatusDotBadge status={t.status} />
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink">My Assigned Tasks</h2>
              <Link
                to={`${base}/tasks`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Open all tasks
              </Link>
            </div>
            {remainingTasks.length === 0 ? (
              <EmptyState
                headingAs="h3"
                icon={CheckSquare}
                title={
                  dueToday.length > 0
                    ? 'All other open tasks complete'
                    : 'No open tasks assigned to you'
                }
                description="Tasks assigned to you by your Team Lead or Project Manager will appear here."
              />
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {remainingTasks.map((task) => {
                  const overdue = isOverdue(task.dueDate, task.status);
                  const projId = task.projectId?._id || task.projectId;
                  return (
                    <Link
                      key={task._id}
                      to={`${base}/projects/${projId}/board?task=${task._id}`}
                      className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-mono-tabular shrink-0 text-[12px] font-medium text-ink-muted">
                          {task.taskKey}
                        </span>
                        <span title={task.title} className="truncate text-[13.5px] font-medium text-ink">
                          {task.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <PriorityBadge priority={task.priority} />
                        <StatusDotBadge status={task.status} />
                        {task.dueDate && (
                          <span
                            className={`tabular-nums text-[12px] ${
                              overdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
                            }`}
                          >
                            {formatShortDate(task.dueDate)}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right 4 Columns */}
        <div className="space-y-8 lg:col-span-4">
          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">Overdue Tasks</h2>
            {overdueTasks.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No overdue tasks.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {overdueTasks.map((t) => (
                  <Link
                    key={t._id}
                    to={`${base}/projects/${t.projectId?._id || t.projectId}/board?task=${t._id}`}
                    className="-mx-2 block rounded-md px-2 py-2.5 text-[12.5px] transition-colors hover:bg-subtle"
                  >
                    <div title={`${t.taskKey} ${t.title}`} className="truncate font-medium text-ink">
                      <span className="font-mono-tabular mr-1.5 text-[11.5px] text-ink-muted">
                        {t.taskKey}
                      </span>
                      {t.title}
                    </div>
                    <div className="tabular-nums mt-0.5 text-[11.5px] font-medium text-danger-ink">
                      Due {formatShortDate(t.dueDate)}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[14px] font-semibold text-ink">
                Recent Notifications
              </h2>
              <Link
                to={`${base}/notifications`}
                className="text-[12px] font-medium text-accent hover:text-accent-ink"
              >
                View all
              </Link>
            </div>
            {recentNotifications.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                You are all caught up.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {recentNotifications.slice(0, 5).map((n) => (
                  <Link
                    key={n._id}
                    to={n.link ? `${base}/${n.link}` : `${base}/notifications`}
                    className="-mx-2 block rounded-md px-2 py-2.5 text-[12.5px] transition-colors hover:bg-subtle"
                  >
                    <div title={n.title} className="truncate font-medium text-ink">
                      {n.title}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-muted">
                      {formatRelativeTime(n.createdAt)}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">Recent Task Activity</h2>
            {recentActivity.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No recent task activity.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {recentActivity.slice(0, 6).map((item) => (
                  <div key={item._id} className="py-2.5 text-[12.5px]">
                    <span className="font-medium text-ink">{item.actorName}</span>{' '}
                    <span className="text-ink-2">{item.summary}</span>
                    <div className="mt-0.5 text-[11.5px] text-ink-muted">
                      {formatRelativeTime(item.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
