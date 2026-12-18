import { ArrowRight, CheckSquare, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/Avatar.jsx';
import { PriorityBadge } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { MetricRail } from '../../components/MetricRail.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { formatRelativeTime, formatShortDate } from '../../lib/formatters.js';

export function TeamLeadDashboard({ workspace, data }) {
  const {
    summary,
    statusCounts,
    assignedTeams = [],
    totalTeamMembers = 0,
    memberWorkloads = [],
    reviewQueue = [],
    upcomingTaskDeadlines = [],
    recentActivity = [],
  } = data;

  const base = `/w/${workspace.slug}`;
  const reviewCount = statusCounts.IN_REVIEW || 0;

  const metrics = [
    {
      label: 'Teams & Scope',
      value: assignedTeams.length,
      hint: `${totalTeamMembers} members · ${summary.totalProjects} projects`,
    },
    {
      label: 'Awaiting Review',
      value: reviewCount,
      valueClassName: 'text-review-ink',
      to: `${base}/reviews`,
      hint: (
        <span className="inline-flex items-center gap-1 font-medium text-accent">
          Open queue <ArrowRight className="h-3 w-3" />
        </span>
      ),
    },
    {
      label: 'In Progress',
      value: statusCounts.IN_PROGRESS || 0,
      valueClassName: 'text-progress-ink',
      hint: `of ${summary.totalTasks} total tasks`,
    },
    {
      label: 'Completed Tasks',
      value: statusCounts.COMPLETED || 0,
      valueClassName: 'text-success-ink',
      hint:
        summary.overdueCount > 0 ? (
          <span className="font-medium text-danger-ink">{summary.overdueCount} overdue</span>
        ) : (
          '0 overdue tasks'
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="Team Lead Portal"
        description="Supervise assigned teams, distribute subtasks, and review member submissions."
        actions={
          <>
            <Link to={`${base}/tasks`}>
              <Button variant="secondary" size="sm">
                <CheckSquare className="h-3.5 w-3.5" />
                Team Tasks
              </Button>
            </Link>
            <Link to={`${base}/reviews`}>
              <Button size="sm">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Review Queue ({reviewCount})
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
                Tasks Awaiting Review
              </h2>
              <Link
                to={`${base}/reviews`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Open Review Queue
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {reviewQueue.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  No tasks waiting for review right now.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {reviewQueue.map((task) => (
                    <Link
                      key={task._id}
                      to={`${base}/projects/${task.projectId?._id || task.projectId}/board?task=${task._id}`}
                      className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular shrink-0 text-[12px] text-ink-muted">
                            {task.taskKey}
                          </span>
                          <span className="truncate text-[14px] font-semibold text-ink">
                            {task.title}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[12px] text-ink-muted">
                          Submitted by {task.assigneeId?.name || 'Member'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <PriorityBadge priority={task.priority} />
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 dark:bg-violet-950/60 px-2.5 py-0.5 text-[11.5px] font-medium text-review-ink">
                          Inspect <ArrowRight className="h-3 w-3" />
                        </span>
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
                Team Member Progress & Workload
              </h2>
              <Link
                to={`${base}/teams`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                My teams
              </Link>
            </div>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              {memberWorkloads.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  No team members assigned to your teams yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {memberWorkloads.map((m) => (
                    <div
                      key={m.user._id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={m.user.name} color={m.user.avatarColor} size="sm" />
                        <div>
                          <div className="text-[13.5px] font-medium text-ink">
                            {m.user.name}
                          </div>
                          <div className="text-[12px] text-ink-muted">
                            {m.user.jobTitle || 'Team Member'}
                          </div>
                        </div>
                      </div>
                      <div className="tabular-nums flex flex-wrap items-center gap-4 text-[12.5px]">
                        <span className="text-ink-2">
                          Active: <strong className="text-ink">{m.inProgress}</strong>
                        </span>
                        <span className="text-review-ink">
                          Review: <strong>{m.inReview}</strong>
                        </span>
                        <span className="text-success-ink">
                          Done: <strong>{m.completed}</strong>/{m.totalTasks}
                        </span>
                        {m.overdue > 0 && (
                          <span className="font-medium text-danger-ink">{m.overdue} overdue</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Columns */}
        <div className="space-y-8 lg:col-span-4">
          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">My Teams</h2>
            {assignedTeams.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No teams assigned yet.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {assignedTeams.map((t) => (
                  <Link
                    key={t._id}
                    to={`${base}/teams`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2.5 transition-colors hover:bg-subtle"
                  >
                    <div className="min-w-0">
                      <div title={t.name} className="truncate text-[13px] font-medium text-ink">
                        {t.name}
                      </div>
                      <div className="text-[11.5px] text-ink-muted">
                        {t.department || 'General'}
                      </div>
                    </div>
                    <span className="tabular-nums shrink-0 text-[12px] text-ink-2">
                      {t.memberCount} members
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink">Upcoming Deadlines</h2>
            {upcomingTaskDeadlines.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No deadlines in the next 7 days.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {upcomingTaskDeadlines.slice(0, 5).map((t) => (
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
            <h2 className="text-[14px] font-semibold text-ink">Recent Team Activity</h2>
            {recentActivity.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No recent team activity.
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
