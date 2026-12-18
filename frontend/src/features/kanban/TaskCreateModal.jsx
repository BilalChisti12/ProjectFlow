import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/Button.jsx';
import { Input, SearchInput, Select, Textarea } from '../../components/Input.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useToast } from '../../components/ToastContext.js';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
} from '../../constants/enums.js';
import { api, getErrorMessage } from '../../lib/apiClient.js';
import { invalidateTasksAndBoard } from '../../lib/queryInvalidation.js';
import { taskSchema, zodErrorsToFieldMap } from '../../validators/schemas.js';

export function TaskCreateModal({
  open,
  onClose,
  workspaceId,
  projectId,
  projects = null,
  onProjectChange = null,
  members = [],
  teams = [],
  existingTasks = [],
  defaultStatus = 'TODO',
  parentTask = null,
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    title: '',
    description: '',
    status: defaultStatus,
    priority: 'MEDIUM',
    assigneeId: '',
    teamId: '',
    startDate: '',
    dueDate: '',
    dependencies: [],
  });
  const [depSearch, setDepSearch] = useState('');
  const [depsOpen, setDepsOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setServerError('');
    setDepSearch('');
    setDepsOpen(false);
    setForm({
      title: '',
      description: '',
      status: defaultStatus || 'TODO',
      priority: 'MEDIUM',
      assigneeId: '',
      teamId: parentTask?.teamId?._id || parentTask?.teamId || '',
      startDate: '',
      dueDate: '',
      dependencies: [],
    });
  }, [open, defaultStatus, parentTask]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members]
  );

  const filteredDependencies = useMemo(() => {
    const q = depSearch.trim().toLowerCase();
    if (!q) return existingTasks;
    return existingTasks.filter(
      (t) => t.taskKey?.toLowerCase().includes(q) || t.title?.toLowerCase().includes(q)
    );
  }, [existingTasks, depSearch]);

  const createMutation = useMutation({
    mutationFn: (payload) =>
      api.post(`/workspaces/${workspaceId}/projects/${projectId}/tasks`, payload),
    onSuccess: (res) => {
      invalidateTasksAndBoard(queryClient, workspaceId, projectId);
      showToast(`Created ${res.task.taskKey}`);
      onClose();
    },
    onError: (err) => setServerError(getErrorMessage(err, 'Unable to create task')),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = taskSchema.safeParse(form);
    const nextErrors = parsed.success ? {} : zodErrorsToFieldMap(parsed.error);

    if (form.startDate && form.dueDate && form.dueDate < form.startDate) {
      nextErrors.dueDate = 'Due date must be on or after start date';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    createMutation.mutate({
      title: parsed.data.title,
      description: parsed.data.description || '',
      status: parsed.data.status,
      priority: parsed.data.priority,
      assigneeId: form.assigneeId || null,
      teamId: form.teamId || null,
      parentTaskId: parentTask?._id || null,
      dependencies: form.dependencies,
      startDate: form.startDate || null,
      dueDate: form.dueDate || null,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={parentTask ? `Add Subtask to ${parentTask.taskKey}` : 'New Task'}
      description="Tasks receive a sequential project key automatically."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {serverError}
          </div>
        )}

        {projects && projects.length > 0 && onProjectChange && (
          <Select
            id="task-project"
            label="Project"
            value={projectId}
            onChange={(e) => onProjectChange(e.target.value)}
          >
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.key} · {p.name}
              </option>
            ))}
          </Select>
        )}

        <Input
          id="task-title"
          label="Title"
          placeholder="Implement team review checks"
          value={form.title}
          onChange={(e) => {
            setForm((p) => ({ ...p, title: e.target.value }));
            if (fieldErrors.title) setFieldErrors((p) => ({ ...p, title: undefined }));
          }}
          error={fieldErrors.title}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="task-status"
            label="Status"
            value={form.status}
            onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
          >
            {TASK_STATUSES.filter((s) => s !== 'COMPLETED').map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </Select>

          <Select
            id="task-priority"
            label="Priority"
            value={form.priority}
            onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
          >
            {TASK_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                {TASK_PRIORITY_META[pr].label}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="task-assignee"
            label="Assignee"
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

          <Select
            id="task-team"
            label="Team (optional)"
            value={form.teamId}
            onChange={(e) => setForm((p) => ({ ...p, teamId: e.target.value }))}
          >
            <option value="">None</option>
            {teams.map((t) => (
              <option key={t._id} value={t._id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            id="task-start"
            type="date"
            label="Start date"
            value={form.startDate}
            onChange={(e) => {
              setForm((p) => ({ ...p, startDate: e.target.value }));
              if (fieldErrors.dueDate) setFieldErrors((p) => ({ ...p, dueDate: undefined }));
            }}
          />
          <Input
            id="task-due"
            type="date"
            label="Due date"
            value={form.dueDate}
            onChange={(e) => {
              setForm((p) => ({ ...p, dueDate: e.target.value }));
              if (fieldErrors.dueDate) setFieldErrors((p) => ({ ...p, dueDate: undefined }));
            }}
            error={fieldErrors.dueDate}
          />
        </div>

        {existingTasks.length > 0 && (
          <div className="rounded-lg border border-line bg-subtle/60">
            <button
              type="button"
              onClick={() => setDepsOpen((v) => !v)}
              aria-expanded={depsOpen}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] font-medium text-ink transition-colors hover:bg-hover/50"
            >
              <span>
                Dependencies (must complete first)
                {form.dependencies.length > 0 && (
                  <span className="tabular-nums ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink">
                    {form.dependencies.length} selected
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-ink-muted transition-transform ${
                  depsOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {depsOpen && (
              <div className="space-y-2 border-t border-line p-2.5">
                <SearchInput
                  value={depSearch}
                  onChange={(e) => setDepSearch(e.target.value)}
                  onClear={() => setDepSearch('')}
                  placeholder="Filter tasks by key or title..."
                  ariaLabel="Filter dependency tasks"
                  className="max-w-full"
                />
                <div className="max-h-32 space-y-0.5 overflow-y-auto rounded-lg border border-line bg-canvas p-1.5">
                  {filteredDependencies.length === 0 ? (
                    <span className="block px-2 py-1.5 text-[12px] text-ink-muted">
                      No matching tasks
                    </span>
                  ) : (
                    filteredDependencies.slice(0, 30).map((t) => (
                      <label
                        key={t._id}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[12px] hover:bg-hover/60"
                      >
                        <input
                          type="checkbox"
                          checked={form.dependencies.includes(t._id)}
                          onChange={() =>
                            setForm((p) => ({
                              ...p,
                              dependencies: p.dependencies.includes(t._id)
                                ? p.dependencies.filter((d) => d !== t._id)
                                : [...p.dependencies, t._id],
                            }))
                          }
                          className="accent-accent-btn"
                        />
                        <span className="font-mono-tabular shrink-0 text-ink-muted">
                          {t.taskKey}
                        </span>
                        <span title={t.title} className="truncate text-ink">
                          {t.title}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <Textarea
          id="task-desc"
          label="Description"
          placeholder="Acceptance criteria, technical notes, or steps..."
          value={form.description}
          onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          error={fieldErrors.description}
        />

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={createMutation.isPending}>
            {parentTask ? 'Create subtask' : 'Create task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
