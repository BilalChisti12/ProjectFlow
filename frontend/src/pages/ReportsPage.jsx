import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import {
  HealthBadge,
  MilestoneBadge,
  StatusDotBadge,
} from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { shouldShowProjectHealth } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { downloadCsv } from '../lib/csvExport.js';
import { formatDate } from '../lib/formatters.js';
import { canViewReports, isAdmin } from '../lib/permissions.js';
import { ForbiddenPage } from './StatusPages.jsx';

export function ReportsPage() {
  const { workspace, workspaceId, currentUserRole } = useWorkspace();
  const [activeTab, setActiveTab] = useState('projects');

  const reportsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'reports'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/reports`),
    enabled: Boolean(workspaceId && canViewReports(currentUserRole)),
  });

  if (!canViewReports(currentUserRole)) {
    return (
      <ForbiddenPage message="Analytical reports are available to Admins, Project Managers, and Team Leads." />
    );
  }

  if (reportsQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-7 md:px-8">
        <LoadingSkeleton variant="dashboard" />
      </div>
    );
  }

  if (reportsQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-7 md:px-8">
        <ErrorRetry
          message={getErrorMessage(reportsQuery.error)}
          onRetry={() => reportsQuery.refetch()}
        />
      </div>
    );
  }

  const r = reportsQuery.data;
  const base = `/w/${workspace.slug}`;
  const tabs = [
    { id: 'projects', label: 'Project Performance' },
    { id: 'teams', label: 'Team Productivity' },
    ...(isAdmin(currentUserRole) ? [{ id: 'employees', label: 'Employee Performance' }] : []),
    { id: 'overdue', label: `Overdue & Delayed (${r.overdueTasks.length})` },
    { id: 'milestones', label: 'Milestones' },
  ];

  const handleExportCsv = () => {
    const slug = workspace.slug;
    if (activeTab === 'projects') {
      downloadCsv(
        `${slug}-project-performance.csv`,
        [
          'Key',
          'Name',
          'Client',
          'Status',
          'Health',
          'Manager',
          'Total Tasks',
          'Completed',
          'Overdue',
          'Progress %',
          'Deadline',
        ],
        r.projectPerformance.map((p) => [
          p.key,
          p.name,
          p.clientName || '',
          p.status,
          p.health,
          p.manager,
          p.totalTasks,
          p.completedTasks,
          p.overdueTasks,
          p.progress,
          formatDate(p.deadline),
        ])
      );
    } else if (activeTab === 'teams') {
      downloadCsv(
        `${slug}-team-productivity.csv`,
        [
          'Team',
          'Department',
          'Lead',
          'Members',
          'Total Tasks',
          'Completed',
          'Overdue',
          'Completion %',
        ],
        r.teamProductivity.map((t) => [
          t.name,
          t.department,
          t.lead,
          t.memberCount,
          t.totalTasks,
          t.completedTasks,
          t.overdueTasks,
          t.completionRate,
        ])
      );
    } else if (activeTab === 'employees') {
      downloadCsv(
        `${slug}-employee-performance.csv`,
        [
          'Name',
          'Email',
          'Department',
          'Job Title',
          'Total Tasks',
          'Completed',
          'In Progress',
          'Overdue',
          'Completion %',
        ],
        r.employeePerformance.map((e) => [
          e.name,
          e.email,
          e.department,
          e.jobTitle || '',
          e.totalTasks,
          e.completedTasks,
          e.inProgressTasks,
          e.overdueTasks,
          e.completionRate,
        ])
      );
    } else if (activeTab === 'overdue') {
      downloadCsv(
        `${slug}-overdue-tasks.csv`,
        ['Task Key', 'Title', 'Project', 'Assignee', 'Priority', 'Status', 'Due Date'],
        r.overdueTasks.map((t) => [
          t.taskKey,
          t.title,
          t.projectKey,
          t.assignee,
          t.priority,
          t.status,
          formatDate(t.dueDate),
        ])
      );
    } else {
      downloadCsv(
        `${slug}-milestones.csv`,
        ['Title', 'Project', 'Status', 'Due Date'],
        r.milestoneSummary.map((m) => [
          m.title,
          m.projectKey,
          m.status,
          formatDate(m.dueDate),
        ])
      );
    }
  };

  const summaryItems = [
    { label: 'Projects', value: r.projectStatusSummary.total },
    {
      label: 'Delayed / At Risk',
      value: r.delayedProjects.length,
      valueClassName: r.delayedProjects.length > 0 ? 'text-danger-ink' : 'text-ink',
    },
    { label: 'Total Tasks', value: r.taskCompletionSummary.total },
    {
      label: 'Completed',
      value: r.taskCompletionSummary.completed,
      valueClassName: 'text-success-ink',
    },
    {
      label: 'Overdue Tasks',
      value: r.taskCompletionSummary.overdue,
      valueClassName: r.taskCompletionSummary.overdue > 0 ? 'text-danger-ink' : 'text-ink',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 md:px-8">
      {/* Print-only executive header */}
      <div className="hidden border-b border-line pb-3 print:block">
        <div className="text-[11px] uppercase tracking-wider text-ink-muted">
          ProjectFlow Report · {workspace.name}
        </div>
        <div className="text-[18px] font-semibold text-ink">
          {tabs.find((t) => t.id === activeTab)?.label}
        </div>
        <div className="text-[12px] text-ink-muted">Generated {formatDate(new Date())}</div>
      </div>

      <div className="no-print">
        <PageHeader
          title={currentUserRole === 'TEAM_LEAD' ? 'Team Performance Reports' : 'Reports & Analytics'}
          description="Live database reports scoped to your organizational authority."
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print / PDF
              </Button>
              <Button size="sm" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </>
          }
        />
      </div>

      <MetricRail items={summaryItems} />

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Report categories"
        onKeyDown={(e) => {
          const order = tabs.map((t) => t.id);
          const idx = order.indexOf(activeTab);
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setActiveTab(order[(idx + 1) % order.length]);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setActiveTab(order[(idx - 1 + order.length) % order.length]);
          }
        }}
        className="no-print flex gap-4 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`reports-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`reports-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`shrink-0 border-b-2 px-1 py-2.5 text-[13px] font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-accent text-accent'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tables */}
      {activeTab === 'projects' &&
        (r.projectPerformance.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No project performance data"
            description="Project metrics appear once projects are created in your scope."
          />
        ) : (
          <div
            id="reports-panel-projects"
            role="tabpanel"
            aria-labelledby="reports-tab-projects"
            className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Manager</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Health</th>
                  <th className="px-4 py-2.5">Tasks</th>
                  <th className="px-4 py-2.5">Progress</th>
                  <th className="px-4 py-2.5">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.projectPerformance.map((p) => (
                  <tr key={p.projectId} className="transition-colors hover:bg-subtle">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        to={`${base}/projects/${p.projectId}/board`}
                        className="text-ink hover:text-accent"
                      >
                        <span className="font-mono-tabular mr-2 text-ink-muted">{p.key}</span>
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{p.clientName || '—'}</td>
                    <td className="px-4 py-3 text-ink-2">{p.manager}</td>
                    <td className="px-4 py-3">
                      <StatusDotBadge status={p.status} type="project" />
                    </td>
                    <td className="px-4 py-3">
                      {shouldShowProjectHealth(p.status, p.health) ? (
                        <HealthBadge health={p.health} />
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3 text-ink">
                      {p.completedTasks}/{p.totalTasks}{' '}
                      {p.overdueTasks > 0 && (
                        <span className="text-danger-ink">({p.overdueTasks} late)</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
                          <div
                            className="h-full rounded-full bg-accent-btn"
                            style={{ width: `${p.progress}%` }}
                          />
                        </div>
                        <span className="tabular-nums font-semibold text-ink">
                          {p.progress}%
                        </span>
                      </div>
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3 text-ink-muted">
                      {formatDate(p.deadline)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === 'teams' &&
        (r.teamProductivity.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No team productivity data"
            description="Create teams and assign tasks to track team delivery velocity."
          />
        ) : (
          <div
            id="reports-panel-teams"
            role="tabpanel"
            aria-labelledby="reports-tab-teams"
            className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px] print:text-[11px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Lead</th>
                  <th className="px-4 py-2.5">Members</th>
                  <th className="px-4 py-2.5">Completed / Total</th>
                  <th className="px-4 py-2.5">Overdue</th>
                  <th className="px-4 py-2.5">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.teamProductivity.map((t) => (
                  <tr key={t.teamId} className="transition-colors hover:bg-subtle">
                    <td className="px-4 py-3 font-medium text-ink">{t.name}</td>
                    <td className="px-4 py-3 text-ink-2">{t.department || '—'}</td>
                    <td className="px-4 py-3 text-ink-2">{t.lead}</td>
                    <td className="tabular-nums px-4 py-3">{t.memberCount}</td>
                    <td className="tabular-nums px-4 py-3">
                      {t.completedTasks}/{t.totalTasks}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-danger-ink">
                      {t.overdueTasks}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
                          <div
                            className="h-full rounded-full bg-success-ink"
                            style={{ width: `${t.completionRate}%` }}
                          />
                        </div>
                        <span className="tabular-nums font-semibold">{t.completionRate}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === 'employees' &&
        (r.employeePerformance.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No employee performance data"
            description="Employee completion metrics appear once tasks are assigned."
          />
        ) : (
          <div
            id="reports-panel-employees"
            role="tabpanel"
            aria-labelledby="reports-tab-employees"
            className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px] print:text-[11px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Title</th>
                  <th className="px-4 py-2.5">Assigned</th>
                  <th className="px-4 py-2.5">Completed</th>
                  <th className="px-4 py-2.5">Overdue</th>
                  <th className="px-4 py-2.5">Completion %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.employeePerformance.map((e) => (
                  <tr key={e.userId} className="transition-colors hover:bg-subtle">
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{e.name}</div>
                      <div className="text-[11.5px] text-ink-muted">{e.email}</div>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{e.department || '—'}</td>
                    <td className="px-4 py-3 text-ink-2">{e.jobTitle || '—'}</td>
                    <td className="tabular-nums px-4 py-3">{e.totalTasks}</td>
                    <td className="tabular-nums px-4 py-3 text-success-ink">{e.completedTasks}</td>
                    <td className="tabular-nums px-4 py-3 text-danger-ink">{e.overdueTasks}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
                          <div
                            className="h-full rounded-full bg-accent-btn"
                            style={{ width: `${e.completionRate}%` }}
                          />
                        </div>
                        <span className="tabular-nums font-semibold">{e.completionRate}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === 'overdue' &&
        (r.overdueTasks.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No overdue tasks"
            description="All scheduled tasks in your scope are currently on time."
          />
        ) : (
          <div
            id="reports-panel-overdue"
            role="tabpanel"
            aria-labelledby="reports-tab-overdue"
            className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px] print:text-[11px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Task</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Assignee</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.overdueTasks.map((t) => (
                  <tr key={t.taskId} className="transition-colors hover:bg-subtle">
                    <td className="px-4 py-3 font-medium text-ink">
                      {t.projectId ? (
                        <Link
                          to={`${base}/projects/${t.projectId}/board?task=${t.taskId}`}
                          className="hover:text-accent"
                        >
                          <span className="font-mono-tabular mr-2 text-ink-muted">
                            {t.taskKey}
                          </span>
                          {t.title}
                        </Link>
                      ) : (
                        <>
                          <span className="font-mono-tabular mr-2 text-ink-muted">
                            {t.taskKey}
                          </span>
                          {t.title}
                        </>
                      )}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-ink-2">{t.projectKey}</td>
                    <td className="px-4 py-3 text-ink-2">{t.assignee}</td>
                    <td className="px-4 py-3">
                      <StatusDotBadge status={t.status} />
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3 font-medium text-danger-ink">
                      {formatDate(t.dueDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === 'milestones' &&
        (r.milestoneSummary.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No milestones recorded"
            description="Milestones added to projects will be summarized here."
          />
        ) : (
          <div
            id="reports-panel-milestones"
            role="tabpanel"
            aria-labelledby="reports-tab-milestones"
            className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px] print:text-[11px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Milestone</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.milestoneSummary.map((m) => (
                  <tr key={m.milestoneId} className="transition-colors hover:bg-subtle">
                    <td className="px-4 py-3 font-medium text-ink">{m.title}</td>
                    <td className="px-4 py-3 text-ink-2">
                      <span className="font-mono-tabular mr-1.5 text-ink-muted">
                        {m.projectKey}
                      </span>
                      · {m.projectName}
                    </td>
                    <td className="px-4 py-3">
                      <MilestoneBadge status={m.status} />
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-4 py-3 text-ink-muted">
                      {formatDate(m.dueDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
