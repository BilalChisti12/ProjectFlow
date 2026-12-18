import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { useWorkspace } from '../app/workspaceContext.js';
import { Button } from '../components/Button.jsx';
import { Input, Textarea } from '../components/Input.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { useToast } from '../components/ToastContext.js';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { isAdmin } from '../lib/permissions.js';
import { createWorkspaceSchema, zodErrorsToFieldMap } from '../validators/schemas.js';
import { ForbiddenPage } from './StatusPages.jsx';

export function WorkspaceSettingsPage() {
  const { refreshAuth } = useAuth();
  const { workspace, workspaceId, currentUserRole, refetchWorkspace } = useWorkspace();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    name: '',
    slug: '',
    description: '',
    requireTeamLeadReview: true,
    departmentsText: runtimeConfig.defaultDepartments.join(', '),
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [pendingSlugPayload, setPendingSlugPayload] = useState(null);

  const adminUser = isAdmin(currentUserRole);

  useEffect(() => {
    if (!workspace) return;
    setForm({
      name: workspace.name || '',
      slug: workspace.slug || '',
      description: workspace.description || '',
      requireTeamLeadReview: workspace.settings?.requireTeamLeadReview !== false,
      departmentsText: (
        workspace.settings?.departments || runtimeConfig.defaultDepartments
      ).join(', '),
    });
  }, [workspace]);

  const parsedDepartments = useMemo(
    () =>
      form.departmentsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [form.departmentsText]
  );

  const updateMutation = useMutation({
    mutationFn: (payload) => api.patch(`/workspaces/${workspaceId}`, payload),
    onSuccess: async (res) => {
      await refreshAuth();
      queryClient.invalidateQueries({ queryKey: ['workspace', 'by-slug'] });
      showToast('Workspace settings saved');
      if (res.workspace.slug !== workspace.slug) {
        navigate(`/w/${res.workspace.slug}/settings`, { replace: true });
      } else {
        refetchWorkspace();
      }
    },
    onError: (err) => setServerError(getErrorMessage(err, 'Unable to update workspace')),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      api.delete(`/workspaces/${workspaceId}`, { confirmSlug: confirmSlug.trim() }),
    onSuccess: async () => {
      queryClient.clear();
      await refreshAuth();
      showToast('Workspace deleted');
      navigate('/', { replace: true });
    },
    onError: (err) => setDeleteError(getErrorMessage(err, 'Unable to delete workspace')),
  });

  const handleSave = (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = createWorkspaceSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    const nextSlug = parsed.data.slug || workspace.slug;
    const payload = {
      name: parsed.data.name,
      slug: nextSlug,
      description: parsed.data.description || '',
      settings: {
        requireTeamLeadReview: form.requireTeamLeadReview,
        departments: parsedDepartments.length > 0 ? parsedDepartments : ['Engineering'],
      },
    };

    if (nextSlug !== workspace.slug) {
      setPendingSlugPayload(payload);
      return;
    }

    updateMutation.mutate(payload);
  };

  if (!adminUser) {
    return <ForbiddenPage message="Only Workspace Administrators can modify workspace settings." />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title="Workspace Settings"
        description={
          adminUser
            ? 'Configure workspace identity, review governance, and department catalog.'
            : 'Workspace configuration is managed by Workspace Admins.'
        }
      />

      <section className="rounded-lg border border-line bg-surface p-6">
        <form onSubmit={handleSave} noValidate className="space-y-5">
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {serverError}
            </div>
          )}

          <div className="space-y-4">
            <Input
              id="settings-ws-name"
              label="Workspace name"
              disabled={!adminUser}
              value={form.name}
              onChange={(e) => {
                setForm((p) => ({ ...p, name: e.target.value }));
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
              }}
              error={fieldErrors.name}
            />

            <Input
              id="settings-ws-slug"
              label="Workspace URL slug"
              disabled={!adminUser}
              hint="Changing the slug updates workspace URLs immediately for all members."
              className="font-mono-tabular"
              value={form.slug}
              onChange={(e) => {
                setForm((p) => ({
                  ...p,
                  slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                }));
                if (fieldErrors.slug) setFieldErrors((p) => ({ ...p, slug: undefined }));
              }}
              error={fieldErrors.slug}
            />

            <Textarea
              id="settings-ws-desc"
              label="Description"
              disabled={!adminUser}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              error={fieldErrors.description}
            />
          </div>

          <div className="space-y-4 border-t border-line pt-5">
            <h2 className="text-[14px] font-semibold text-ink">
              Role & Workflow Governance
            </h2>

            <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
              <div>
                <div className="text-[13.5px] font-medium text-ink">
                  Require Team Lead / PM review before tasks complete
                </div>
                <div className="mt-0.5 text-[12.5px] text-ink-2">
                  Team Members submit tasks to In Review instead of marking them Completed directly.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!adminUser}
                checked={form.requireTeamLeadReview}
                onChange={(e) =>
                  setForm((p) => ({ ...p, requireTeamLeadReview: e.target.checked }))
                }
                className="mt-1 h-4 w-4 shrink-0 accent-accent-btn"
              />
            </label>

            <div className="space-y-2 pt-1">
              <Input
                id="settings-depts"
                label="Departments (comma-separated)"
                disabled={!adminUser}
                value={form.departmentsText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, departmentsText: e.target.value }))
                }
              />
              {parsedDepartments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {parsedDepartments.map((dept, idx) => (
                    <span
                      key={`${dept}-${idx}`}
                      className="rounded-md border border-line bg-subtle px-2 py-0.5 text-[11.5px] font-medium text-ink-2"
                    >
                      {dept}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {adminUser && (
            <div className="flex justify-end border-t border-line pt-4">
              <Button type="submit" loading={updateMutation.isPending}>
                Save changes
              </Button>
            </div>
          )}
        </form>
      </section>

      {adminUser && (
        <section className="rounded-lg border border-red-200 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/30 p-6">
          <h2 className="text-[15px] font-semibold text-danger-ink">Danger Zone</h2>
          <p className="mt-1 text-[13px] text-ink-2">
            Deleting this workspace permanently removes all projects, tasks, comments,
            activity history, and memberships.
          </p>
          <div className="mt-4">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmSlug('');
                setDeleteError('');
                setDeleteOpen(true);
              }}
            >
              Delete workspace
            </Button>
          </div>
        </section>
      )}

      <Modal
        open={Boolean(pendingSlugPayload)}
        onClose={() => setPendingSlugPayload(null)}
        title="Confirm workspace URL change"
        description="Changing the workspace slug updates every bookmarked link for your team."
      >
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          Workspace routes will move from{' '}
          <span className="font-mono-tabular font-medium text-ink">/{workspace.slug}</span> to{' '}
          <span className="font-mono-tabular font-medium text-ink">
            /{pendingSlugPayload?.slug}
          </span>
          . Continue?
        </p>
        <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={() => setPendingSlugPayload(null)}>
            Cancel
          </Button>
          <Button
            loading={updateMutation.isPending}
            onClick={() => {
              const next = pendingSlugPayload;
              setPendingSlugPayload(null);
              if (next) updateMutation.mutate(next);
            }}
          >
            Update slug & save
          </Button>
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete workspace permanently"
        description={`Type "${workspace.slug}" to confirm permanent deletion.`}
      >
        <div className="space-y-4">
          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {deleteError}
            </div>
          )}
          <Input
            id="confirm-ws-slug"
            label="Confirmation slug"
            placeholder={workspace.slug}
            className="font-mono-tabular"
            value={confirmSlug}
            onChange={(e) => setConfirmSlug(e.target.value)}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={confirmSlug.trim() !== workspace.slug}
              loading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              Delete forever
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
