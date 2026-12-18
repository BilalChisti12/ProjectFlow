import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  EyeOff,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import {
  MilestoneBadge,
  PriorityBadge,
  ProjectStatusBadges,
  RoleBadge,
  StatusDotBadge,
} from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Input, SearchInput, filterSelectClass } from '../components/Input.jsx';
import { Modal } from '../components/Modal.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import {
  ANNOUNCEMENT_SCOPE_META,
  MILESTONE_STATUSES,
  MILESTONE_STATUS_META,
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
} from '../constants/enums.js';
import { KanbanColumn } from '../features/kanban/KanbanColumn.jsx';
import { TaskCard } from '../features/kanban/TaskCard.jsx';
import { TaskCreateModal } from '../features/kanban/TaskCreateModal.jsx';
import { TaskDrawer } from '../features/kanban/TaskDrawer.jsx';
import { ProjectModal } from '../features/projects/ProjectModal.jsx';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { useWorkspaceMemberOptions } from '../hooks/useWorkspaceMemberOptions.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import {
  formatBytes,
  formatDate,
  formatRelativeTime,
  formatShortDate,
  isOverdue,
} from '../lib/formatters.js';
import {
  canCreateMajorTasks,
  canCreateSubtasks,
  canManageMilestones,
  canManageProjects,
  getEffectiveProjectRole,
} from '../lib/permissions.js';
import { invalidateMilestones, invalidateTasksAndBoard } from '../lib/queryInvalidation.js';
import { ForbiddenPage, NotFoundPage } from './StatusPages.jsx';

const MAX_FILE_BYTES = runtimeConfig.maxAttachmentBytes;

export function BoardPage() {
  const { projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { workspace, workspaceId, workspaceRole, currentUserRole, members: contextMembers } =
    useWorkspace();
  const members = useWorkspaceMemberOptions(workspaceId, contextMembers);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [viewTab, setViewTab] = useState('board');
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [mobileStatus, setMobileStatus] = useState('TODO');
  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaultStatus, setCreateDefaultStatus] = useState('TODO');
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [activeDragId, setActiveDragId] = useState(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [hideEmptyCols, setHideEmptyCols] = useState(false);
  const [blockedPrompt, setBlockedPrompt] = useState(null);
  const [blockedReasonText, setBlockedReasonText] = useState('');
  const [deleteFileTarget, setDeleteFileTarget] = useState(null);
  const boardScrollRef = useRef(null);

  const selectedTaskId = searchParams.get('task');

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const projectQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'project', projectId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/projects/${projectId}`),
    enabled: Boolean(workspaceId && projectId),
    retry: (count, err) =>
      err?.status !== 404 && err?.status !== 403 && err?.status !== 400 && count < 1,
  });

  const tasksQueryKey = useMemo(
    () => ['workspace', workspaceId, 'project', projectId, 'tasks'],
    [workspaceId, projectId]
  );

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey,
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/projects/${projectId}/tasks?limit=200`),
    enabled: Boolean(workspaceId && projectId),
  });

  const moveTaskMutation = useMutation({
    mutationFn: ({ taskId, status, targetIndex, blockedReason }) =>
      api.patch(`/workspaces/${workspaceId}/tasks/${taskId}/move`, {
        status,
        ...(targetIndex !== undefined ? { targetIndex } : {}),
        ...(blockedReason ? { blockedReason } : {}),
      }),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: tasksQueryKey });
      const previous = queryClient.getQueryData(tasksQueryKey);
      if (previous?.data) {
        queryClient.setQueryData(tasksQueryKey, {
          ...previous,
          data: previous.data.map((item) =>
            item._id === taskId ? { ...item, status } : item
          ),
        });
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(tasksQueryKey, context.previous);
      }
      showToast(getErrorMessage(err, 'Failed to move task'), 'error');
    },
    onSettled: () => {
      invalidateTasksAndBoard(queryClient, workspaceId, projectId);
    },
  });

  const uploadProjectFileMutation = useMutation({
    mutationFn: (file) => {
      const fd = new FormData();
      fd.append('projectId', projectId);
      fd.append('file', file);
      return api.upload(`/workspaces/${workspaceId}/attachments`, fd);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project', projectId] });
      showToast('Project file uploaded');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteProjectFileMutation = useMutation({
    mutationFn: (attachmentId) =>
      api.delete(`/workspaces/${workspaceId}/attachments/${attachmentId}`),
    onSuccess: () => {
      setDeleteFileTarget(null);
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'project', projectId] });
      showToast('Attachment removed');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const milestoneStatusMutation = useMutation({
    mutationFn: ({ milestoneId, status }) =>
      api.patch(`/workspaces/${workspaceId}/milestones/${milestoneId}`, { status }),
    onSuccess: () => {
      invalidateMilestones(queryClient, workspaceId, projectId);
      showToast('Milestone updated');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTasks.filter((task) => {
      if (q) {
        const matchesTitle = task.title?.toLowerCase().includes(q);
        const matchesKey = task.taskKey?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesKey) return false;
      }
      if (assigneeFilter === 'unassigned') {
        if (task.assigneeId) return false;
      } else if (assigneeFilter) {
        if (String(task.assigneeId?._id || '') !== assigneeFilter) return false;
      }
      if (priorityFilter && task.priority !== priorityFilter) {
        return false;
      }
      return true;
    });
  }, [allTasks, searchQuery, assigneeFilter, priorityFilter]);

  const grouped = useMemo(() => {
    const map = {};
    for (const st of TASK_STATUSES) map[st] = [];
    for (const task of filteredTasks) {
      if (map[task.status]) {
        map[task.status].push(task);
      }
    }
    return map;
  }, [filteredTasks]);

  const activeDragTask = useMemo(
    () => allTasks.find((t) => t._id === activeDragId) || null,
    [allTasks, activeDragId]
  );

  const openTaskDrawer = (taskId) => {
    setSearchParams({ task: taskId });
  };

  const closeTaskDrawer = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next);
  };

  const handleStatusSelect = (task, nextStatus) => {
    if (task.status === nextStatus) return;
    if (nextStatus === 'BLOCKED' && !task.blockedReason) {
      setBlockedReasonText('');
      setBlockedPrompt({ task, status: nextStatus });
      return;
    }
    moveTaskMutation.mutate({ taskId: task._id, status: nextStatus });
  };

  const handleDragStart = (event) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;

    const draggedId = String(active.id);
    const overId = String(over.id);
    const draggedTask = allTasks.find((t) => t._id === draggedId);
    if (!draggedTask) return;

    let targetStatus = draggedTask.status;
    let targetIndex;

    if (TASK_STATUSES.includes(overId)) {
      targetStatus = overId;
      targetIndex = grouped[targetStatus].filter((t) => t._id !== draggedId).length;
    } else {
      const overTask = allTasks.find((t) => t._id === overId);
      if (!overTask) return;
      targetStatus = overTask.status;
      const columnTasks = grouped[targetStatus].filter((t) => t._id !== draggedId);
      const idx = columnTasks.findIndex((t) => t._id === overId);
      targetIndex = idx >= 0 ? idx : columnTasks.length;
    }

    if (draggedId === overId) return;
    if (projectRole === 'MEMBER' && targetStatus === 'COMPLETED' && draggedTask.status !== 'COMPLETED') {
      showToast('Members must submit tasks to In Review instead of Completed', 'error');
      return;
    }
    if (targetStatus === 'BLOCKED' && !draggedTask.blockedReason) {
      setBlockedReasonText('');
      setBlockedPrompt({ task: draggedTask, status: targetStatus, targetIndex });
      return;
    }

    moveTaskMutation.mutate({
      taskId: draggedId,
      status: targetStatus,
      targetIndex,
    });
  };

  const handleFileUpload = (file) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      showToast(
        `File exceeds the ${runtimeConfig.maxAttachmentSizeMb} MB attachment limit`,
        'error'
      );
      return;
    }
    uploadProjectFileMutation.mutate(file);
  };

  if (projectQuery.isLoading || tasksQuery.isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-7 md:px-8">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (projectQuery.isError) {
    if (projectQuery.error?.status === 403) {
      return <ForbiddenPage message={getErrorMessage(projectQuery.error)} />;
    }
    if (projectQuery.error?.status === 404 || projectQuery.error?.status === 400) {
      return (
        <NotFoundPage
          title="Project not found"
          message="This project does not exist inside the current workspace."
        />
      );
    }
    return (
      <div className="mx-auto max-w-4xl px-4 py-7 md:px-8">
        <ErrorRetry
          message={getErrorMessage(projectQuery.error, 'Could not load project')}
          onRetry={() => projectQuery.refetch()}
        />
      </div>
    );
  }

  if (tasksQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-7 md:px-8">
        <ErrorRetry
          message={getErrorMessage(tasksQuery.error, 'Could not load project tasks')}
          onRetry={() => tasksQuery.refetch()}
        />
      </div>
    );
  }

  const {
    project,
    milestones = [],
    attachments = [],
    announcements = [],
    activities = [],
  } = projectQuery.data;

  const isArchived = project.status === 'ARCHIVED';
  const projectRole = getEffectiveProjectRole(project, currentUserRole, workspaceRole);
  const canManage = canManageProjects(projectRole);
  const canAddMajor = canCreateMajorTasks(projectRole);
  const canAddSub = canCreateSubtasks(projectRole);
  const hasFilters = Boolean(searchQuery.trim() || assigneeFilter || priorityFilter);
  const isMyTasksActive = Boolean(user?._id && assigneeFilter === String(user._id));
  const priorityMeta = TASK_PRIORITY_META[project.priority] || TASK_PRIORITY_META.MEDIUM;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-7 md:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link
            to={`/w/${workspace.slug}/projects`}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Projects
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <span className="font-mono-tabular text-[13px] font-medium text-ink-muted">
              {project.key}
            </span>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
              {project.name}
            </h1>
            <ProjectStatusBadges status={project.status} health={project.health} />
            <RoleBadge role={projectRole} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-ink-muted">
            {project.clientName && (
              <>
                <span className="font-medium text-ink-2">{project.clientName}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>PM: {project.managerId?.name || 'Unassigned'}</span>
            {project.teamLeadIds?.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Leads: {project.teamLeadIds.map((u) => u.name).filter(Boolean).join(', ')}
                </span>
              </>
            )}
            {project.memberIds?.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{project.memberIds.length} members</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className={priorityMeta.color}>{priorityMeta.label} priority</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-1.5 w-18 overflow-hidden rounded-full bg-line">
                <span
                  className="block h-full rounded-full bg-success-ink"
                  style={{ width: `${project.progress ?? 0}%` }}
                />
              </span>
              <span className="tabular-nums font-medium text-ink">
                {project.progress ?? 0}%
              </span>
            </span>
            {(project.startDate || project.endDate || project.deadline) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatDate(project.startDate)} →{' '}
                  {formatDate(project.endDate || project.deadline)}
                </span>
              </>
            )}
          </div>
          {project.description && (
            <p className="mt-2 max-w-3xl text-[13.5px] leading-relaxed text-ink-2">
              {project.description}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canManage && (
            <Button variant="secondary" size="sm" onClick={() => setEditProjectOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit Project
            </Button>
          )}
          {canAddMajor && (
            <Button
              size="sm"
              disabled={isArchived}
              onClick={() => {
                setCreateDefaultStatus('TODO');
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Task
            </Button>
          )}
        </div>
      </div>

      {isArchived && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-[13px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200"
        >
          This project is archived. Tasks are read-only until reactivated.
        </div>
      )}

      {/* View Switcher Tabs */}
      <div
        role="tablist"
        aria-label="Project views"
        onKeyDown={(e) => {
          const order = ['board', 'list', 'milestones', 'files', 'activity'];
          const idx = order.indexOf(viewTab);
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setViewTab(order[(idx + 1) % order.length]);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setViewTab(order[(idx - 1 + order.length) % order.length]);
          }
        }}
        className="flex gap-3 overflow-x-auto border-b border-line"
      >
        {[
          { id: 'board', label: `Kanban Board (${filteredTasks.length})` },
          { id: 'list', label: `Task List (${filteredTasks.length})` },
          { id: 'milestones', label: `Milestones & Objectives (${milestones.length})` },
          { id: 'files', label: `Files (${attachments.length})` },
          { id: 'activity', label: 'Announcements & Activity' },
        ].map((tab) => (
          <button
            key={tab.id}
            id={`project-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={viewTab === tab.id}
            aria-controls={`project-panel-${tab.id}`}
            onClick={() => setViewTab(tab.id)}
            className={`shrink-0 border-b-2 px-1 py-2.5 text-[13px] font-medium transition-colors ${
              viewTab === tab.id
                ? 'border-accent text-accent'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters for Board & List */}
      {(viewTab === 'board' || viewTab === 'list') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Filter by key or title..."
              ariaLabel="Filter tasks"
            />

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Filter by assignee"
              className={filterSelectClass}
            >
              <option value="">All assignees</option>
              <option value="unassigned">Unassigned</option>
              {members
                .filter((m) => m.isActive !== false)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user?.name}
                  </option>
                ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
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

            {user?._id && (
              <Button
                variant={isMyTasksActive ? 'primary' : 'secondary'}
                size="sm"
                onClick={() =>
                  setAssigneeFilter(isMyTasksActive ? '' : String(user._id))
                }
              >
                My tasks
              </Button>
            )}

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setAssigneeFilter('');
                  setPriorityFilter('');
                }}
              >
                Clear
              </Button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {viewTab === 'board' && (
              <Button
                variant={hideEmptyCols ? 'secondary' : 'ghost'}
                size="xs"
                onClick={() => setHideEmptyCols((v) => !v)}
              >
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                {hideEmptyCols ? 'Show empty' : 'Hide empty'}
              </Button>
            )}
            <span className="tabular-nums text-[12px] text-ink-muted">
              {filteredTasks.length} of {tasksQuery.data?.meta?.total ?? allTasks.length} tasks
            </span>
          </div>
        </div>
      )}

      {tasksQuery.data?.meta?.total > allTasks.length && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-2 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200">
          Showing the first {allTasks.length} of {tasksQuery.data.meta.total} project tasks. Filter by assignee or key in the Tasks Hub for full search.
        </div>
      )}

      {/* TAB 1: KANBAN BOARD (7 Statuses) */}
      {viewTab === 'board' && (
        <div id="project-panel-board" role="tabpanel" aria-labelledby="project-tab-board" className="space-y-3">
          {hasFilters && filteredTasks.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle px-4 py-2.5 text-[13px] text-ink-2">
              <span>No tasks match your current filters across any column.</span>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  setSearchQuery('');
                  setAssigneeFilter('');
                  setPriorityFilter('');
                }}
              >
                Clear filters
              </Button>
            </div>
          )}

          {/* Desktop Stage-Jump Strip (avoids blind 2016px scrolling) */}
          <div className="hidden flex-wrap items-center gap-1.5 md:flex">
            {TASK_STATUSES.map((st) => {
              const count = grouped[st].length;
              if (hideEmptyCols && count === 0) return null;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    const el = document.getElementById(`kanban-col-${st}`);
                    el?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-2 transition-colors hover:border-border-hover hover:bg-hover hover:text-ink"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: TASK_STATUS_META[st].dot }}
                    aria-hidden="true"
                  />
                  <span>{TASK_STATUS_META[st].label}</span>
                  <span className="tabular-nums text-ink-muted">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-b border-line pb-2.5 md:hidden">
            {TASK_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={mobileStatus === st}
                onClick={() => setMobileStatus(st)}
                className={`shrink-0 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  mobileStatus === st
                    ? 'bg-accent-btn text-white'
                    : 'bg-rail text-ink-2 hover:bg-hover'
                }`}
              >
                {TASK_STATUS_META[st].label} ({grouped[st].length})
              </button>
            ))}
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div ref={boardScrollRef} className="flex gap-3.5 overflow-x-auto pb-4">
              {TASK_STATUSES.map((status) => {
                if (hideEmptyCols && grouped[status].length === 0) return null;
                return (
                  <div
                    key={status}
                    id={`kanban-col-${status}`}
                    className={
                      mobileStatus === status
                        ? 'block w-full md:w-[276px] md:shrink-0'
                        : 'hidden md:block md:w-[276px] md:shrink-0'
                    }
                  >
                    <KanbanColumn
                      status={status}
                      tasks={grouped[status]}
                      onOpenTask={openTaskDrawer}
                      onStatusChange={handleStatusSelect}
                      onQuickCreate={(colStatus) => {
                        setCreateDefaultStatus(colStatus);
                        setCreateOpen(true);
                      }}
                      userRole={projectRole}
                      canQuickCreate={canAddMajor}
                      disabled={isArchived}
                    />
                  </div>
                );
              })}
            </div>

            <DragOverlay>
              {activeDragTask ? (
                <TaskCard
                  task={activeDragTask}
                  onOpen={() => {}}
                  onStatusChange={() => {}}
                  userRole={projectRole}
                  isOverlay
                />
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      )}

      {/* TAB 2: TASK LIST VIEW */}
      {viewTab === 'list' &&
        (filteredTasks.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={hasFilters ? 'No tasks match your filters' : 'No tasks in this project'}
            description={
              hasFilters
                ? 'Try clearing your search or priority/assignee filters.'
                : 'Create the first task to start tracking progress.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setAssigneeFilter('');
                    setPriorityFilter('');
                  }}
                >
                  Clear filters
                </Button>
              ) : canAddMajor && !isArchived ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setCreateDefaultStatus('TODO');
                    setCreateOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  New Task
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Key</th>
                  <th className="px-4 py-2.5">Title</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Priority</th>
                  <th className="px-4 py-2.5">Assignee</th>
                  <th className="px-4 py-2.5">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredTasks.map((t) => {
                  const overdue = isOverdue(t.dueDate, t.status);
                  return (
                    <tr key={t._id} className="transition-colors hover:bg-subtle">
                      <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-ink-muted">
                        {t.taskKey}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openTaskDrawer(t._id)}
                          className="text-left font-medium text-ink hover:text-accent"
                        >
                          {t.title}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <StatusDotBadge status={t.status} />
                      </td>
                      <td className="px-4 py-3">
                        <PriorityBadge priority={t.priority} />
                      </td>
                      <td className="px-4 py-3 text-ink-2">
                        {t.assigneeId ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Avatar
                              name={t.assigneeId.name}
                              color={t.assigneeId.avatarColor}
                              size="xs"
                            />
                            <span className="whitespace-nowrap">{t.assigneeId.name}</span>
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
                        {formatShortDate(t.dueDate) || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {/* TAB 3: MILESTONES & OBJECTIVES */}
      {viewTab === 'milestones' && (
        <div className="grid gap-8 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="text-[15px] font-semibold text-ink">Project Objectives</h2>
            {!project.objectives || project.objectives.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No objectives defined. Edit project to add measurable objectives.
              </p>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface text-[13.5px] text-ink">
                {project.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 px-4 py-3">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">Milestones</h2>
              <Link
                to={`/w/${workspace.slug}/milestones`}
                className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
              >
                Manage milestones
              </Link>
            </div>
            {milestones.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No milestones created yet.
              </p>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {milestones.map((m) => (
                  <div
                    key={m._id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium text-ink">
                        {m.title}
                      </div>
                      <div className="tabular-nums text-[12px] text-ink-muted">
                        Due {formatDate(m.dueDate)}
                      </div>
                    </div>
                    {canManageMilestones(projectRole) ? (
                      <select
                        aria-label={`Status for ${m.title}`}
                        value={m.status}
                        onChange={(e) =>
                          milestoneStatusMutation.mutate({
                            milestoneId: m._id,
                            status: e.target.value,
                          })
                        }
                        className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
                      >
                        {MILESTONE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {MILESTONE_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <MilestoneBadge status={m.status} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: PROJECT FILES */}
      {viewTab === 'files' && (
        <div className="space-y-4">
          {!isArchived && (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileUpload(file);
              }}
              className={`flex cursor-pointer items-center justify-center rounded-lg border border-dashed px-4 py-5 text-[13.5px] font-medium transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30 ${
                isDraggingFile
                  ? 'border-accent bg-accent-soft/70 text-accent-ink'
                  : 'border-line-strong bg-subtle text-accent hover:bg-hover'
              }`}
            >
              <Paperclip className="mr-2 h-4 w-4" aria-hidden="true" />
              {uploadProjectFileMutation.isPending
                ? 'Uploading...'
                : `Click or drop a file to attach (max ${runtimeConfig.maxAttachmentSizeMb} MB)`}
              <input
                type="file"
                className="sr-only"
                disabled={uploadProjectFileMutation.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  handleFileUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
          )}
          {attachments.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-muted">
              No project-level files uploaded yet.
            </p>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {attachments.map((att) => (
                <div
                  key={att._id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <div title={att.originalName} className="truncate font-medium text-ink">
                      {att.originalName}
                    </div>
                    <div className="tabular-nums text-[12px] text-ink-muted">
                      {formatBytes(att.size)} · Uploaded by {att.uploadedBy?.name}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.downloadBlob(
                            `/workspaces/${workspaceId}/attachments/${att._id}/download`,
                            { filename: att.originalName }
                          );
                        } catch (err) {
                          showToast(getErrorMessage(err, 'Unable to download attachment'), 'error');
                        }
                      }}
                      aria-label={`Download ${att.originalName}`}
                      title="Download"
                      className="rounded-md p-2 text-accent transition-colors hover:bg-hover"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {(String(att.uploadedBy?._id) === String(user?._id) || canManage) && (
                      <button
                        type="button"
                        onClick={() => setDeleteFileTarget(att)}
                        aria-label={`Delete ${att.originalName}`}
                        title="Delete file"
                        className="rounded-md p-2 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ANNOUNCEMENTS & ACTIVITY */}
      {viewTab === 'activity' && (
        <div className="grid gap-8 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="text-[15px] font-semibold text-ink">
              Project Announcements
            </h2>
            {announcements.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No announcements for this project.
              </p>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {announcements.map((a) => {
                  const scopeMeta =
                    ANNOUNCEMENT_SCOPE_META[a.scope] || ANNOUNCEMENT_SCOPE_META.PROJECT;
                  return (
                    <div key={a._id} className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[14px] font-semibold text-ink">
                          {a.title}
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${scopeMeta.bg} ${scopeMeta.text}`}
                        >
                          {scopeMeta.label}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-[13px] text-ink-2">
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
          </section>

          <section className="space-y-3">
            <h2 className="text-[15px] font-semibold text-ink">
              Project Activity Log
            </h2>
            {activities.length === 0 ? (
              <p className="border-t border-line pt-3 text-[13px] text-ink-muted">
                No activity recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {activities.map((act) => (
                  <div key={act._id} className="py-2.5 text-[12.5px]">
                    <span className="font-medium text-ink">{act.actorName}</span>{' '}
                    <span className="text-ink-2">{act.summary}</span>
                    <div className="mt-0.5 text-[11.5px] text-ink-muted">
                      {formatRelativeTime(act.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {(canAddMajor || canAddSub) && (
        <TaskCreateModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          workspaceId={workspaceId}
          projectId={projectId}
          members={members}
          teams={project.teamIds || []}
          existingTasks={allTasks}
          defaultStatus={createDefaultStatus}
        />
      )}

      <TaskDrawer
        taskId={selectedTaskId}
        onClose={closeTaskDrawer}
        onSelectTask={openTaskDrawer}
        workspaceId={workspaceId}
        projectId={projectId}
        members={members}
        currentUserRole={projectRole}
        isArchived={isArchived}
      />

      <ProjectModal
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        workspaceId={workspaceId}
        project={project}
      />

      {/* Block Task Reason Prompt */}
      <Modal
        open={Boolean(blockedPrompt)}
        onClose={() => setBlockedPrompt(null)}
        title={`Mark ${blockedPrompt?.task?.taskKey || 'Task'} as Blocked`}
        description="Provide a brief blocker note so leadership knows why progress paused."
      >
        <div className="space-y-4">
          <Input
            id="board-blocked-reason"
            label="Blocked reason"
            placeholder="Waiting on API credentials or dependency..."
            value={blockedReasonText}
            onChange={(e) => setBlockedReasonText(e.target.value)}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setBlockedPrompt(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={moveTaskMutation.isPending}
              onClick={() => {
                if (!blockedPrompt) return;
                moveTaskMutation.mutate({
                  taskId: blockedPrompt.task._id,
                  status: blockedPrompt.status,
                  targetIndex: blockedPrompt.targetIndex,
                  blockedReason: blockedReasonText.trim() || 'Marked blocked on board',
                });
                setBlockedPrompt(null);
              }}
            >
              Mark Blocked
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Attachment Deletion */}
      <Modal
        open={Boolean(deleteFileTarget)}
        onClose={() => setDeleteFileTarget(null)}
        title="Delete project file?"
        description={`Remove "${deleteFileTarget?.originalName || 'file'}" from this project.`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setDeleteFileTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteProjectFileMutation.isPending}
            onClick={() => deleteProjectFileMutation.mutate(deleteFileTarget._id)}
          >
            Delete file
          </Button>
        </div>
      </Modal>
    </div>
  );
}
