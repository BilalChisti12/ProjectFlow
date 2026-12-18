import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAuth } from '../app/authContext.js';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { Button } from '../components/Button.jsx';
import { Input, Select, Textarea } from '../components/Input.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import { ANNOUNCEMENT_SCOPE_META } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatRelativeTime } from '../lib/formatters.js';
import {
  canPostAnnouncements,
  getEffectiveProjectRole,
  isAdmin,
  isPM,
} from '../lib/permissions.js';
import { invalidateAnnouncements } from '../lib/queryInvalidation.js';
import { announcementSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function AnnouncementsPage() {
  const { user } = useAuth();
  const { workspaceId, workspaceRole, currentUserRole, projects } = useWorkspace();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const isWorkspaceAdmin = isAdmin(workspaceRole || currentUserRole);
  const projectAnnouncementProjects = useMemo(
    () =>
      projects.filter((p) => {
        const r = getEffectiveProjectRole(p, currentUserRole, workspaceRole);
        return isAdmin(r) || isPM(r);
      }),
    [projects, currentUserRole, workspaceRole]
  );
  const defaultScope = isWorkspaceAdmin
    ? 'WORKSPACE'
    : projectAnnouncementProjects.length > 0
      ? 'PROJECT'
      : 'TEAM';

  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({
    scope: defaultScope,
    projectId: '',
    teamId: '',
    title: '',
    body: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');

  const announcementsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'announcements', { scopeFilter, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '40' });
      if (scopeFilter !== 'ALL') params.set('scope', scopeFilter);
      return api.get(`/workspaces/${workspaceId}/announcements?${params.toString()}`);
    },
    enabled: Boolean(workspaceId),
  });

  const teamsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'teams'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/teams`),
    enabled: Boolean(workspaceId && canPostAnnouncements(currentUserRole)),
  });

  const createMutation = useMutation({
    mutationFn: (payload) =>
      api.post(`/workspaces/${workspaceId}/announcements`, payload),
    onSuccess: () => {
      invalidateAnnouncements(queryClient, workspaceId);
      showToast('Announcement published');
      setCreateOpen(false);
    },
    onError: (err) => setServerError(getErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/workspaces/${workspaceId}/announcements/${id}`),
    onSuccess: () => {
      invalidateAnnouncements(queryClient, workspaceId);
      showToast('Announcement removed');
      setDeleteTarget(null);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const teams = teamsQuery.data?.teams ?? [];
  const announcements = useMemo(
    () => announcementsQuery.data?.announcements ?? [],
    [announcementsQuery.data]
  );
  const filteredAnnouncements = useMemo(
    () =>
      scopeFilter === 'ALL'
        ? announcements
        : announcements.filter((a) => a.scope === scopeFilter),
    [announcements, scopeFilter]
  );
  const allowPost = canPostAnnouncements(currentUserRole);

  const openCreateModal = () => {
    setForm({
      scope: defaultScope,
      projectId: projectAnnouncementProjects[0]?._id || '',
      teamId: teams[0]?._id || '',
      title: '',
      body: '',
    });
    setErrors({});
    setServerError('');
    setCreateOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrors({});
    setServerError('');

    const parsed = announcementSchema.safeParse({ title: form.title, body: form.body });
    const nextErrors = parsed.success ? {} : zodErrorsToFieldMap(parsed.error);

    if (form.scope === 'PROJECT' && !form.projectId) {
      nextErrors.projectId = 'Select a target project';
    }
    if (form.scope === 'TEAM' && !form.teamId) {
      nextErrors.teamId = 'Select a target team';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    createMutation.mutate({
      scope: form.scope,
      projectId: form.scope === 'PROJECT' ? form.projectId : null,
      teamId: form.scope === 'TEAM' ? form.teamId : null,
      title: parsed.data.title,
      body: parsed.data.body,
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title="Announcements"
        description="Workspace, project, and team broadcasts from leadership."
        actions={
          allowPost && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              New Announcement
            </Button>
          )
        }
      />

      {/* Scope Filter Pills */}
      {(announcements.length > 0 || scopeFilter !== 'ALL') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter announcements by scope">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'WORKSPACE', label: 'Workspace' },
              { id: 'PROJECT', label: 'Project' },
              { id: 'TEAM', label: 'Team' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={scopeFilter === item.id}
                onClick={() => {
                  setScopeFilter(item.id);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  scopeFilter === item.id
                    ? 'bg-accent-btn text-white'
                    : 'border border-line-strong bg-surface text-ink-2 hover:bg-rail'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="tabular-nums text-[12px] text-ink-muted">
            {filteredAnnouncements.length}{' '}
            {filteredAnnouncements.length === 1 ? 'post' : 'posts'}
          </span>
        </div>
      )}

      {announcementsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : announcementsQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(announcementsQuery.error)}
          onRetry={() => announcementsQuery.refetch()}
        />
      ) : filteredAnnouncements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title={scopeFilter === 'ALL' ? 'No announcements yet' : 'No announcements in this scope'}
          description="Important project and team announcements will appear here."
          action={
            scopeFilter !== 'ALL' ? (
              <Button variant="secondary" size="sm" onClick={() => setScopeFilter('ALL')}>
                Show all announcements
              </Button>
            ) : allowPost ? (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                New Announcement
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {filteredAnnouncements.map((a) => {
            const canDelete =
              isWorkspaceAdmin || String(a.authorId?._id) === String(user?._id);
            const scopeMeta =
              ANNOUNCEMENT_SCOPE_META[a.scope] || ANNOUNCEMENT_SCOPE_META.WORKSPACE;
            return (
              <article key={a._id} className="p-5 transition-colors hover:bg-subtle/50">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      name={a.authorId?.name || 'Author'}
                      color={a.authorId?.avatarColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <h2 className="text-[15.5px] font-semibold text-ink">{a.title}</h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                        <span>{a.authorId?.name}</span>
                        <span>· {formatRelativeTime(a.createdAt)}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${scopeMeta.bg} ${scopeMeta.text}`}
                        >
                          {scopeMeta.label}
                          {a.projectId ? ` · ${a.projectId.key}` : ''}
                          {a.teamId ? ` · ${a.teamId.name}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(a)}
                      className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                      aria-label={`Delete ${a.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-3 max-w-prose whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-2">
                  {a.body}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <PaginationControls
        meta={announcementsQuery.data?.meta}
        page={page}
        onPageChange={setPage}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Publish Announcement"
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

          <Select
            id="ann-scope"
            label="Audience scope"
            value={form.scope}
            onChange={(e) => {
              setForm((p) => ({ ...p, scope: e.target.value }));
              setErrors((p) => ({ ...p, projectId: undefined, teamId: undefined }));
            }}
          >
            {isWorkspaceAdmin && <option value="WORKSPACE">Entire Workspace</option>}
            {projectAnnouncementProjects.length > 0 && <option value="PROJECT">Project</option>}
            <option value="TEAM">Team</option>
          </Select>

          {form.scope === 'PROJECT' && (
            <Select
              id="ann-proj"
              label="Target project"
              value={form.projectId}
              onChange={(e) => {
                setForm((p) => ({ ...p, projectId: e.target.value }));
                if (errors.projectId) setErrors((p) => ({ ...p, projectId: undefined }));
              }}
              error={errors.projectId}
            >
              <option value="">Select project</option>
              {projectAnnouncementProjects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.key} · {p.name}
                </option>
              ))}
            </Select>
          )}

          {form.scope === 'TEAM' && (
            <Select
              id="ann-team"
              label="Target team"
              value={form.teamId}
              onChange={(e) => {
                setForm((p) => ({ ...p, teamId: e.target.value }));
                if (errors.teamId) setErrors((p) => ({ ...p, teamId: undefined }));
              }}
              error={errors.teamId}
            >
              <option value="">Select team</option>
              {teams.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}

          <Input
            id="ann-title"
            label="Title"
            value={form.title}
            onChange={(e) => {
              setForm((p) => ({ ...p, title: e.target.value }));
              if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
            }}
            error={errors.title}
          />

          <Textarea
            id="ann-body"
            label="Message"
            rows={4}
            value={form.body}
            onChange={(e) => {
              setForm((p) => ({ ...p, body: e.target.value }));
              if (errors.body) setErrors((p) => ({ ...p, body: undefined }));
            }}
            error={errors.body}
          />

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Publish
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete announcement?"
        description={
          deleteTarget
            ? `Permanently remove "${deleteTarget.title}" from the announcements feed?`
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
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
