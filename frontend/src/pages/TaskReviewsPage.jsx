import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Clock, Eye, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { PriorityBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Textarea } from '../components/Input.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import { TaskDrawer } from '../features/kanban/TaskDrawer.jsx';
import { useWorkspaceMemberOptions } from '../hooks/useWorkspaceMemberOptions.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate } from '../lib/formatters.js';
import { canReviewTasks, getEffectiveProjectRole } from '../lib/permissions.js';
import { invalidateTasksAndBoard } from '../lib/queryInvalidation.js';
import { ForbiddenPage } from './StatusPages.jsx';

export function TaskReviewsPage() {
  const { workspaceId, workspaceRole, currentUserRole, projects, members: contextMembers } =
    useWorkspace();
  const members = useWorkspaceMemberOptions(workspaceId, contextMembers);
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rejectTarget, setRejectTarget] = useState(null);
  const [notes, setNotes] = useState('');
  const [notesError, setNotesError] = useState('');
  const [extDeclineTarget, setExtDeclineTarget] = useState(null);
  const [extDeclineNotes, setExtDeclineNotes] = useState('');

  const allowed = canReviewTasks(currentUserRole);
  const projectById = useMemo(
    () => new Map(projects.map((p) => [String(p._id), p])),
    [projects]
  );
  const roleForProject = (projId) =>
    getEffectiveProjectRole(projectById.get(String(projId)), currentUserRole, workspaceRole);

  const reviewQueueQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'review-queue', 'in-review'],
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/tasks?status=IN_REVIEW&limit=100`),
    enabled: Boolean(workspaceId && allowed),
  });

  const extensionQueueQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'review-queue', 'extensions'],
    queryFn: () =>
      api.get(
        `/workspaces/${workspaceId}/tasks?pendingExtension=true&excludeStatus=COMPLETED&limit=100`
      ),
    enabled: Boolean(workspaceId && allowed),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ taskId, decision, reviewNotes }) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/review`, {
        decision,
        notes: reviewNotes,
      }),
    onSuccess: (_res, vars) => {
      invalidateTasksAndBoard(queryClient, workspaceId);
      showToast(
        vars.decision === 'APPROVE' ? 'Task approved and completed' : 'Changes requested'
      );
      setRejectTarget(null);
      setNotes('');
      setNotesError('');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const extensionMutation = useMutation({
    mutationFn: ({ taskId, decision, extNotes = '' }) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/deadline-extension/decision`, {
        decision,
        notes: extNotes,
      }),
    onSuccess: (_res, vars) => {
      invalidateTasksAndBoard(queryClient, workspaceId);
      setExtDeclineTarget(null);
      setExtDeclineNotes('');
      showToast(
        vars.decision === 'APPROVE'
          ? 'Deadline extension approved'
          : 'Deadline extension declined'
      );
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  if (!allowed) {
    return (
      <ForbiddenPage message="Only Team Leads, Project Managers, and Admins can review task submissions." />
    );
  }

  if (reviewQueueQuery.isLoading || extensionQueueQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-7 md:px-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (reviewQueueQuery.isError || extensionQueueQuery.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-7 md:px-8">
        <ErrorRetry
          message={getErrorMessage(reviewQueueQuery.error || extensionQueueQuery.error)}
          onRetry={() => {
            reviewQueueQuery.refetch();
            extensionQueueQuery.refetch();
          }}
        />
      </div>
    );
  }

  const rawReviewTasks = reviewQueueQuery.data?.data ?? [];
  const rawExtensionTasks = extensionQueueQuery.data?.data ?? [];
  const taskMap = new Map();
  for (const t of [...rawReviewTasks, ...rawExtensionTasks]) {
    taskMap.set(String(t._id), t);
  }
  const allTasks = [...taskMap.values()];
  const totalAvailable =
    (reviewQueueQuery.data?.meta?.total ?? rawReviewTasks.length) +
    (extensionQueueQuery.data?.meta?.total ?? rawExtensionTasks.length);
  const selectedTaskId = searchParams.get('task');
  const selectedTaskObj = selectedTaskId
    ? allTasks.find((t) => String(t._id) === String(selectedTaskId))
    : null;
  const selectedProjectId = selectedTaskObj?.projectId?._id || selectedTaskObj?.projectId || null;

  const openTask = (taskId) => setSearchParams({ task: taskId });
  const closeTask = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next);
  };

  const reviewTasks = rawReviewTasks.filter(
    (t) =>
      t.status === 'IN_REVIEW' &&
      canReviewTasks(roleForProject(t.projectId?._id || t.projectId))
  );
  const extensionTasks = rawExtensionTasks.filter(
    (t) =>
      t.deadlineExtensionRequest?.status === 'PENDING' &&
      canReviewTasks(roleForProject(t.projectId?._id || t.projectId))
  );
  const urgentReviewCount = reviewTasks.filter((t) =>
    ['HIGH', 'URGENT'].includes(t.priority)
  ).length;
  const hasTruncatedQueue =
    (reviewQueueQuery.data?.meta?.total ?? 0) > rawReviewTasks.length ||
    (extensionQueueQuery.data?.meta?.total ?? 0) > rawExtensionTasks.length;

  const summaryItems = [
    {
      label: 'Awaiting Review',
      value: reviewTasks.length,
      valueClassName: 'text-review-ink',
    },
    {
      label: 'High / Urgent',
      value: urgentReviewCount,
      valueClassName: urgentReviewCount > 0 ? 'text-danger-ink' : 'text-ink',
    },
    {
      label: 'Extension Requests',
      value: extensionTasks.length,
      valueClassName: extensionTasks.length > 0 ? 'text-warning-ink' : 'text-ink',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="Task Reviews & Approvals"
        description="Approve completed submissions or return tasks for corrections, and decide deadline extension requests."
      />

      {hasTruncatedQueue && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-2 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200">
          Review queue loaded the top 100 submissions and extension requests out of {totalAvailable} items. Open project boards directly if newer submissions are truncated.
        </div>
      )}

      <MetricRail items={summaryItems} />

      {/* Review Submissions */}
      <section className="space-y-3">
        <h2 className="text-[15px] font-semibold text-ink">
          Submissions Awaiting Review ({reviewTasks.length})
        </h2>

        {reviewTasks.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="Review queue is clear"
            description="Tasks submitted to In Review by team members will appear here."
          />
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {reviewTasks.map((task) => {
              const isApproving =
                reviewMutation.isPending &&
                reviewMutation.variables?.taskId === task._id &&
                reviewMutation.variables?.decision === 'APPROVE';

              return (
                <div
                  key={task._id}
                  className="flex flex-col gap-4 px-4 py-4 transition-colors hover:bg-subtle md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-[12px] font-medium text-ink-muted">
                        {task.taskKey}
                      </span>
                      <button
                        type="button"
                        title={task.title}
                        onClick={() => openTask(task._id)}
                        className="truncate text-left text-[14.5px] font-semibold text-ink hover:text-accent"
                      >
                        {task.title}
                      </button>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    {task.description && (
                      <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                      {task.assigneeId && (
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar
                            name={task.assigneeId.name}
                            color={task.assigneeId.avatarColor}
                            size="xs"
                          />
                          {task.assigneeId.name}
                        </span>
                      )}
                      {task.projectId?.name && <span>· {task.projectId.name}</span>}
                      {task.dueDate && (
                        <span className="tabular-nums">· Due {formatDate(task.dueDate)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openTask(task._id)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRejectTarget(task);
                        setNotes('');
                        setNotesError('');
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Request Changes
                    </Button>
                    <Button
                      size="sm"
                      loading={isApproving}
                      onClick={() =>
                        reviewMutation.mutate({
                          taskId: task._id,
                          decision: 'APPROVE',
                          reviewNotes: '',
                        })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Deadline Extension Requests */}
      <section className="space-y-3">
        <h2 className="text-[15px] font-semibold text-ink">
          Pending Deadline Extension Requests ({extensionTasks.length})
        </h2>

        {extensionTasks.length === 0 ? (
          <div className="border-t border-line py-4 text-[13px] text-ink-muted">
            No pending deadline extension requests.
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {extensionTasks.map((task) => {
              const isExtPending =
                extensionMutation.isPending && extensionMutation.variables?.taskId === task._id;

              return (
                <div
                  key={task._id}
                  className="flex flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock className="h-4 w-4 text-warning-ink" aria-hidden="true" />
                      <span className="font-mono-tabular text-[12px] text-ink-muted">
                        {task.taskKey}
                      </span>
                      <button
                        type="button"
                        title={task.title}
                        onClick={() => openTask(task._id)}
                        className="truncate text-left text-[14px] font-semibold text-ink hover:text-accent"
                      >
                        {task.title}
                      </button>
                    </div>
                    <p className="mt-1 text-[13px] text-ink-2">
                      Reason: {task.deadlineExtensionRequest?.reason || '—'}
                    </p>
                    <div className="tabular-nums mt-1 text-[12px] text-ink-muted">
                      Current due: {formatDate(task.dueDate)} → Requested:{' '}
                      <strong className="font-semibold text-ink">
                        {formatDate(task.deadlineExtensionRequest?.requestedDueDate)}
                      </strong>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isExtPending}
                      onClick={() => {
                        setExtDeclineTarget(task);
                        setExtDeclineNotes('');
                      }}
                    >
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      loading={isExtPending}
                      onClick={() =>
                        extensionMutation.mutate({ taskId: task._id, decision: 'APPROVE' })
                      }
                    >
                      Approve Extension
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Request Changes on ${rejectTarget?.taskKey}`}
        description={rejectTarget?.title}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (notes.trim().length < 3) {
              setNotesError('Please explain what needs to be adjusted before re-submission.');
              return;
            }
            reviewMutation.mutate({
              taskId: rejectTarget._id,
              decision: 'REQUEST_CHANGES',
              reviewNotes: notes.trim(),
            });
          }}
          className="space-y-4"
        >
          <Textarea
            id="review-notes"
            label="Correction feedback"
            placeholder="Describe what needs to be adjusted before re-submission..."
            rows={4}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              if (notesError) setNotesError('');
            }}
            error={notesError}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={reviewMutation.isPending}>
              Send Back for Changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(extDeclineTarget)}
        onClose={() => setExtDeclineTarget(null)}
        title={`Decline Extension for ${extDeclineTarget?.taskKey || 'Task'}`}
        description={extDeclineTarget?.title}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!extDeclineTarget) return;
            extensionMutation.mutate({
              taskId: extDeclineTarget._id,
              decision: 'REJECT',
              extNotes: extDeclineNotes.trim(),
            });
          }}
          className="space-y-4"
        >
          <Textarea
            id="ext-decline-notes"
            label="Reason for declining (optional)"
            rows={3}
            placeholder="Share why the current deadline needs to hold..."
            value={extDeclineNotes}
            onChange={(e) => setExtDeclineNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setExtDeclineTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={extensionMutation.isPending}
            >
              Confirm Decline
            </Button>
          </div>
        </form>
      </Modal>

      <TaskDrawer
        taskId={selectedTaskId}
        onClose={closeTask}
        onSelectTask={openTask}
        workspaceId={workspaceId}
        projectId={selectedProjectId}
        members={members}
        currentUserRole={
          selectedTaskObj ? roleForProject(selectedProjectId) : currentUserRole
        }
      />
    </div>
  );
}
