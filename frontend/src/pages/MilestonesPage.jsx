import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { MilestoneBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Input, Select, Textarea, filterSelectClass } from '../components/Input.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import { MILESTONE_STATUSES, MILESTONE_STATUS_META } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate, formatDateInputValue, isOverdue } from '../lib/formatters.js';
import { canManageMilestones, getEffectiveProjectRole } from '../lib/permissions.js';
import { invalidateMilestones } from '../lib/queryInvalidation.js';
import { milestoneSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function MilestonesPage() {
  const { workspace, workspaceId, workspaceRole, currentUserRole, projects } = useWorkspace();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({
    projectId: '',
    title: '',
    description: '',
    dueDate: '',
    status: 'PLANNED',
  });
  const [fieldErrors, setFieldErrors] = useState({});

  const milestonesQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'milestones', { page }],
    queryFn: () => api.get(`/workspaces/${workspaceId}/milestones?page=${page}&limit=50`),
    enabled: Boolean(workspaceId),
  });

  const saveMutation = useMutation({
    mutationFn: ({ milestoneId, projectId, ...body }) => {
      if (milestoneId) {
        return api.patch(`/workspaces/${workspaceId}/milestones/${milestoneId}`, body);
      }
      return api.post(`/workspaces/${workspaceId}/projects/${projectId}/milestones`, body);
    },
    onSuccess: (_res, vars) => {
      invalidateMilestones(queryClient, workspaceId, vars.projectId || null);
      showToast(vars.milestoneId ? 'Milestone updated' : 'Milestone created');
      setModalOpen(false);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ milestoneId, status }) =>
      api.patch(`/workspaces/${workspaceId}/milestones/${milestoneId}`, { status }),
    onSuccess: () => {
      invalidateMilestones(queryClient, workspaceId);
      showToast('Milestone status updated');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (milestoneId) =>
      api.delete(`/workspaces/${workspaceId}/milestones/${milestoneId}`),
    onSuccess: () => {
      invalidateMilestones(queryClient, workspaceId);
      showToast('Milestone deleted');
      setDeleteTarget(null);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const projectById = useMemo(
    () => new Map(projects.map((p) => [String(p._id), p])),
    [projects]
  );
  const roleForProject = (projId) =>
    getEffectiveProjectRole(projectById.get(String(projId)), currentUserRole, workspaceRole);
  const manageableProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.status !== 'ARCHIVED' &&
          canManageMilestones(getEffectiveProjectRole(p, currentUserRole, workspaceRole))
      ),
    [projects, currentUserRole, workspaceRole]
  );
  const canManage = manageableProjects.length > 0;

  const milestones = useMemo(
    () => milestonesQuery.data?.milestones ?? [],
    [milestonesQuery.data]
  );

  const filteredMilestones = useMemo(
    () =>
      milestones.filter((m) => {
        if (projectFilter && String(m.projectId?._id || m.projectId) !== projectFilter) {
          return false;
        }
        if (statusFilter && m.status !== statusFilter) return false;
        return true;
      }),
    [milestones, projectFilter, statusFilter]
  );

  const summary = useMemo(() => {
    const counts = { total: milestones.length, inProgress: 0, completed: 0, overdue: 0 };
    for (const m of milestones) {
      if (m.status === 'IN_PROGRESS') counts.inProgress += 1;
      if (m.status === 'COMPLETED') counts.completed += 1;
      if (isOverdue(m.dueDate, m.status)) counts.overdue += 1;
    }
    return counts;
  }, [milestones]);

  const openCreateModal = () => {
    setEditingMilestone(null);
    const defaultProjectId = manageableProjects.some(
      (p) => String(p._id) === String(projectFilter)
    )
      ? projectFilter
      : manageableProjects[0]?._id || '';
    setForm({
      projectId: defaultProjectId,
      title: '',
      description: '',
      dueDate: '',
      status: 'PLANNED',
    });
    setFieldErrors({});
    setModalOpen(true);
  };

  const openEditModal = (milestone) => {
    setEditingMilestone(milestone);
    setForm({
      projectId: milestone.projectId?._id || milestone.projectId || '',
      title: milestone.title || '',
      description: milestone.description || '',
      dueDate: formatDateInputValue(milestone.dueDate),
      status: milestone.status || 'PLANNED',
    });
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setFieldErrors({});
    if (!editingMilestone && !form.projectId) {
      setFieldErrors({ projectId: 'Select a project' });
      return;
    }
    const parsed = milestoneSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }
    saveMutation.mutate({
      milestoneId: editingMilestone?._id,
      projectId: form.projectId,
      ...parsed.data,
    });
  };

  const hasFilters = Boolean(projectFilter || statusFilter);

  const summaryItems = [
    { label: 'Total', value: summary.total },
    { label: 'In Progress', value: summary.inProgress, valueClassName: 'text-progress-ink' },
    { label: 'Completed', value: summary.completed, valueClassName: 'text-success-ink' },
    {
      label: 'Overdue',
      value: summary.overdue,
      valueClassName: summary.overdue > 0 ? 'text-danger-ink' : 'text-ink',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title="Milestones"
        description="Track key delivery checkpoints across your projects."
        actions={
          canManage && manageableProjects.length > 0 && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              New Milestone
            </Button>
          )
        }
      />

      {!milestonesQuery.isLoading && !milestonesQuery.isError && (
        <MetricRail items={summaryItems} columnsClass="sm:grid-cols-4" />
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          aria-label="Filter milestones by project"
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
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter milestones by status"
          className={filterSelectClass}
        >
          <option value="">All statuses</option>
          {MILESTONE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {MILESTONE_STATUS_META[st].label}
            </option>
          ))}
        </select>

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setProjectFilter('');
              setStatusFilter('');
            }}
          >
            Clear
          </Button>
        )}
      </div>

      {milestonesQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : milestonesQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(milestonesQuery.error)}
          onRetry={() => milestonesQuery.refetch()}
        />
      ) : filteredMilestones.length === 0 ? (
        <EmptyState
          icon={Flag}
          title={hasFilters ? 'No matching milestones' : 'No milestones yet'}
          description={
            hasFilters
              ? 'No milestones match your selected project or status.'
              : 'Add milestones to track delivery targets and calculate project progress.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setProjectFilter('');
                  setStatusFilter('');
                }}
              >
                Clear filters
              </Button>
            ) : canManage && manageableProjects.length > 0 ? (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                New Milestone
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {filteredMilestones.map((m) => {
            const overdue = isOverdue(m.dueDate, m.status);
            const canManageItem = canManageMilestones(
              roleForProject(m.projectId?._id || m.projectId)
            );
            return (
              <div
                key={m._id}
                className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/w/${workspace.slug}/projects/${m.projectId?._id || m.projectId}/board`}
                      className="font-mono-tabular shrink-0 rounded px-1.5 py-0.5 text-[12px] font-medium text-ink-muted transition-colors hover:bg-hover hover:text-accent"
                    >
                      {m.projectId?.key || 'PROJ'}
                    </Link>
                    <span className="text-[14px] font-semibold text-ink">{m.title}</span>
                    {!canManageItem && <MilestoneBadge status={m.status} />}
                    {overdue && (
                      <span className="rounded-full bg-red-50 dark:bg-red-950/50 px-2 py-0.5 text-[11px] font-medium text-danger-ink">
                        Overdue
                      </span>
                    )}
                  </div>
                  {m.description && (
                    <p className="mt-1 text-[12.5px] text-ink-2">{m.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
                  <span
                    className={`tabular-nums text-[12.5px] ${
                      overdue ? 'font-medium text-danger-ink' : 'text-ink-2'
                    }`}
                  >
                    Due {formatDate(m.dueDate)}
                  </span>
                  {canManageItem && (
                    <>
                      <select
                        aria-label={`Status for ${m.title}`}
                        value={m.status}
                        onChange={(e) =>
                          updateStatusMutation.mutate({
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
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        title="Edit milestone"
                        aria-label={`Edit ${m.title}`}
                        className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(m)}
                        title="Delete milestone"
                        aria-label={`Delete ${m.title}`}
                        className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationControls
        meta={milestonesQuery.data?.meta}
        page={page}
        onPageChange={setPage}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMilestone ? 'Edit Milestone' : 'Create Milestone'}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!editingMilestone && (
            <Select
              id="ms-project"
              label="Project"
              value={form.projectId}
              onChange={(e) => {
                setForm((p) => ({ ...p, projectId: e.target.value }));
                if (fieldErrors.projectId) {
                  setFieldErrors((p) => ({ ...p, projectId: undefined }));
                }
              }}
              error={fieldErrors.projectId}
            >
              <option value="">Select a project</option>
              {manageableProjects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.key} · {p.name}
                </option>
              ))}
            </Select>
          )}

          <Input
            id="ms-title"
            label="Milestone title"
            placeholder="Beta Release Sign-off"
            value={form.title}
            onChange={(e) => {
              setForm((p) => ({ ...p, title: e.target.value }));
              if (fieldErrors.title) setFieldErrors((p) => ({ ...p, title: undefined }));
            }}
            error={fieldErrors.title}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              id="ms-due"
              type="date"
              label="Target due date"
              value={form.dueDate}
              onChange={(e) => {
                setForm((p) => ({ ...p, dueDate: e.target.value }));
                if (fieldErrors.dueDate) setFieldErrors((p) => ({ ...p, dueDate: undefined }));
              }}
              error={fieldErrors.dueDate}
            />
            <Select
              id="ms-status"
              label="Status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              {MILESTONE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {MILESTONE_STATUS_META[st].label}
                </option>
              ))}
            </Select>
          </div>

          <Textarea
            id="ms-desc"
            label="Description"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editingMilestone ? 'Save changes' : 'Create milestone'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete milestone?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" from ${deleteTarget.projectId?.name || 'this project'}?`
            : ''
        }
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(deleteTarget._id)}
          >
            Delete milestone
          </Button>
        </div>
      </Modal>
    </div>
  );
}
