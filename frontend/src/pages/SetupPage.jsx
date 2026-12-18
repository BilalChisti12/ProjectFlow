import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/Input.jsx';
import { LoadingSkeleton } from '../components/StateViews.jsx';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { setupSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function SetupPage() {
  const { isAuthenticated, isLoading, refreshAuth } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const statusQuery = useQuery({
    queryKey: ['auth', 'setup-status'],
    queryFn: () => api.get('/auth/setup-status'),
    retry: false,
  });

  const [form, setForm] = useState({
    workspaceName: runtimeConfig.defaultWorkspaceName,
    name: '',
    email: '',
    password: '',
    setupToken: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  if (statusQuery.isLoading) {
    return (
      <AuthLayout title="Initialize ProjectFlow" subtitle="Checking workspace setup status...">
        <LoadingSkeleton rows={3} />
      </AuthLayout>
    );
  }

  const status = statusQuery.data;
  if (status?.initialized) {
    return (
      <AuthLayout
        title="Already initialized"
        subtitle="An administrator account already exists for this deployment."
      >
        <div className="space-y-4 text-center">
          <p className="text-[13.5px] text-ink-2">
            Initial setup is locked once the first administrator is created.
          </p>
          <Link to="/login" className="inline-block w-full">
            <Button className="w-full">Go to Sign in</Button>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (status && !status.setupEnabled) {
    return (
      <AuthLayout
        title="Web setup disabled"
        subtitle="Initial administrator provisioning via UI is turned off."
      >
        <div className="space-y-4 text-[13.5px] text-ink-2">
          <p>
            Run the backend bootstrap CLI script or configure <code className="rounded bg-rail px-1.5 py-0.5 text-[12px]">SETUP_TOKEN</code> in your server environment.
          </p>
          <Link to="/login" className="inline-block w-full">
            <Button variant="secondary" className="w-full">
              Back to Sign in
            </Button>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = setupSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    if (status?.requiresSetupToken && !parsed.data.setupToken) {
      setFieldErrors({ setupToken: 'Setup token is required for this environment' });
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/bootstrap', {
        workspaceName: parsed.data.workspaceName,
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        ...(parsed.data.setupToken ? { setupToken: parsed.data.setupToken } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: ['auth', 'setup-status'] });
      await refreshAuth();
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err, 'Failed to initialize administrator account'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Initialize ProjectFlow"
      subtitle="Create your first administrator account and organization workspace."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-[13px] text-[#991B1B] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {serverError}
          </div>
        )}

        <Input
          id="setup-workspace"
          label="Workspace Name"
          value={form.workspaceName}
          onChange={(e) => setForm((p) => ({ ...p, workspaceName: e.target.value }))}
          error={fieldErrors.workspaceName}
        />

        <Input
          id="setup-name"
          label="Administrator Name"
          placeholder="Jane Doe"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          error={fieldErrors.name}
        />

        <Input
          id="setup-email"
          type="email"
          label="Work Email"
          placeholder="admin@company.com"
          value={form.email}
          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          error={fieldErrors.email}
        />

        <Input
          id="setup-password"
          type="password"
          label="Password"
          hint="Minimum 8 characters with letters and numbers"
          value={form.password}
          onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
          error={fieldErrors.password}
        />

        {status?.requiresSetupToken && (
          <Input
            id="setup-token"
            type="password"
            label="Setup Token"
            placeholder="Configured SETUP_TOKEN secret"
            value={form.setupToken}
            onChange={(e) => setForm((p) => ({ ...p, setupToken: e.target.value }))}
            error={fieldErrors.setupToken}
          />
        )}

        <div className="pt-1">
          <Button type="submit" loading={submitting} className="w-full">
            Create Admin &amp; Workspace
          </Button>
        </div>

        <div className="text-center">
          <Link to="/login" className="text-[12.5px] font-medium text-accent-ink hover:underline">
            Back to Sign in
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
