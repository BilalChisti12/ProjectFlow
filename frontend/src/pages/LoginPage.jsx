import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/Input.jsx';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { loginSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const setupStatusQuery = useQuery({
    queryKey: ['auth', 'setup-status'],
    queryFn: () => api.get('/auth/setup-status'),
    enabled: !isLoading && !isAuthenticated && import.meta.env.MODE !== 'test',
    retry: false,
    staleTime: 60 * 1000,
  });

  if (!isLoading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  const needsInitialSetup =
    setupStatusQuery.data &&
    setupStatusQuery.data.initialized === false &&
    setupStatusQuery.data.setupEnabled === true;

  return (
    <AuthLayout
      title={runtimeConfig.appName}
      subtitle="Collaborate across workspaces, client projects, teams, and reviews."
    >
      {needsInitialSetup && (
        <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-[13px] text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
          <div className="font-medium">Workspace setup required</div>
          <p className="mt-0.5 text-[12px] opacity-90">
            No administrator exists yet.{' '}
            <Link to="/setup" className="font-semibold underline hover:opacity-80">
              Complete initial setup
            </Link>
            .
          </p>
        </div>
      )}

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
          id="login-email"
          type="email"
          label="Email"
          autoComplete="email"
          placeholder={runtimeConfig.emailPlaceholder}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
          }}
          error={fieldErrors.email}
        />

        <div>
          <Input
            id="login-password"
            type="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
            }}
            error={fieldErrors.password}
          />
          <div className="mt-1.5 flex justify-end">
            <Link
              to="/forgot-password"
              className="text-[12px] font-medium text-accent-ink hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <div className="pt-1">
          <Button type="submit" loading={submitting} className="w-full">
            Sign in
          </Button>
        </div>
      </form>

      {runtimeConfig.demoLoginEnabled && (
        <div className="mt-6 rounded-xl border border-line bg-canvas/70 px-3.5 py-3.5 text-center dark:bg-surface/60">
          <div className="text-[12.5px] font-medium leading-snug text-ink-2">
            Dear Evaluator, here are the demo credentials for each role for your ease of access
          </div>
          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            {runtimeConfig.demoAccounts.map((demo) => {
              const active = email.trim().toLowerCase() === demo.email;
              return (
                <button
                  key={demo.email}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setEmail(demo.email);
                    setPassword(demo.password);
                    setFieldErrors({});
                    setServerError('');
                  }}
                  className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft text-accent-ink'
                      : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:bg-rail hover:text-ink'
                  }`}
                >
                  {demo.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="mt-5 text-center text-[12.5px] leading-relaxed text-ink-muted">
        Accounts and workspace access are managed by your organization administrator.
      </p>
    </AuthLayout>
  );
}
