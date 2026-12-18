import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { ProjectStatusBadges, RoleBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { SearchInput, filterSelectClass } from '../components/Input.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import { PROJECT_STATUSES, PROJECT_STATUS_META, TASK_PRIORITY_META } from '../constants/enums.js';
import { ProjectModal } from '../features/projects/ProjectModal.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate } from '../lib/formatters.js';
import {
  canCreateProjects,
  canManageProjects,
  getEffectiveProjectRole,
  isAdmin,
} from '../lib/permissions.js';
import { invalidateProjects } from '../lib/queryInvalidation.js';

export function ProjectsPage() {
  const { workspace, workspaceId, workspaceRole, currentUserRole } = useWorkspace();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const canCreate = canCreateProjects(workspaceRole || currentUserRole);
  const adminUser = isAdmin(workspaceRole || currentUserRole);

  const projectsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'projects', { statusFilter, searchTerm, page }],
    queryFn: () => {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (searchTerm.trim()) params.set('q', searchTerm.trim());
      params.set('page', String(page));
      params.set('limit', '24');
      return api.get(`/workspaces/${workspaceId}/projects?${params.toString()}`);
    },
    enabled: Boolean(workspaceId),
  });

  const toggleArchiveMutation = useMutation({
    mutationFn: (project) => {
      const nextStatus = project.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
      return api.patch(`/workspaces/${workspaceId}/projects/${project._id}`, {
        status: nextStatus,
      });
    },
    onSuccess: (res) => {
      invalidateProjects(queryClient, workspaceId, res.project?._id || null);
      showToast(
        res.project.status === 'ARCHIVED' ? 'Project archived' : 'Project reactivated'
      );
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (projectId) =>
      api.delete(`/workspaces/${workspaceId}/projects/${projectId}`),
    onSuccess: () => {
      invalidateProjects(queryClient, workspaceId);
      showToast('Project deleted');
      setDeleteTarget(null);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const projects = projectsQuery.data?.data ?? [];
  const hasFilters = Boolean(searchTerm.trim() || statusFilter);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title={adminUser ? 'Organization Projects' : 'My Assigned Projects'}
        description="Monitor project health, client ownership, delivery teams, and task boards."
        actions={
          canCreate && (
            <Button
              size="sm"
              onClick={() => {
                setEditingProject(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New project
            </Button>
          )
        }
      />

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
            placeholder="Search projects, clients, or keys..."
            ariaLabel="Search projects"
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter projects by status"
            className={filterSelectClass}
          >
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {PROJECT_STATUS_META[status].label}
              </option>
            ))}
          </select>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('');
                setPage(1);
              }}
            >
              Clear
            </Button>
          )}
        </div>

        {!projectsQuery.isLoading && !projectsQuery.isError && (
          <span className="tabular-nums text-[12px] text-ink-muted">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'}
          </span>
        )}
      </div>

      {projectsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : projectsQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(projectsQuery.error, 'Could not load projects')}
          onRetry={() => projectsQuery.refetch()}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={hasFilters ? 'No matching projects' : 'No projects assigned'}
          description={
            hasFilters
              ? 'No projects match your current search or status filter.'
              : canCreate
                ? 'Create a project to organize teams, milestones, and tasks.'
                : 'Projects assigned to you or your team will appear here.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('');
                }}
              >
                Clear filters
              </Button>
            ) : canCreate ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingProject(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Create project
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {projects.map((project) => {
            const counts = project.taskCounts || { total: 0, COMPLETED: 0 };
            const pct = project.progress ?? 0;
            const projectRole = getEffectiveProjectRole(project, currentUserRole, workspaceRole);
            const canManageThisProject = canManageProjects(projectRole);
            const isToggling =
              toggleArchiveMutation.isPending &&
              toggleArchiveMutation.variables?._id === project._id;
            const priorityMeta = TASK_PRIORITY_META[project.priority] || TASK_PRIORITY_META.MEDIUM;

            return (
              <div
                key={project._id}
                className={`flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-subtle md:flex-row md:items-center md:justify-between md:gap-6 ${
                  project.status === 'ARCHIVED' ? 'opacity-70' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular shrink-0 text-[12px] font-medium text-ink-muted">
                      {project.key}
                    </span>
                    <Link
                      to={`/w/${workspace.slug}/projects/${project._id}/board`}
                      title={project.name}
                      className="truncate text-[14.5px] font-semibold text-ink hover:text-accent"
                    >
                      {project.name}
                    </Link>
                    <ProjectStatusBadges status={project.status} health={project.health} />
                    {!adminUser && project.myProjectRole && (
                      <RoleBadge role={project.myProjectRole} />
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-ink-muted">
                    {project.clientName && (
                      <>
                        <span className="font-medium text-ink-2">
                          {project.clientName}
                        </span>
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
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 md:justify-end md:gap-5">
                  <div className="w-32">
                    <div className="flex items-center justify-between text-[11.5px] text-ink-muted">
                      <span className="tabular-nums">
                        {counts.COMPLETED}/{counts.total} tasks
                      </span>
                      <span className="tabular-nums font-semibold text-ink">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-success-ink transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="min-w-[88px] text-left text-[12px] text-ink-muted md:text-right">
                    <div>Deadline</div>
                    <div className="tabular-nums font-medium text-ink">
                      {formatDate(project.endDate || project.deadline)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <Link to={`/w/${workspace.slug}/projects/${project._id}/board`}>
                      <Button variant="secondary" size="sm">
                        Open
                      </Button>
                    </Link>

                    {canManageThisProject && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProject(project);
                            setModalOpen(true);
                          }}
                          title="Edit project"
                          aria-label={`Edit ${project.name}`}
                          className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => toggleArchiveMutation.mutate(project)}
                          title={
                            project.status === 'ARCHIVED'
                              ? 'Reactivate project'
                              : 'Archive project'
                          }
                          aria-label={
                            project.status === 'ARCHIVED'
                              ? `Reactivate ${project.name}`
                              : `Archive ${project.name}`
                          }
                          className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                        >
                          {project.status === 'ARCHIVED' ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {adminUser && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(project)}
                            title="Delete project"
                            aria-label={`Delete ${project.name}`}
                            className="rounded-md p-2 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationControls
        meta={projectsQuery.data?.meta}
        page={page}
        onPageChange={setPage}
      />

      <ProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        workspaceId={workspaceId}
        project={editingProject}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete project?"
        description={
          deleteTarget
            ? `This permanently deletes "${deleteTarget.name}" (${deleteTarget.key}) along with all tasks, milestones, attachments, and comments.`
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
            Delete project
          </Button>
        </div>
      </Modal>
    </div>
  );
}
