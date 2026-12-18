import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Input, Textarea } from '../components/Input.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { createWorkspaceSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

function slugPreview(name, slug) {
  const source = (slug || name || '').trim().toLowerCase();
  return (
    source
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'your-workspace'
  );
}

export function OnboardingPage() {
  const { user, workspaces, refreshAuth, logout } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [refreshingStatus, setRefreshingStatus] = useState(false);

  const [createForm, setCreateForm] = useState({ name: '', slug: '', description: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const rawFrom = location.state?.from;
  const returnWorkspacePath =
    typeof rawFrom === 'string' && rawFrom.startsWith('/w/')
      ? rawFrom
      : workspaces[0]
        ? `/w/${workspaces[0].slug}/dashboard`
        : '';

  const canCreateWorkspace = useMemo(
    () => workspaces.some((ws) => ws.role === 'ADMIN'),
    [workspaces]
  );

  const computedSlug = useMemo(
    () => slugPreview(createForm.name, createForm.slug),
    [createForm.name, createForm.slug]
  );

  const handleCreate = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = createWorkspaceSchema.safeParse(createForm);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    const payload = {
      name: parsed.data.name,
      description: parsed.data.description || '',
      ...(parsed.data.slug ? { slug: parsed.data.slug } : {}),
    };

    setSubmitting(true);
    try {
      const res = await api.post('/workspaces', payload);
      await refreshAuth();
      queryClient.invalidateQueries({ queryKey: ['workspace', 'by-slug'] });
      navigate(`/w/${res.workspace.slug}/dashboard`, { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err, 'Failed to create workspace'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-canvas">
        <div className="mx-auto flex h-13 max-w-2xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-btn text-[11px] font-bold text-white">
              PF
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-ink">
              ProjectFlow
            </span>
          </Link>
          <div className="flex min-w-0 items-center gap-2.5">
            {returnWorkspacePath && (
              <Link
                to={returnWorkspacePath}
                className="hidden items-center gap-1 rounded-md px-2.5 py-1.5 text-[12.5px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink sm:inline-flex"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to workspace
              </Link>
            )}
            <ThemeToggle />
            <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
            <span className="hidden max-w-[200px] truncate text-[12.5px] text-ink-2 sm:inline">
              {user?.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-8 px-4 py-10 sm:px-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
            {canCreateWorkspace ? 'Your workspaces' : 'Workspace access'}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-2">
            {canCreateWorkspace
              ? 'Open one of your client workspaces or create a new organization workspace.'
              : 'Select a workspace below or contact your administrator for access.'}
          </p>
        </div>

        {workspaces.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between text-[12px] font-medium text-ink-muted">
              <span>Assigned workspaces</span>
              <span className="tabular-nums">{workspaces.length}</span>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {workspaces.map((ws) => (
                <Link
                  key={ws._id}
                  to={`/w/${ws.slug}/dashboard`}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px] transition-colors hover:bg-subtle"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-rail text-[11px] font-semibold text-ink">
                      {ws.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-ink">{ws.name}</div>
                      <div className="font-mono-tabular truncate text-[11.5px] text-ink-muted">
                        /{ws.slug}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    {ws.role && <RoleBadge role={ws.role} />}
                    <ArrowRight className="h-4 w-4 text-ink-muted" />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {canCreateWorkspace ? (
          <section className="rounded-xl border border-line bg-surface p-6">
            <h2 className="text-[15.5px] font-semibold text-ink">
              Create a new workspace
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-2">
              Set up a dedicated workspace with its own projects, employees, and audit history.
            </p>

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-[#991B1B] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleCreate} noValidate className="mt-5 space-y-4">
              <Input
                id="ws-name"
                label="Workspace name"
                placeholder="ProjectFlow"
                value={createForm.name}
                onChange={(e) => {
                  setCreateForm((prev) => ({ ...prev, name: e.target.value }));
                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                }}
                error={fieldErrors.name}
              />
              <div className="space-y-1.5">
                <Input
                  id="ws-slug"
                  label="URL slug (optional)"
                  placeholder="projectflow"
                  hint="Lowercase letters, numbers, and hyphens. Auto-generated if left blank."
                  value={createForm.slug}
                  onChange={(e) => {
                    const normalized = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-');
                    setCreateForm((prev) => ({ ...prev, slug: normalized }));
                    if (fieldErrors.slug) setFieldErrors((p) => ({ ...p, slug: undefined }));
                  }}
                  error={fieldErrors.slug}
                />
                <div className="font-mono-tabular rounded-lg border border-line bg-subtle px-3 py-1.5 text-[12px] text-ink-2">
                  URL preview:{' '}
                  <span className="font-medium text-ink">/w/{computedSlug}/dashboard</span>
                </div>
              </div>
              <Textarea
                id="ws-description"
                label="Description (optional)"
                placeholder="Workspace for core product and platform sprints"
                value={createForm.description}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, description: e.target.value }))
                }
                error={fieldErrors.description}
              />
              <div className="flex justify-end pt-1">
                <Button type="submit" loading={submitting}>
                  Create workspace
                </Button>
              </div>
            </form>
          </section>
        ) : (
          workspaces.length === 0 && (
            <div className="rounded-lg border border-line bg-surface p-8 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-[15px] font-semibold text-ink">
                No active workspace assignment
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-2">
                Only Workspace Administrators can add employees to workspaces. Contact your
                administrator to be assigned, then refresh your status.
              </p>
              <Button
                variant="secondary"
                size="sm"
                loading={refreshingStatus}
                onClick={async () => {
                  setRefreshingStatus(true);
                  try {
                    await refreshAuth();
                  } finally {
                    setRefreshingStatus(false);
                  }
                }}
                className="mt-4"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh access
              </Button>
            </div>
          )
        )}
      </main>
    </div>
  );
}
