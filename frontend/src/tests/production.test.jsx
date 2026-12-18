import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../app/authContext.js';
import { ProtectedRoute } from '../app/ProtectedRoute.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { ToastProvider } from '../components/Toast.jsx';
import { api } from '../lib/apiClient.js';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { ResetPasswordPage } from '../pages/ResetPasswordPage.jsx';
import { SetupPage } from '../pages/SetupPage.jsx';

function renderWithQuery(ui, initialEntries = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ProjectFlow Production Readiness & Auth Flows', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('redirects mustChangePassword users to /settings/profile#password', () => {
    const authVal = {
      isAuthenticated: true,
      isLoading: false,
      slowWarmup: false,
      user: { _id: 'u1', name: 'New Hire', mustChangePassword: true },
      workspaces: [],
      login: vi.fn(),
      logout: vi.fn(),
      refreshAuth: vi.fn(),
    };

    renderWithQuery(
      <AuthContext.Provider value={authVal}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/w/test/dashboard" element={<div>Dashboard Content</div>} />
            <Route path="/settings/profile" element={<div>Profile Password Setup</div>} />
          </Route>
        </Routes>
      </AuthContext.Provider>,
      ['/w/test/dashboard']
    );

    expect(screen.getByText('Profile Password Setup')).toBeInTheDocument();
  });

  it('handles SetupPage bootstrap, ForgotPasswordPage, and ResetPasswordPage cleanly', async () => {
    const user = userEvent.setup();
    const refreshAuth = vi.fn().mockResolvedValue();
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      if (url.endsWith('/api/auth/setup-status')) {
        return new Response(
          JSON.stringify({ initialized: false, setupEnabled: true, requiresSetupToken: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/auth/bootstrap') && init.method === 'POST') {
        return new Response(
          JSON.stringify({ user: { _id: 'u1', email: 'root@acme.com' } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/auth/forgot-password') && init.method === 'POST') {
        return new Response(
          JSON.stringify({ ok: true, message: 'Reset instructions dispatched.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/auth/reset-password') && init.method === 'POST') {
        return new Response(
          JSON.stringify({ ok: true, message: 'Password updated successfully.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Not Found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const authVal = {
      isAuthenticated: false,
      isLoading: false,
      slowWarmup: false,
      user: null,
      workspaces: [],
      login: vi.fn(),
      logout: vi.fn(),
      refreshAuth,
    };

    const view = renderWithQuery(
      <AuthContext.Provider value={authVal}>
        <Routes>
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>Root Home</div>} />
        </Routes>
      </AuthContext.Provider>,
      ['/setup']
    );

    await user.type(await screen.findByLabelText(/administrator name/i), 'Root Admin');
    await user.type(screen.getByLabelText(/work email/i), 'root@acme.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /create admin/i }));

    await waitFor(() => expect(refreshAuth).toHaveBeenCalled());
    view.unmount();

    const forgotView = renderWithQuery(
      <AuthContext.Provider value={authVal}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Routes>
      </AuthContext.Provider>,
      ['/forgot-password']
    );
    await user.type(screen.getByLabelText(/work email/i), 'alex@acme.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(await screen.findByText(/reset instructions dispatched/i)).toBeInTheDocument();
    forgotView.unmount();

    renderWithQuery(
      <AuthContext.Provider value={authVal}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </AuthContext.Provider>,
      ['/reset-password?token=0123456789abcdef0123456789abcdef']
    );
    await user.type(screen.getByLabelText(/^new password$/i), 'BetterPass123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'BetterPass123');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    expect(await screen.findByText(/password updated successfully/i)).toBeInTheDocument();
  });

  it('triggers pf:unauthorized on 401 and retries 503 GET requests once in apiClient', async () => {
    let callCount = 0;
    const unauthSpy = vi.fn();
    window.addEventListener('pf:unauthorized', unauthSpy);

    globalThis.fetch = vi.fn(async (url, init) => {
      expect(init.headers['X-Requested-With']).toBe('ProjectFlow');
      if (url.endsWith('/api/flaky')) {
        callCount += 1;
        if (callCount === 1) {
          return new Response('', { status: 503 });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const flakyRes = await api.get('/flaky');
    expect(flakyRes.ok).toBe(true);
    expect(callCount).toBe(2);

    await expect(api.get('/workspaces')).rejects.toThrow(/Expired/i);
    expect(unauthSpy).toHaveBeenCalledTimes(1);
    window.removeEventListener('pf:unauthorized', unauthSpy);
  });

  it('renders PaginationControls and notifies on page change', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    renderWithQuery(
      <PaginationControls
        meta={{ page: 1, totalPages: 3, total: 120 }}
        page={1}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByText(/120 items/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
