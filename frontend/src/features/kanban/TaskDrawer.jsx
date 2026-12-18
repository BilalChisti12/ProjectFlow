import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  GitBranch,
  MessageSquare,
  Paperclip,
  Plus,
  Reply,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../app/authContext.js';
import { runtimeConfig } from '../../config/runtimeConfig.js';
import { Avatar } from '../../components/Avatar.jsx';
import { PriorityBadge, StatusDotBadge } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { Drawer } from '../../components/Drawer.jsx';
import { Input, Select, Textarea } from '../../components/Input.jsx';
import { Modal } from '../../components/Modal.jsx';
import { ErrorRetry, LoadingSkeleton } from '../../components/StateViews.jsx';
import { useToast } from '../../components/ToastContext.js';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
} from '../../constants/enums.js';
import { api, getErrorMessage } from '../../lib/apiClient.js';
import {
  formatBytes,
  formatDate,
  formatDateInputValue,
  formatRelativeTime,
} from '../../lib/formatters.js';
import { invalidateTasksAndBoard } from '../../lib/queryInvalidation.js';
import {
  canAssignTasks,
  canCreateSubtasks,
  canDeleteComment,
  canDeleteTask,
  canReviewTasks,
  isMember,
} from '../../lib/permissions.js';
import { commentSchema, taskSchema, zodErrorsToFieldMap } from '../../validators/schemas.js';

const MAX_FILE_BYTES = runtimeConfig.maxAttachmentBytes;

export function TaskDrawer({
  taskId,
  onClose,
  onSelectTask,
  workspaceId,
  projectId,
  members = [],
  currentUserRole,
  isArchived = false,
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('comments');
  const [form, setForm] = useState({
    title: '',
    description: '',
    status: 'TODO',
    priority: 'MEDIUM',
    progress: 0,
    assigneeId: '',
    dueDate: '',
    blockedReason: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [commentBody, setCommentBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');
  const [editCommentError, setEditCommentError] = useState('');
  const [commentError, setCommentError] = useState('');
  const [deleteTaskOpen, setDeleteTaskOpen] = useState(false);
  const [deleteCommentTarget, setDeleteCommentTarget] = useState(null);
  const [deleteAttachmentTarget, setDeleteAttachmentTarget] = useState(null);
  const [pendingLeaveAction, setPendingLeaveAction] = useState(null);

  const [showReviewReject, setShowReviewReject] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewNotesError, setReviewNotesError] = useState('');
  const [showExtDecline, setShowExtDecline] = useState(false);
  const [extDeclineNotes, setExtDeclineNotes] = useState('');
  const [showEscalate, setShowEscalate] = useState(false);
  const [escalateReason, setEscalateReason] = useState('');
  const [escalateError, setEscalateError] = useState('');
  const [showExtensionForm, setShowExtensionForm] = useState(false);
  const [extDate, setExtDate] = useState('');
  const [extReason, setExtReason] = useState('');
  const [extError, setExtError] = useState('');
  const [showSubtaskForm, setShowSubtaskForm] = useState(false);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskAssignee, setSubtaskAssignee] = useState('');
  const [subtaskPriority, setSubtaskPriority] = useState('MEDIUM');
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [subtaskError, setSubtaskError] = useState('');

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members]
  );

  const taskQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'task', taskId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/tasks/${taskId}`),
    enabled: Boolean(taskId && workspaceId),
  });

  const task = taskQuery.data?.task;
  const comments = taskQuery.data?.comments ?? [];
  const activities = taskQuery.data?.activities ?? [];
  const subtasks = taskQuery.data?.subtasks ?? [];
  const attachments = taskQuery.data?.attachments ?? [];

  // Reset transient drafts whenever navigating to a different task or closing
  useEffect(() => {
    setActiveTab('comments');
    setCommentBody('');
    setReplyTo(null);
    setEditingCommentId(null);
    setEditingCommentBody('');
    setEditCommentError('');
    setCommentError('');
    setDeleteTaskOpen(false);
    setDeleteCommentTarget(null);
    setDeleteAttachmentTarget(null);
    setPendingLeaveAction(null);
    setShowReviewReject(false);
    setReviewNotes('');
    setReviewNotesError('');
    setShowExtDecline(false);
    setExtDeclineNotes('');
    setShowEscalate(false);
    setEscalateReason('');
    setEscalateError('');
    setShowExtensionForm(false);
    setExtDate('');
    setExtReason('');
    setExtError('');
    setShowSubtaskForm(false);
    setSubtaskTitle('');
    setSubtaskAssignee('');
    setSubtaskPriority('MEDIUM');
    setSubtaskDueDate('');
    setSubtaskError('');
  }, [taskId]);

  useEffect(() => {
    if (!task) return;
    setForm({
      title: task.title || '',
      description: task.description || '',
      status: task.status || 'TODO',
      priority: task.priority || 'MEDIUM',
      progress: task.progress ?? 0,
      assigneeId: task.assigneeId?._id || '',
      dueDate: formatDateInputValue(task.dueDate),
      blockedReason: task.blockedReason || '',
    });
    setFieldErrors({});
  }, [task]);

  const invalidateAll = () => {
    invalidateTasksAndBoard(queryClient, workspaceId, projectId);
  };

  const handleDownloadAttachment = async (att) => {
    try {
      await api.downloadBlob(`/workspaces/${workspaceId}/attachments/${att._id}/download`, {
        filename: att.originalName,
      });
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to download attachment'), 'error');
    }
  };

  const updateMutation = useMutation({
    mutationFn: (payload) => api.patch(`/workspaces/${workspaceId}/tasks/${taskId}`, payload),
    onSuccess: () => {
      invalidateAll();
      showToast('Task updated');
    },
    onError: (err) => showToast(getErrorMessage(err, 'Failed to update task'), 'error'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ decision, notes }) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/review`, { decision, notes }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      setShowReviewReject(false);
      setReviewNotes('');
      setReviewNotesError('');
      showToast(
        vars.decision === 'APPROVE' ? 'Task approved and completed' : 'Changes requested'
      );
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const escalateMutation = useMutation({
    mutationFn: (reason) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/escalate`, { reason }),
    onSuccess: () => {
      invalidateAll();
      setShowEscalate(false);
      setEscalateReason('');
      setEscalateError('');
      showToast('Blocker escalated to leadership');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const requestExtMutation = useMutation({
    mutationFn: (payload) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/deadline-extension`, payload),
    onSuccess: () => {
      invalidateAll();
      setShowExtensionForm(false);
      setExtDate('');
      setExtReason('');
      setExtError('');
      showToast('Deadline extension requested');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const decideExtMutation = useMutation({
    mutationFn: ({ decision, notes = '' }) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/deadline-extension/decision`, {
        decision,
        notes,
      }),
    onSuccess: (_r, vars) => {
      invalidateAll();
      setShowExtDecline(false);
      setExtDeclineNotes('');
      showToast(vars.decision === 'APPROVE' ? 'Extension approved' : 'Extension declined');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const createSubtaskMutation = useMutation({
    mutationFn: (payload) =>
      api.post(
        `/workspaces/${workspaceId}/projects/${task?.projectId?._id || projectId}/tasks`,
        payload
      ),
    onSuccess: () => {
      invalidateAll();
      setShowSubtaskForm(false);
      setSubtaskTitle('');
      setSubtaskAssignee('');
      setSubtaskPriority('MEDIUM');
      setSubtaskDueDate('');
      setSubtaskError('');
      showToast('Subtask created');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const uploadAttachmentMutation = useMutation({
    mutationFn: (file) => {
      const fd = new FormData();
      fd.append('taskId', taskId);
      fd.append('file', file);
      return api.upload(`/workspaces/${workspaceId}/attachments`, fd);
    },
    onSuccess: () => {
      invalidateAll();
      showToast('File attached');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId) =>
      api.delete(`/workspaces/${workspaceId}/attachments/${attachmentId}`),
    onSuccess: () => {
      setDeleteAttachmentTarget(null);
      invalidateAll();
      showToast('Attachment deleted');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteTaskMutation = useMutation({
    mutationFn: () => api.delete(`/workspaces/${workspaceId}/tasks/${taskId}`),
    onSuccess: () => {
      setDeleteTaskOpen(false);
      invalidateAll();
      showToast('Task deleted');
      onClose();
    },
    onError: (err) => showToast(getErrorMessage(err, 'Failed to delete task'), 'error'),
  });

  const addCommentMutation = useMutation({
    mutationFn: ({ body, parentCommentId }) =>
      api.post(`/workspaces/${workspaceId}/tasks/${taskId}/comments`, {
        body,
        parentCommentId,
      }),
    onSuccess: () => {
      setCommentBody('');
      setReplyTo(null);
      setCommentError('');
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'task', taskId] });
    },
    onError: (err) => setCommentError(getErrorMessage(err, 'Unable to post comment')),
  });

  const editCommentMutation = useMutation({
    mutationFn: ({ commentId, body }) =>
      api.patch(`/workspaces/${workspaceId}/comments/${commentId}`, { body }),
    onSuccess: () => {
      setEditingCommentId(null);
      setEditingCommentBody('');
      setEditCommentError('');
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'task', taskId] });
    },
    onError: (err) => setEditCommentError(getErrorMessage(err, 'Unable to save comment')),
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId) =>
      api.delete(`/workspaces/${workspaceId}/comments/${commentId}`),
    onSuccess: () => {
      setDeleteCommentTarget(null);
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'task', taskId] });
      showToast('Comment removed');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const memberUser = isMember(currentUserRole);
  const canEditFields = !isArchived && !memberUser;
  const allowDeleteTask =
    task && canDeleteTask(currentUserRole, task.reporterId?._id, user?._id);
  const isInReviewGate =
    !isArchived && task?.status === 'IN_REVIEW' && canReviewTasks(currentUserRole);

  const isFormDirty = Boolean(
    task &&
      (form.title !== (task.title || '') ||
        form.description !== (task.description || '') ||
        form.status !== (task.status || 'TODO') ||
        form.priority !== (task.priority || 'MEDIUM') ||
        Number(form.progress) !== Number(task.progress ?? 0) ||
        String(form.assigneeId || '') !== String(task.assigneeId?._id || '') ||
        form.dueDate !== formatDateInputValue(task.dueDate) ||
        form.blockedReason !== (task.blockedReason || ''))
  );

  const requestClose = () => {
    if (isFormDirty) {
      setPendingLeaveAction({ type: 'close' });
      return;
    }
    onClose();
  };

  const requestSelectTask = (nextTaskId) => {
    if (!onSelectTask || !nextTaskId || nextTaskId === taskId) return;
    if (isFormDirty) {
      setPendingLeaveAction({ type: 'select', taskId: nextTaskId });
      return;
    }
    onSelectTask(nextTaskId);
  };

  const handleSaveTask = (e) => {
    e.preventDefault();
    setFieldErrors({});

    if (memberUser) {
      updateMutation.mutate({
        status: form.status,
        progress: Number(form.progress),
        ...(form.blockedReason !== undefined ? { blockedReason: form.blockedReason } : {}),
      });
      return;
    }

    const parsed = taskSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    updateMutation.mutate({
      title: parsed.data.title,
      description: parsed.data.description || '',
      status: parsed.data.status,
      priority: parsed.data.priority,
      progress: Number(form.progress),
      assigneeId: form.assigneeId || null,
      dueDate: form.dueDate || null,
      blockedReason: form.blockedReason || '',
    });
  };

  const handleAddComment = (e) => {
    e.preventDefault();
    setCommentError('');
    const parsed = commentSchema.safeParse({ body: commentBody });
    if (!parsed.success) {
      setCommentError(parsed.error.issues[0]?.message || 'Invalid comment');
      return;
    }
    addCommentMutation.mutate({
      body: parsed.data.body,
      parentCommentId: replyTo?._id || null,
    });
  };

  const handleEscalateSubmit = () => {
    if (escalateReason.trim().length < 3) {
      setEscalateError('Please enter at least 3 characters describing the blocker.');
      return;
    }
    setEscalateError('');
    escalateMutation.mutate(escalateReason.trim());
  };

  const handleExtensionSubmit = () => {
    if (!extDate) {
      setExtError('Select a requested due date.');
      return;
    }
    if (extReason.trim().length < 3) {
      setExtError('Please explain why an extension is needed (3+ characters).');
      return;
    }
    setExtError('');
    requestExtMutation.mutate({
      requestedDueDate: extDate,
      reason: extReason.trim(),
    });
  };

  const handleCreateSubtask = () => {
    if (subtaskTitle.trim().length < 2) {
      setSubtaskError('Subtask title must be at least 2 characters.');
      return;
    }
    setSubtaskError('');
    createSubtaskMutation.mutate({
      title: subtaskTitle.trim(),
      parentTaskId: task._id,
      assigneeId: subtaskAssignee || null,
      priority: subtaskPriority,
      ...(subtaskDueDate ? { dueDate: subtaskDueDate } : {}),
    });
  };

  const handleReviewRejectSubmit = () => {
    if (reviewNotes.trim().length < 3) {
      setReviewNotesError('Please enter at least 3 characters explaining required changes.');
      return;
    }
    setReviewNotesError('');
    reviewMutation.mutate({ decision: 'REQUEST_CHANGES', notes: reviewNotes.trim() });
  };

  const handleEditCommentSave = (commentId) => {
    setEditCommentError('');
    const parsed = commentSchema.safeParse({ body: editingCommentBody });
    if (!parsed.success) {
      setEditCommentError(parsed.error.issues[0]?.message || 'Comment cannot be empty');
      return;
    }
    editCommentMutation.mutate({ commentId, body: parsed.data.body });
  };

  const topLevelComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map();
  for (const c of comments) {
    if (!c.parentCommentId) continue;
    const pid = String(c.parentCommentId);
    const list = repliesByParent.get(pid) || [];
    list.push(c);
    repliesByParent.set(pid, list);
  }

  return (
    <>
      <Drawer
        open={Boolean(taskId)}
        onClose={requestClose}
        subtitle={
          task
            ? `${task.taskKey}${task.parentTaskId ? ` · Subtask of ${task.parentTaskId.taskKey}` : ''}`
            : 'Task details'
        }
        headerBadge={
          task ? (
            <div className="flex items-center gap-1.5">
              <StatusDotBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
            </div>
          ) : null
        }
        title={task?.title || 'Loading task...'}
        headerActions={
          allowDeleteTask && !isArchived ? (
            <button
              type="button"
              onClick={() => setDeleteTaskOpen(true)}
              title="Delete task"
              aria-label="Delete task"
              className="rounded-md p-2 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null
        }
      >
      {taskQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : taskQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(taskQuery.error, 'Could not load task details')}
          onRetry={() => taskQuery.refetch()}
        />
      ) : task ? (
        <div className="space-y-6">
          {/* Review Feedback Banner */}
          {task.reviewNotes && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200">
              <strong>Review Feedback ({task.reviewedBy?.name || 'Reviewer'}):</strong>{' '}
              {task.reviewNotes}
            </div>
          )}

          {/* Review Controls for Team Lead / PM / Admin */}
          {!isArchived && task.status === 'IN_REVIEW' && canReviewTasks(currentUserRole) && (
            <div className="rounded-lg border border-violet-200 bg-violet-50/70 dark:border-violet-800/70 dark:bg-violet-950/45 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-violet-950 dark:text-violet-200">
                  Submitted for Review
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={reviewMutation.isPending}
                    onClick={() => setShowReviewReject((v) => !v)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Request Changes
                  </Button>
                  <Button
                    size="sm"
                    loading={reviewMutation.isPending}
                    onClick={() =>
                      reviewMutation.mutate({ decision: 'APPROVE', notes: '' })
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve & Complete
                  </Button>
                </div>
              </div>
              {showReviewReject && (
                <div className="mt-3 space-y-2">
                  <Textarea
                    id="drawer-review-notes"
                    aria-label="Review feedback notes"
                    rows={2}
                    placeholder="Explain what needs correction (3+ chars)..."
                    value={reviewNotes}
                    onChange={(e) => {
                      setReviewNotes(e.target.value);
                      if (reviewNotesError) setReviewNotesError('');
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleReviewRejectSubmit();
                      }
                    }}
                    error={reviewNotesError}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowReviewReject(false);
                        setReviewNotesError('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      loading={reviewMutation.isPending}
                      onClick={handleReviewRejectSubmit}
                    >
                      Send Back
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pending Deadline Extension Request */}
          {task.deadlineExtensionRequest?.status === 'PENDING' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/45 p-3.5 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-amber-950 dark:text-amber-200">
                    Deadline Extension Requested →{' '}
                    {formatDate(task.deadlineExtensionRequest.requestedDueDate)}
                  </div>
                  <div className="mt-0.5 text-amber-900 dark:text-amber-300">
                    {task.deadlineExtensionRequest.reason}
                  </div>
                </div>
                {canReviewTasks(currentUserRole) && !showExtDecline && (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={decideExtMutation.isPending}
                      onClick={() => {
                        setShowExtDecline(true);
                        setExtDeclineNotes('');
                      }}
                    >
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      loading={decideExtMutation.isPending}
                      onClick={() => decideExtMutation.mutate({ decision: 'APPROVE' })}
                    >
                      Approve
                    </Button>
                  </div>
                )}
              </div>
              {showExtDecline && (
                <div className="mt-3 space-y-2 border-t border-amber-200 pt-2.5 dark:border-amber-900/60">
                  <Input
                    id="drawer-ext-decline-notes"
                    label="Decline note (optional)"
                    placeholder="Reason for keeping current deadline..."
                    value={extDeclineNotes}
                    onChange={(e) => setExtDeclineNotes(e.target.value)}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setShowExtDecline(false)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={decideExtMutation.isPending}
                      onClick={() =>
                        decideExtMutation.mutate({
                          decision: 'REJECT',
                          notes: extDeclineNotes.trim(),
                        })
                      }
                    >
                      Confirm Decline
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Core Form — open flat grid without nested grey card */}
          <form onSubmit={handleSaveTask} className="space-y-4">
            <Input
              id="drawer-title"
              label="Title"
              disabled={!canEditFields}
              value={form.title}
              onChange={(e) => {
                setForm((p) => ({ ...p, title: e.target.value }));
                if (fieldErrors.title) setFieldErrors((p) => ({ ...p, title: undefined }));
              }}
              error={fieldErrors.title}
            />

            <Textarea
              id="drawer-desc"
              label="Description"
              rows={3}
              disabled={!canEditFields}
              placeholder="Acceptance criteria or technical notes..."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              error={fieldErrors.description}
            />

            <div className="grid grid-cols-1 gap-3.5 border-t border-line pt-4 sm:grid-cols-2">
              <Select
                id="drawer-status"
                label="Status"
                disabled={isArchived || isInReviewGate}
                hint={
                  isInReviewGate
                    ? 'Use Submitted for Review controls above to approve or request changes.'
                    : undefined
                }
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              >
                {(memberUser
                  ? TASK_STATUSES.filter((s) => s !== 'COMPLETED' || task.status === 'COMPLETED')
                  : TASK_STATUSES
                ).map((st) => (
                  <option key={st} value={st}>
                    {TASK_STATUS_META[st].label}
                  </option>
                ))}
              </Select>

              <Select
                id="drawer-priority"
                label="Priority"
                disabled={!canEditFields}
                value={form.priority}
                onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
              >
                {TASK_PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>
                    {TASK_PRIORITY_META[pr].label}
                  </option>
                ))}
              </Select>

              <Select
                id="drawer-assignee"
                label="Assignee"
                disabled={isArchived || !canAssignTasks(currentUserRole)}
                value={form.assigneeId}
                onChange={(e) => setForm((p) => ({ ...p, assigneeId: e.target.value }))}
              >
                <option value="">Unassigned</option>
                {activeMembers.map((m) => {
                  const hint = [m.department || m.user?.department, m.user?.jobTitle]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <option key={m.userId} value={m.userId}>
                      {m.user?.name}
                      {hint ? ` (${hint})` : ''}
                    </option>
                  );
                })}
              </Select>

              <Input
                id="drawer-due"
                type="date"
                label="Due date"
                disabled={!canEditFields}
                value={form.dueDate}
                onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
              />

              {form.status === 'BLOCKED' && (
                <div className="sm:col-span-2">
                  <Input
                    id="drawer-blocked-reason"
                    label="Blocked reason"
                    disabled={isArchived}
                    placeholder="What dependency or issue is blocking this task?"
                    value={form.blockedReason}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, blockedReason: e.target.value }))
                    }
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <div className="flex justify-between text-[12.5px] font-medium text-ink">
                  <label htmlFor="drawer-progress">Progress</label>
                  <span className="tabular-nums text-ink-2">{form.progress}%</span>
                </div>
                <input
                  id="drawer-progress"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={isArchived}
                  value={form.progress}
                  onChange={(e) => setForm((p) => ({ ...p, progress: Number(e.target.value) }))}
                  className="mt-1.5 w-full accent-accent-btn"
                />
              </div>
            </div>

            {!isArchived && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowEscalate((v) => !v);
                      setShowExtensionForm(false);
                    }}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-danger-ink" />
                    Report Blocker
                  </Button>
                  {task.deadlineExtensionRequest?.status !== 'PENDING' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowExtensionForm((v) => !v);
                        setShowEscalate(false);
                      }}
                    >
                      <Clock className="h-3.5 w-3.5 text-warning-ink" />
                      Request Extension
                    </Button>
                  )}
                </div>
                <Button type="submit" size="sm" loading={updateMutation.isPending}>
                  Save changes
                </Button>
              </div>
            )}
          </form>

          {/* Escalate Blocker Form */}
          {showEscalate && (
            <div className="space-y-2.5 rounded-lg border border-red-200 bg-red-50/50 dark:border-red-900/60 dark:bg-red-950/40 p-3.5">
              <div className="text-[12.5px] font-semibold text-red-800 dark:text-red-300">
                Escalate Blocked Task to Leadership
              </div>
              <Textarea
                id="escalate-reason"
                aria-label="Blocker escalation reason"
                rows={2}
                placeholder="Describe what is blocking progress..."
                value={escalateReason}
                onChange={(e) => {
                  setEscalateReason(e.target.value);
                  if (escalateError) setEscalateError('');
                }}
                error={escalateError}
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setShowEscalate(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={escalateMutation.isPending}
                  onClick={handleEscalateSubmit}
                >
                  Escalate Blocker
                </Button>
              </div>
            </div>
          )}

          {/* Extension Request Form */}
          {showExtensionForm && (
            <div className="space-y-2.5 rounded-lg border border-line bg-subtle p-3.5">
              <div className="text-[12.5px] font-semibold text-ink">
                Request Deadline Extension
              </div>
              <Input
                id="ext-date"
                type="date"
                label="Requested due date"
                value={extDate}
                onChange={(e) => {
                  setExtDate(e.target.value);
                  if (extError) setExtError('');
                }}
              />
              <Textarea
                id="ext-reason"
                label="Reason for extension"
                rows={2}
                placeholder="Explain why extra time is needed..."
                value={extReason}
                onChange={(e) => {
                  setExtReason(e.target.value);
                  if (extError) setExtError('');
                }}
                error={extError}
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowExtensionForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  loading={requestExtMutation.isPending}
                  onClick={handleExtensionSubmit}
                >
                  Submit Request
                </Button>
              </div>
            </div>
          )}

          {/* Dependencies */}
          {task.dependencies?.length > 0 && (
            <div className="border-t border-line pt-4">
              <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <GitBranch className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                Dependencies ({task.dependencies.length})
              </div>
              <div className="divide-y divide-line">
                {task.dependencies.map((dep) => (
                  <div
                    key={dep._id}
                    className="flex items-center justify-between gap-2 py-2 text-[12.5px]"
                  >
                    <button
                      type="button"
                      title={`${dep.taskKey} · ${dep.title}`}
                      onClick={() => requestSelectTask(dep._id)}
                      className="min-w-0 truncate text-left font-medium text-ink hover:text-accent"
                    >
                      <span className="font-mono-tabular mr-1.5 text-ink-muted">
                        {dep.taskKey}
                      </span>
                      {dep.title}
                    </button>
                    <StatusDotBadge status={dep.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Subtasks */}
          <div className="border-t border-line pt-4">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink">
                Subtasks ({subtasks.length})
              </span>
              {!isArchived && canCreateSubtasks(currentUserRole) && (
                <button
                  type="button"
                  onClick={() => setShowSubtaskForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Subtask
                </button>
              )}
            </div>

            {showSubtaskForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCreateSubtask();
                }}
                className="mt-3 space-y-2 rounded-lg border border-line bg-subtle p-2.5"
              >
                <Input
                  id="subtask-title"
                  aria-label="Subtask title"
                  placeholder="Subtask title..."
                  value={subtaskTitle}
                  onChange={(e) => {
                    setSubtaskTitle(e.target.value);
                    if (subtaskError) setSubtaskError('');
                  }}
                  error={subtaskError}
                />
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    aria-label="Subtask assignee"
                    value={subtaskAssignee}
                    onChange={(e) => setSubtaskAssignee(e.target.value)}
                    className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-ink focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
                  >
                    <option value="">Unassigned</option>
                    {activeMembers.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.user?.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Subtask priority"
                    value={subtaskPriority}
                    onChange={(e) => setSubtaskPriority(e.target.value)}
                    className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-ink focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
                  >
                    {TASK_PRIORITIES.map((pr) => (
                      <option key={pr} value={pr}>
                        {TASK_PRIORITY_META[pr].label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      aria-label="Subtask due date"
                      value={subtaskDueDate}
                      onChange={(e) => setSubtaskDueDate(e.target.value)}
                      className="h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-ink focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      loading={createSubtaskMutation.isPending}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              </form>
            )}

            {subtasks.length > 0 && (
              <div className="mt-2 divide-y divide-line">
                {subtasks.map((sub) => (
                  <div
                    key={sub._id}
                    className="flex items-center justify-between gap-2 py-2 text-[12.5px]"
                  >
                    <button
                      type="button"
                      title={`${sub.taskKey} · ${sub.title}`}
                      onClick={() => requestSelectTask(sub._id)}
                      className="min-w-0 truncate text-left font-medium text-ink hover:text-accent"
                    >
                      <span className="font-mono-tabular mr-1.5 text-ink-muted">
                        {sub.taskKey}
                      </span>
                      {sub.title}
                    </button>
                    <StatusDotBadge status={sub.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabs: Comments | Attachments | Activity */}
          <div className="border-t border-line pt-4">
            <div
              role="tablist"
              aria-label="Task collaboration tabs"
              onKeyDown={(e) => {
                const order = ['comments', 'attachments', 'activity'];
                const idx = order.indexOf(activeTab);
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  setActiveTab(order[(idx + 1) % order.length]);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  setActiveTab(order[(idx - 1 + order.length) % order.length]);
                }
              }}
              className="flex gap-5 border-b border-line"
            >
              <button
                id="drawer-tab-comments"
                type="button"
                role="tab"
                aria-selected={activeTab === 'comments'}
                aria-controls="drawer-panel-comments"
                onClick={() => setActiveTab('comments')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-medium transition-colors ${
                  activeTab === 'comments'
                    ? 'border-accent text-accent'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Comments ({comments.length})
              </button>
              <button
                id="drawer-tab-attachments"
                type="button"
                role="tab"
                aria-selected={activeTab === 'attachments'}
                aria-controls="drawer-panel-attachments"
                onClick={() => setActiveTab('attachments')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-medium transition-colors ${
                  activeTab === 'attachments'
                    ? 'border-accent text-accent'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                Files ({attachments.length})
              </button>
              <button
                id="drawer-tab-activity"
                type="button"
                role="tab"
                aria-selected={activeTab === 'activity'}
                aria-controls="drawer-panel-activity"
                onClick={() => setActiveTab('activity')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-medium transition-colors ${
                  activeTab === 'activity'
                    ? 'border-accent text-accent'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Activity ({activities.length})
              </button>
            </div>

            {activeTab === 'comments' && (
              <div
                id="drawer-panel-comments"
                role="tabpanel"
                aria-labelledby="drawer-tab-comments"
                className="mt-4 space-y-4"
              >
                <form onSubmit={handleAddComment} className="space-y-2">
                  {replyTo && (
                    <div className="flex items-center justify-between rounded-md bg-accent-soft px-2.5 py-1.5 text-[12px] text-accent">
                      <span>Replying to {replyTo.authorId?.name}</span>
                      <button
                        type="button"
                        onClick={() => setReplyTo(null)}
                        className="font-medium hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <Textarea
                    id="new-comment"
                    aria-label="Write a comment"
                    rows={2}
                    placeholder="Write a comment or update... (Ctrl+Enter to post)"
                    value={commentBody}
                    onChange={(e) => {
                      setCommentBody(e.target.value);
                      if (commentError) setCommentError('');
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleAddComment(e);
                      }
                    }}
                    error={commentError}
                  />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" loading={addCommentMutation.isPending}>
                      <Send className="h-3.5 w-3.5" />
                      Post
                    </Button>
                  </div>
                </form>

                {topLevelComments.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-ink-muted">
                    No comments yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {topLevelComments.map((comment) => {
                      const replies = repliesByParent.get(String(comment._id)) || [];
                      const allowDelete = canDeleteComment(
                        currentUserRole,
                        comment.authorId?._id,
                        user?._id
                      );
                      const isOwn = String(comment.authorId?._id) === String(user?._id);

                      return (
                        <div key={comment._id} className="space-y-2">
                          <div className="rounded-lg border border-line bg-subtle p-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <Avatar
                                  name={comment.authorId?.name || 'User'}
                                  color={comment.authorId?.avatarColor}
                                  size="xs"
                                />
                                <span className="truncate text-[12.5px] font-medium text-ink">
                                  {comment.authorId?.name || 'Former member'}
                                </span>
                                <span className="shrink-0 text-[11.5px] text-ink-muted">
                                  {formatRelativeTime(comment.createdAt)}
                                  {comment.editedAt ? ' (edited)' : ''}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setReplyTo(comment)}
                                  title="Reply"
                                  aria-label={`Reply to ${comment.authorId?.name || 'comment'}`}
                                  className="rounded p-1.5 text-ink-muted hover:bg-hover"
                                >
                                  <Reply className="h-3.5 w-3.5" />
                                </button>
                                {isOwn && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(comment._id);
                                      setEditingCommentBody(comment.body);
                                      setEditCommentError('');
                                    }}
                                    className="rounded px-2 py-1 text-[11.5px] font-medium text-ink-muted hover:bg-hover hover:text-ink"
                                  >
                                    Edit
                                  </button>
                                )}
                                {allowDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteCommentTarget(comment)}
                                    aria-label="Delete comment"
                                    className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {editingCommentId === comment._id ? (
                              <div className="mt-2 space-y-2">
                                <Textarea
                                  id={`edit-comment-${comment._id}`}
                                  aria-label="Edit comment"
                                  rows={2}
                                  value={editingCommentBody}
                                  onChange={(e) => {
                                    setEditingCommentBody(e.target.value);
                                    if (editCommentError) setEditCommentError('');
                                  }}
                                  onKeyDown={(e) => {
                                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                      e.preventDefault();
                                      handleEditCommentSave(comment._id);
                                    }
                                  }}
                                  error={editCommentError}
                                />
                                <div className="flex justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      setEditingCommentId(null);
                                      setEditCommentError('');
                                    }}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    size="sm"
                                    loading={editCommentMutation.isPending}
                                    onClick={() => handleEditCommentSave(comment._id)}
                                  >
                                    Save
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <p className="mt-2 whitespace-pre-wrap text-[13px] text-ink">
                                {comment.body}
                              </p>
                            )}
                          </div>

                          {replies.map((reply) => {
                            const isOwnReply = String(reply.authorId?._id) === String(user?._id);
                            return (
                              <div
                                key={reply._id}
                                className="ml-6 rounded-lg border border-line bg-surface p-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <Avatar
                                      name={reply.authorId?.name || 'User'}
                                      color={reply.authorId?.avatarColor}
                                      size="xs"
                                    />
                                    <span className="text-[12px] font-medium text-ink">
                                      {reply.authorId?.name}
                                    </span>
                                    <span className="text-[11px] text-ink-muted">
                                      {formatRelativeTime(reply.createdAt)}
                                      {reply.editedAt ? ' (edited)' : ''}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {isOwnReply && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCommentId(reply._id);
                                          setEditingCommentBody(reply.body);
                                          setEditCommentError('');
                                        }}
                                        className="rounded px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-hover hover:text-ink"
                                      >
                                        Edit
                                      </button>
                                    )}
                                    {canDeleteComment(
                                      currentUserRole,
                                      reply.authorId?._id,
                                      user?._id
                                    ) && (
                                      <button
                                        type="button"
                                        aria-label="Delete reply"
                                        onClick={() => setDeleteCommentTarget(reply)}
                                        className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {editingCommentId === reply._id ? (
                                  <div className="mt-2 space-y-2">
                                    <Textarea
                                      id={`edit-reply-${reply._id}`}
                                      aria-label="Edit reply"
                                      rows={2}
                                      value={editingCommentBody}
                                      onChange={(e) => {
                                        setEditingCommentBody(e.target.value);
                                        if (editCommentError) setEditCommentError('');
                                      }}
                                      error={editCommentError}
                                    />
                                    <div className="flex justify-end gap-1.5">
                                      <Button
                                        size="xs"
                                        variant="secondary"
                                        onClick={() => {
                                          setEditingCommentId(null);
                                          setEditCommentError('');
                                        }}
                                      >
                                        Cancel
                                      </Button>
                                      <Button
                                        size="xs"
                                        loading={editCommentMutation.isPending}
                                        onClick={() => handleEditCommentSave(reply._id)}
                                      >
                                        Save
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] text-ink">
                                    {reply.body}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'attachments' && (
              <div
                id="drawer-panel-attachments"
                role="tabpanel"
                aria-labelledby="drawer-tab-attachments"
                className="mt-4 space-y-3"
              >
                {!isArchived && (
                  <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-line-strong bg-subtle px-4 py-3 text-[13px] font-medium text-accent transition-colors hover:bg-hover focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
                    <Paperclip className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {uploadAttachmentMutation.isPending
                      ? 'Uploading...'
                      : `Upload File (max ${runtimeConfig.maxAttachmentSizeMb} MB)`}
                    <input
                      type="file"
                      className="sr-only"
                      disabled={uploadAttachmentMutation.isPending}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          if (file.size > MAX_FILE_BYTES) {
                            showToast(
                              `File exceeds the ${runtimeConfig.maxAttachmentSizeMb} MB attachment limit`,
                              'error'
                            );
                          } else {
                            uploadAttachmentMutation.mutate(file);
                          }
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}

                {attachments.length === 0 ? (
                  <p className="py-3 text-center text-[13px] text-ink-muted">
                    No files attached to this task.
                  </p>
                ) : (
                  <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                    {attachments.map((att) => (
                      <div
                        key={att._id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 text-[12.5px]"
                      >
                        <div className="min-w-0">
                          <div title={att.originalName} className="truncate font-medium text-ink">
                            {att.originalName}
                          </div>
                          <div className="tabular-nums text-[11px] text-ink-muted">
                            {formatBytes(att.size)} · {att.uploadedBy?.name}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadAttachment(att)}
                            aria-label={`Download ${att.originalName}`}
                            className="rounded-md p-1.5 text-accent hover:bg-hover"
                            title="Download"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          {(String(att.uploadedBy?._id) === String(user?._id) ||
                            ['ADMIN', 'PROJECT_MANAGER'].includes(currentUserRole)) && (
                            <button
                              type="button"
                              aria-label={`Delete ${att.originalName}`}
                              onClick={() => setDeleteAttachmentTarget(att)}
                              className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'activity' && (
              <div
                id="drawer-panel-activity"
                role="tabpanel"
                aria-labelledby="drawer-tab-activity"
                className="mt-4"
              >
                {activities.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-ink-muted">
                    No activity recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-line border-t border-line">
                    {activities.map((act) => (
                      <div key={act._id} className="py-2.5 text-[12.5px]">
                        <span className="font-medium text-ink">{act.actorName}</span>{' '}
                        <span className="text-ink-2">{act.summary}</span>
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          {formatRelativeTime(act.createdAt)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Drawer>

    <Modal
      open={deleteTaskOpen}
      onClose={() => setDeleteTaskOpen(false)}
      title={`Delete ${task?.taskKey || 'task'}?`}
      description="This permanently removes the task along with its comments and files."
    >
      <p className="text-[13.5px] leading-relaxed text-ink-2">
        {subtasks.length > 0 || attachments.length > 0
          ? `Includes ${subtasks.length} subtask(s) and ${attachments.length} attachment(s). This action cannot be undone.`
          : 'This action cannot be undone.'}
      </p>
      <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={() => setDeleteTaskOpen(false)}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={deleteTaskMutation.isPending}
          onClick={() => deleteTaskMutation.mutate()}
        >
          Delete task
        </Button>
      </div>
    </Modal>

    <Modal
      open={Boolean(deleteCommentTarget)}
      onClose={() => setDeleteCommentTarget(null)}
      title="Delete comment?"
      description="This removes the comment from the task thread."
    >
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={() => setDeleteCommentTarget(null)}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={deleteCommentMutation.isPending}
          onClick={() => deleteCommentMutation.mutate(deleteCommentTarget._id)}
        >
          Delete
        </Button>
      </div>
    </Modal>

    <Modal
      open={Boolean(deleteAttachmentTarget)}
      onClose={() => setDeleteAttachmentTarget(null)}
      title="Delete attachment?"
      description={`Remove "${deleteAttachmentTarget?.originalName || 'file'}" from this task.`}
    >
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={() => setDeleteAttachmentTarget(null)}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={deleteAttachmentMutation.isPending}
          onClick={() => deleteAttachmentMutation.mutate(deleteAttachmentTarget._id)}
        >
          Delete file
        </Button>
      </div>
    </Modal>

    <Modal
      open={Boolean(pendingLeaveAction)}
      onClose={() => setPendingLeaveAction(null)}
      title="Discard unsaved task changes?"
      description="You have edited fields in this task that have not been saved yet."
    >
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={() => setPendingLeaveAction(null)}>
          Keep editing
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            const act = pendingLeaveAction;
            setPendingLeaveAction(null);
            if (act?.type === 'select' && act.taskId) {
              onSelectTask?.(act.taskId);
            } else {
              onClose();
            }
          }}
        >
          Discard changes
        </Button>
      </div>
    </Modal>
  </>
  );
}
