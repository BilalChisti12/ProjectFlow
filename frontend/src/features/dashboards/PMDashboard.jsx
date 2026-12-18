import { Flag, FolderKanban } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/Avatar.jsx';
import { MilestoneBadge, ProjectStatusBadges } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { MetricRail } from '../../components/MetricRail.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { formatRelativeTime, formatShortDate } from '../../lib/formatters.js';

export function PMDashboard({ workspace, data }) {
  const {
    summary,
    projectProgress = [],
    teamWorkload = [],
    milestoneSummary = { total: 0, completed: 0, overdue: 0, upcoming: [] },
    upcomingTaskDeadlines = [],
    overdueTasks = [],
    recentActivity = [],
  } = data;

  const base = `/w/${workspace.slug}`;
  const riskCount = (summary.atRiskProjects || 0) + (summary.delayedProjects || 0);

  const metrics = [
    {
      label: 'Assigned Projects',
      value: summary.totalProjects,
      hint: (
        <span>
          <span className="text-success-ink">{summary.activeProjects} active</span> ·{' '}
          {summary.completedProjects} completed
        </span>
      ),
    },
    {
      label: 'At Risk / Delayed',
      value: riskCount,
      valueClassName: riskCount > 0 ? 'text-warning-ink' : 'text-ink',
      hint: `${milestoneSummary.completed}/${milestoneSummary.total} milestones done`,
    },
    {
      label: 'Pending Tasks',
      value: summary.pendingTasks,
      hint:
        summary.overdueCount > 0 ? (
          <span className="font-medium text-danger-ink">{summary.overdueCount} overdue</span>
        ) : (
          'No overdue tasks'
        ),
    },
    {
      label: 'Completed Tasks',
      value: summary.completedTasks,
      valueClassName: 'text-success-ink',
      hint: 'Across assigned scope',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="Project Manager Portal"
        description="Monitor assigned projects, milestone progress, team workloads, and overdue risks."
        actions={
          <>
            <Link to={`${base}/milestones`}>
              <Button variant="secondary" size="sm">
                <Flag className="h-3.5 w-3.5" />
                Milestones
              </Button>
            </Link>
            <Link to={`${base}/projects`}>
              <Button size="sm">
                <FolderKanban className="h-3.5 w-3.5" />
                My Projects
              </Button>
            </Link>
          </>
        }
      />

      <MetricRail items={metrics} />

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <div className="space-y-8 lg:col-span-8">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink">
                Assigned Project Completion
              </h2>
              <Link
                to={`${base}/projects`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Open projects
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {projectProgress.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  No projects assigned to you yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {projectProgress.map((p) => (
                    <Link
                      key={p._id}
                      to={`${base}/projects/${p._id}/board`}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-[12px] font-medium text-ink-muted">
                            {p.key}
                          </span>
                          <span className="truncate text-[14px] font-semibold text-ink">
                            {p.name}
                          </span>
                        </div>
                        <div className="tabular-nums mt-1 text-[12px] text-ink-muted">
                          {p.completedTasks}/{p.totalTasks} tasks complete
                          {p.deadline ? ` · Due ${formatShortDate(p.deadline)}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                        <div className="flex items-center gap-1.5">
                          <ProjectStatusBadges status={p.status} health={p.health} />
                        </div>
                        <div className="w-24 shrink-0">
                          <div className="flex justify-between text-[11.5px] text-ink-muted">
                            <span>Done</span>
                            <span className="tabular-nums font-semibold text-ink">
                              {p.progress}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className="h-full rounded-full bg-success-ink transition-all"
                              style={{ width: `${p.progress}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink">Team Workload</h2>
              <Link
                to={`${base}/teams`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Manage teams
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {teamWorkload.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  Assign tasks to see workload distribution.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {teamWorkload.map((entry) => {
                    const overloaded = entry.openTasks >= 5;
                    return (
                      <div
                        key={entry.user._id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar
                            name={entry.user.name}
                            color={entry.user.avatarColor}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-ink">
                              <span className="truncate">{entry.user.name}</span>
                              {overloaded && (
                                <span className="rounded bg-red-50 dark:bg-red-950/50 px-1.5 py-0.5 text-[11px] font-medium text-danger-ink">
                                  High Load
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-ink-muted">
                              {entry.user.department || 'Project contributor'}
                            </div>
                          </div>
                        </div>
                        <div className="tabular-nums flex items-center gap-4 text-[12.5px]">
                          <span className="text-ink-2">
                            <strong className="text-ink">{entry.openTasks}</strong> open
                          </span>
                          <span className="text-success-ink">
                            <strong>{entry.completedTasks}</strong> done
                          </span>
                          {entry.overdueTasks > 0 && (
                            <span className="font-medium text-danger-ink">
                              {entry.overdueTasks} overdue
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Columns */}
        <div className="space-y-8 lg:col-span-4">
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[14px] font-semibold text-ink">Milestone Progress</h2>
              <Link
                to={`${base}/milestones`}
                className="tabular-nums text-[12px] font-medium text-accent hover:text-accent-ink"
              >
                {milestoneSummary.completed}/{milestoneSummary.total}
              </Link>
            </div>
            {milestoneSummary.upcoming?.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No upcoming milestones.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {milestoneSummary.upcoming.map((m) => (
                  <Link
                    key={m._id}
                    to={`${base}/projects/${m.projectId?._id || m.projectId}/board`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2.5 transition-colors hover:bg-subtle"
                  >
                    <div className="min-w-0">
                      <div title={m.title} className="truncate text-[13px] font-medium text-ink">
                        {m.title}
                      </div>
                      <div className="tabular-nums text-[12px] text-ink-muted">
                        {m.projectId?.key} · Due {formatShortDate(m.dueDate)}
                      </div>
                    </div>
                    <MilestoneBadge status={m.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">Overdue & Urgent</h2>
            {overdueTasks.length === 0 && upcomingTaskDeadlines.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No overdue or imminent tasks.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {overdueTasks.slice(0, 4).map((t) => (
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
                      Overdue ({formatShortDate(t.dueDate)})
                    </div>
                  </Link>
                ))}
                {upcomingTaskDeadlines.slice(0, 3).map((t) => (
                  <Link
                    key={t._id}
                    to={`${base}/projects/${t.projectId?._id || t.projectId}/board?task=${t._id}`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2.5 text-[12.5px] transition-colors hover:bg-subtle"
                  >
                    <span title={`${t.taskKey} ${t.title}`} className="truncate font-medium text-ink">
                      <span className="font-mono-tabular mr-1.5 text-[11.5px] text-ink-muted">
                        {t.taskKey}
                      </span>
                      {t.title}
                    </span>
                    <span className="tabular-nums shrink-0 text-[12px] text-ink-2">
                      {formatShortDate(t.dueDate)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">Recent Project Activity</h2>
            {recentActivity.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No recent activity.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {recentActivity.slice(0, 7).map((item) => (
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
