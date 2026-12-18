import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, CheckSquare, GitBranch, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { PriorityBadge, StatusDotBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { SearchInput, filterSelectClass } from '../components/Input.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
} from '../constants/enums.js';
import { TaskCreateModal } from '../features/kanban/TaskCreateModal.jsx';
import { TaskDrawer } from '../features/kanban/TaskDrawer.jsx';
import { useWorkspaceMemberOptions } from '../hooks/useWorkspaceMemberOptions.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatShortDate, isOverdue } from '../lib/formatters.js';
import {
  canCreateMajorTasks,
  getEffectiveProjectRole,
  isMember,
  isTeamLead,
} from '../lib/permissions.js';
import { invalidateTasksAndBoard } from '../lib/queryInvalidation.js';

const PRIORITY_WEIGHT = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

export function TasksHubPage() {
  const { workspaceId, workspaceRole, currentUserRole, projects, members: contextMembers } =
    useWorkspace();
  const members = useWorkspaceMemberOptions(workspaceId, contextMembers);
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState('default');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [createProjectId, setCreateProjectId] = useState('');
  const selectedTaskId = searchParams.get('task');

  const openTask = (taskId) => setSearchParams({ task: taskId });
  const closeTask = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next);
  };

  const tasksQuery = useQuery({
    queryKey: [
      'workspace',
      workspaceId,
      'tasks-hub',
      { searchTerm, projectFilter, statusFilter, priorityFilter, overdueOnly, page },
    ],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50', page: String(page) });
      if (searchTerm.trim()) params.set('q', searchTerm.trim());
      if (projectFilter) params.set('projectId', projectFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (overdueOnly) params.set('overdue', 'true');
      return api.get(`/workspaces/${workspaceId}/tasks?${params.toString()}`);
    },
    enabled: Boolean(workspaceId),
  });

  const quickMoveMutation = useMutation({
    mutationFn: ({ taskId, status }) =>
      api.patch(`/workspaces/${workspaceId}/tasks/${taskId}/move`, { status }),
    onSuccess: () => {
      invalidateTasksAndBoard(queryClient, workspaceId);
      showToast('Task status updated');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const rawTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const tasksTotal = tasksQuery.data?.meta?.total ?? rawTasks.length;
  const tasks = useMemo(() => {
    if (sortBy === 'dueAsc') {
      return [...rawTasks].sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return new Date(a.dueDate) - new Date(b.dueDate);
      });
    }
    if (sortBy === 'priorityDesc') {
      return [...rawTasks].sort(
        (a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0)
      );
    }
    return rawTasks;
  }, [rawTasks, sortBy]);
  const selectedTaskObj = selectedTaskId
    ? tasks.find((t) => String(t._id) === String(selectedTaskId))
    : null;
  const selectedTaskProjectId =
    selectedTaskObj?.projectId?._id || selectedTaskObj?.projectId || null;
  const title = isMember(currentUserRole)
    ? 'My Tasks'
    : isTeamLead(currentUserRole)
      ? 'Team Tasks'
      : 'Project Tasks';

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'ARCHIVED'),
    [projects]
  );
  const projectById = useMemo(
    () => new Map(projects.map((p) => [String(p._id), p])),
    [projects]
  );
  const roleForProject = (projId) =>
    getEffectiveProjectRole(projectById.get(String(projId)), currentUserRole, workspaceRole);
  const creatableProjects = useMemo(
    () =>
      activeProjects.filter((p) =>
        canCreateMajorTasks(getEffectiveProjectRole(p, currentUserRole, workspaceRole))
      ),
    [activeProjects, currentUserRole, workspaceRole]
  );

  const hasFilters = Boolean(
    searchTerm.trim() || projectFilter || statusFilter || priorityFilter || overdueOnly
  );
  const overdueCount = tasks.filter((t) => isOverdue(t.dueDate, t.status)).length;

  const clearFilters = () => {
    setSearchTerm('');
    setProjectFilter('');
    setStatusFilter('');
    setPriorityFilter('');
    setOverdueOnly(false);
    setPage(1);
  };

  const renderQuickAction = (task, projId) => {
    const isMoving =
      quickMoveMutation.isPending && quickMoveMutation.variables?.taskId === task._id;
    const isArchivedProject = projectById.get(String(projId))?.status === 'ARCHIVED';

    if (!isArchivedProject && (task.status === 'TODO' || task.status === 'BACKLOG')) {
      return (
        <Button
          size="xs"
          variant="secondary"
          loading={isMoving}
          onClick={() =>
            quickMoveMutation.mutate({
              taskId: task._id,
              status: 'IN_PROGRESS',
            })
          }
        >
          Start
        </Button>
      );
    }
    if (!isArchivedProject && (task.status === 'IN_PROGRESS' || task.status === 'CHANGES_REQUESTED')) {
      return (
        <Button
          size="xs"
          variant="secondary"
          loading={isMoving}
          onClick={() =>
            quickMoveMutation.mutate({
              taskId: task._id,
              status: 'IN_REVIEW',
            })
          }
        >
          Submit Review
        </Button>
      );
    }
    return (
      <Button
        size="xs"
        variant="ghost"
        onClick={() => openTask(task._id)}
      >
        Open
      </Button>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title={title}
        description={
          isMember(currentUserRole)
            ? 'Update your assigned tasks, track progress, submit for review, or request extensions.'
            : 'Filter, assign, break down subtasks, and monitor execution across projects.'
        }
        actions={
          creatableProjects.length > 0 && (
            <Button
              size="sm"
              onClick={() => {
                const matched = creatableProjects.find(
                  (p) => String(p._id) === String(projectFilter)
                );
                setCreateProjectId(matched?._id || creatableProjects[0]._id);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Task
            </Button>
          )
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setSearchTerm('');
              setPage(1);
            }}
            placeholder="Search key or title..."
            ariaLabel="Search tasks"
          />

          <select
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by project"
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className={filterSelectClass}
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by priority"
            className={filterSelectClass}
          >
            <option value="">All priorities</option>
            {TASK_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                {TASK_PRIORITY_META[pr].label}
              </option>
            ))}
          </select>

          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink-2 transition-colors hover:bg-rail">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                setOverdueOnly(e.target.checked);
                setPage(1);
              }}
              className="accent-danger-btn"
            />
            <span>Overdue only</span>
          </label>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>

        {!tasksQuery.isLoading && !tasksQuery.isError && (
          <div className="flex items-center gap-2.5 tabular-nums text-[12px] text-ink-muted">
            <label className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              <select
                aria-label="Sort tasks"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className={filterSelectClass}
              >
                <option value="default">Default order</option>
                <option value="dueAsc">Due date (earliest)</option>
                <option value="priorityDesc">Priority (highest)</option>
              </select>
            </label>
            <span>
              {tasksTotal} {tasksTotal === 1 ? 'task' : 'tasks'}
            </span>
            {overdueCount > 0 && (
              <span className="font-medium text-danger-ink">
                · {overdueCount} overdue
              </span>
            )}
          </div>
        )}
      </div>

      {/* Tasks List & Table */}
      {tasksQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : tasksQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(tasksQuery.error)}
          onRetry={() => tasksQuery.refetch()}
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={hasFilters ? 'No tasks match your filters' : 'No tasks found'}
          description={
            hasFilters
              ? 'Adjust or clear your filters to view tasks in your scope.'
              : 'Tasks matching your scope will appear here once created.'
          }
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
          {/* Mobile Cards */}
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
            {tasks.map((task) => {
              const overdue = isOverdue(task.dueDate, task.status);
              const projId = task.projectId?._id || task.projectId;
              return (
                <div key={task._id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      title={task.title}
                      onClick={() => openTask(task._id)}
                      className="min-w-0 text-left font-medium text-ink hover:text-accent"
                    >
                      <span className="font-mono-tabular mr-1.5 text-[12px] text-ink-muted">
                        {task.taskKey}
                      </span>
                      {task.title}
                    </button>
                    <span className="font-mono-tabular shrink-0 text-[11.5px] font-medium text-ink-muted">
                      {task.projectId?.key || '—'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDotBadge status={task.status} />
                    <PriorityBadge priority={task.priority} />
                    {task.dueDate && (
                      <span
                        className={`tabular-nums text-[11.5px] ${
                          overdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
                        }`}
                      >
                        Due {formatShortDate(task.dueDate)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {task.assigneeId ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
                        <Avatar
                          name={task.assigneeId.name}
                          color={task.assigneeId.avatarColor}
                          size="xs"
                        />
                        {task.assigneeId.name}
                      </span>
                    ) : (
                      <span className="text-[12px] text-ink-muted">Unassigned</span>
                    )}
                    {renderQuickAction(task, projId)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Task</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Priority</th>
                  <th className="px-4 py-2.5">Assignee</th>
                  <th className="px-4 py-2.5">Due</th>
                  <th className="px-4 py-2.5 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tasks.map((task) => {
                  const overdue = isOverdue(task.dueDate, task.status);
                  const projId = task.projectId?._id || task.projectId;
                  return (
                    <tr key={task._id} className="transition-colors hover:bg-subtle">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          title={task.title}
                          onClick={() => openTask(task._id)}
                          className="text-left font-medium text-ink hover:text-accent"
                        >
                          <span className="font-mono-tabular mr-2 text-[12px] text-ink-muted">
                            {task.taskKey}
                          </span>
                          {task.title}
                        </button>
                        {(task.parentTaskId || task.dependencies?.length > 0) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                            {task.parentTaskId && (
                              <span>Subtask of {task.parentTaskId.taskKey}</span>
                            )}
                            {task.dependencies?.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <GitBranch className="h-3 w-3" aria-hidden="true" />
                                {task.dependencies.length}{' '}
                                {task.dependencies.length === 1 ? 'dependency' : 'dependencies'}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-ink-2">
                        {task.projectId?.key || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusDotBadge status={task.status} />
                      </td>
                      <td className="px-4 py-3">
                        <PriorityBadge priority={task.priority} />
                      </td>
                      <td className="px-4 py-3">
                        {task.assigneeId ? (
                          <span className="inline-flex items-center gap-1.5 text-ink">
                            <Avatar
                              name={task.assigneeId.name}
                              color={task.assigneeId.avatarColor}
                              size="xs"
                            />
                            <span className="whitespace-nowrap">{task.assigneeId.name}</span>
                          </span>
                        ) : (
                          <span className="text-ink-muted">Unassigned</span>
                        )}
                      </td>
                      <td
                        className={`tabular-nums whitespace-nowrap px-4 py-3 ${
                          overdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
                        }`}
                      >
                        {formatShortDate(task.dueDate) || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {renderQuickAction(task, projId)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationControls
            meta={tasksQuery.data?.meta}
            page={page}
            onPageChange={setPage}
          />
        </>
      )}

      {createProjectId && (
        <TaskCreateModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          workspaceId={workspaceId}
          projectId={createProjectId}
          projects={creatableProjects}
          onProjectChange={setCreateProjectId}
          members={members}
        />
      )}

      <TaskDrawer
        taskId={selectedTaskId}
        onClose={closeTask}
        onSelectTask={openTask}
        workspaceId={workspaceId}
        projectId={selectedTaskProjectId}
        members={members}
        currentUserRole={
          selectedTaskObj ? roleForProject(selectedTaskProjectId) : currentUserRole
        }
        isArchived={Boolean(
          selectedTaskObj && projectById.get(String(selectedTaskProjectId))?.status === 'ARCHIVED'
        )}
      />
    </div>
  );
}
