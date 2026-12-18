import { ArrowRight, BarChart3, FolderKanban } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/Avatar.jsx';
import { HealthBadge, ProjectStatusBadges } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { MetricRail } from '../../components/MetricRail.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { TASK_STATUSES, TASK_STATUS_META } from '../../constants/enums.js';
import { formatRelativeTime, formatShortDate } from '../../lib/formatters.js';

export function AdminDashboard({ workspace, data }) {
  const {
    summary,
    statusCounts,
    employeeStats = {},
    projectProgress = [],
    teamProductivity = [],
    attentionProjects = [],
    upcomingProjectDeadlines = [],
    recentActivity = [],
  } = data;

  const base = `/w/${workspace.slug}`;
  const totalTasks = summary.totalTasks || 0;

  const metrics = [
    {
      label: 'Projects',
      value: summary.totalProjects,
      hint: (
        <span className="flex flex-wrap gap-x-2">
          <span className="text-success-ink">{summary.activeProjects} active</span>
          {summary.delayedProjects > 0 && (
            <span className="text-danger-ink">{summary.delayedProjects} delayed</span>
          )}
          {summary.onHoldProjects > 0 && (
            <span className="text-warning-ink">{summary.onHoldProjects} on hold</span>
          )}
        </span>
      ),
    },
    {
      label: 'Workforce',
      value: employeeStats.totalEmployees ?? 0,
      hint: `${employeeStats.activeEmployees ?? 0} active · ${employeeStats.assignedEmployees ?? 0} on projects`,
    },
    {
      label: 'Open Tasks',
      value: summary.pendingTasks,
      hint: (
        <span>
          of {summary.totalTasks} total
          {summary.overdueCount > 0 && (
            <span className="ml-1.5 font-medium text-danger-ink">
              · {summary.overdueCount} overdue
            </span>
          )}
        </span>
      ),
    },
    {
      label: 'Completion Rate',
      value: `${summary.donePercentage}%`,
      valueClassName: 'text-success-ink',
      hint: `${summary.completedProjects} completed projects`,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title={`${workspace.name} — Executive Overview`}
        description="Organization-wide employees, project health, team productivity, and audit activity."
        actions={
          <>
            <Link to={`${base}/reports`}>
              <Button variant="secondary" size="sm">
                <BarChart3 className="h-3.5 w-3.5" />
                Org Reports
              </Button>
            </Link>
            <Link to={`${base}/projects`}>
              <Button size="sm">
                <FolderKanban className="h-3.5 w-3.5" />
                Manage Projects
              </Button>
            </Link>
          </>
        }
      />

      <MetricRail items={metrics} />

      {/* Workforce Summary + 7-Status Distribution (Flat, unboxed strip) */}
      <section className="space-y-4 border-b border-line pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[13px] text-ink-2">
            <span className="font-semibold text-ink">Workforce Overview</span>
            <span>
              Admins:{' '}
              <strong className="tabular-nums font-semibold text-ink">
                {employeeStats.admins ?? 0}
              </strong>
            </span>
            <span>
              Employees:{' '}
              <strong className="tabular-nums font-semibold text-ink">
                {employeeStats.employees ??
                  Math.max(0, (employeeStats.activeEmployees ?? 0) - (employeeStats.admins ?? 0))}
              </strong>
            </span>
            <span>
              Assigned to Projects:{' '}
              <strong className="tabular-nums font-semibold text-ink">
                {employeeStats.assignedEmployees ?? 0}
              </strong>
            </span>
            <span>
              Unassigned:{' '}
              <strong className="tabular-nums font-semibold text-ink">
                {employeeStats.unassignedEmployees ?? 0}
              </strong>
            </span>
          </div>
          <Link
            to={`${base}/employees`}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:text-accent-ink"
          >
            Manage employees
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[12px] text-ink-muted">
            <span className="font-medium text-ink-2">Task Lifecycle Distribution</span>
            <span className="tabular-nums">{totalTasks} total tasks</span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-line">
            {totalTasks > 0 &&
              TASK_STATUSES.map((status) => {
                const count = statusCounts[status] || 0;
                const pct = (count / totalTasks) * 100;
                if (pct === 0) return null;
                return (
                  <div
                    key={status}
                    style={{ width: `${pct}%`, backgroundColor: TASK_STATUS_META[status].dot }}
                    title={`${TASK_STATUS_META[status].label}: ${count} (${Math.round(pct)}%)`}
                    className="transition-all"
                  />
                );
              })}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-ink-2">
            {TASK_STATUSES.map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: TASK_STATUS_META[status].dot }}
                  aria-hidden="true"
                />
                <span>{TASK_STATUS_META[status].label}</span>
                <strong className="tabular-nums font-medium text-ink">
                  {statusCounts[status] || 0}
                </strong>
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left 8 Columns: Project Progress & Team Productivity */}
        <div className="space-y-8 lg:col-span-8">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink">
                Project-Wise Progress & Health
              </h2>
              <Link
                to={`${base}/projects`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                All projects
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {projectProgress.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  No projects created yet.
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
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-muted">
                          {p.clientName && (
                            <>
                              <span className="font-medium text-ink-2">
                                {p.clientName}
                              </span>
                              <span>·</span>
                            </>
                          )}
                          <span>PM: {p.manager?.name || 'Unassigned'}</span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {p.completedTasks}/{p.totalTasks} tasks
                          </span>
                          {p.overdueTasks > 0 && (
                            <span className="font-medium text-danger-ink">
                              ({p.overdueTasks} overdue)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                        <div className="flex items-center gap-1.5">
                          <ProjectStatusBadges status={p.status} health={p.health} />
                        </div>
                        <div className="w-24 shrink-0">
                          <div className="flex justify-between text-[11.5px] text-ink-muted">
                            <span>Progress</span>
                            <span className="tabular-nums font-semibold text-ink">
                              {p.progress}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className="h-full rounded-full bg-accent-btn transition-all"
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
              <h2 className="text-[15px] font-semibold text-ink">
                Team Productivity Overview
              </h2>
              <Link
                to={`${base}/teams`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Manage teams
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {teamProductivity.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  No teams configured yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {teamProductivity.map((team) => (
                    <div
                      key={team._id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-ink">
                          {team.name}{' '}
                          {team.department && (
                            <span className="text-[12px] font-normal text-ink-muted">
                              · {team.department}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                          {team.lead && (
                            <span className="inline-flex items-center gap-1.5">
                              <Avatar
                                name={team.lead.name}
                                color={team.lead.avatarColor}
                                size="xs"
                              />
                              <span>Lead: {team.lead.name}</span>
                            </span>
                          )}
                          <span>· {team.memberCount} members</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-[12.5px]">
                        <span className="tabular-nums text-ink-2">
                          <strong className="font-semibold text-ink">
                            {team.completedTasks}
                          </strong>
                          /{team.totalTasks} done
                        </span>
                        {team.overdueTasks > 0 && (
                          <span className="font-medium text-danger-ink">
                            {team.overdueTasks} overdue
                          </span>
                        )}
                        <span className="tabular-nums rounded-md bg-rail px-2 py-0.5 text-[12px] font-semibold text-ink">
                          {team.completionRate}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Open Hairline Radar */}
        <div className="space-y-8 lg:col-span-4">
          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">
              Projects Requiring Attention
            </h2>
            {attentionProjects.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                All projects are on track.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {attentionProjects.map((p) => (
                  <Link
                    key={p._id}
                    to={`${base}/projects/${p._id}/board`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-3 transition-colors hover:bg-subtle/70"
                  >
                    <div className="min-w-0">
                      <div title={`${p.key} ${p.name}`} className="truncate text-[13px] font-medium text-ink">
                        <span className="font-mono-tabular mr-1.5 text-[11.5px] text-ink-muted">
                          {p.key}
                        </span>
                        {p.name}
                      </div>
                      <div className="tabular-nums mt-0.5 text-[12px] text-ink-muted">
                        {p.overdueTasks} overdue · {p.progress}% done
                      </div>
                    </div>
                    <HealthBadge health={p.health} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">
              Upcoming Deadlines (7d)
            </h2>
            {upcomingProjectDeadlines.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No project deadlines this week.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {upcomingProjectDeadlines.map((p) => (
                  <Link
                    key={p._id}
                    to={`${base}/projects/${p._id}/board`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2.5 text-[13px] transition-colors hover:bg-subtle/70"
                  >
                    <span title={`${p.key} ${p.name}`} className="truncate font-medium text-ink">
                      <span className="font-mono-tabular mr-1.5 text-[11.5px] text-ink-muted">
                        {p.key}
                      </span>
                      {p.name}
                    </span>
                    <span className="tabular-nums shrink-0 text-[12px] text-ink-2">
                      {formatShortDate(p.deadline)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[14px] font-semibold text-ink">
                Recent Org Activity
              </h2>
              <Link
                to={`${base}/activity`}
                className="text-[12px] font-medium text-accent hover:text-accent-ink"
              >
                Audit log
              </Link>
            </div>
            {recentActivity.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No activity recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {recentActivity.slice(0, 8).map((item) => (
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
