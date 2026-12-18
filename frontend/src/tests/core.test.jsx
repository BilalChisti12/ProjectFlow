import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../app/AuthContext.jsx';
import { ProtectedRoute, RootRedirect } from '../app/ProtectedRoute.jsx';
import { WorkspaceContext } from '../app/workspaceContext.js';
import { WorkspaceProvider } from '../app/WorkspaceContext.jsx';
import { ToastProvider } from '../components/Toast.jsx';
import { AppShell } from '../layouts/AppShell.jsx';
import { isOverdue } from '../lib/formatters.js';
import {
  canAssignTasks,
  canCreateMajorTasks,
  canCreateSubtasks,
  canDeleteComment,
  canDeleteTask,
  canManageProjects,
  canReviewTasks,
} from '../lib/permissions.js';
import { BoardPage } from '../pages/BoardPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';

function makeJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

describe('ProjectFlow 4-Role Frontend Workflows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows inline Zod validation errors on Login without calling API on invalid input', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return makeJsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, 401);
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/login']}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const submitBtn = await screen.findByRole('button', { name: /sign in/i });
    const user = userEvent.setup();
    await user.click(submitBtn);

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    const loginCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/login');
    expect(loginCalls).toHaveLength(0);
  });

  it('redirects unauthenticated users from protected routes to /login', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return makeJsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, 401);
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/w/projectflow/dashboard']}>
              <Routes>
                <Route path="/login" element={<div>Login Screen</div>} />
                <Route element={<ProtectedRoute />}>
                  <Route path="/w/:slug/dashboard" element={<div>Protected Dashboard</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Login Screen')).toBeInTheDocument();
    expect(screen.queryByText('Protected Dashboard')).not.toBeInTheDocument();
  });

  it('renders distinct role-aware navigation for ADMIN, PROJECT_MANAGER, TEAM_LEAD, and MEMBER', async () => {
    const rolesToCheck = [
      { role: 'ADMIN', expected: ['Employees', 'Activity Logs', 'Settings'], hidden: ['Task Reviews', 'My Schedule'] },
      { role: 'PROJECT_MANAGER', expected: ['My Projects', 'Milestones', 'Announcements'], hidden: ['Employees', 'Settings'] },
      { role: 'TEAM_LEAD', expected: ['My Teams', 'Team Tasks', 'Task Reviews', 'Team Performance'], hidden: ['Employees', 'Milestones'] },
      { role: 'MEMBER', expected: ['My Tasks', 'My Schedule', 'My Profile'], hidden: ['Employees', 'Reports', 'Task Reviews'] },
    ];

    for (const tc of rolesToCheck) {
      const fetchMock = vi.fn(async (url) => {
        if (url === '/api/auth/me') {
          return makeJsonResponse({
            user: { _id: 'u1', name: 'Role Tester', email: 'role@projectflow.dev', avatarColor: '#4F46E5' },
            workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: tc.role }],
          });
        }
        return makeJsonResponse({});
      });
      vi.stubGlobal('fetch', fetchMock);

      const queryClient = createTestQueryClient();
      const { unmount } = render(
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/w/projectflow/dashboard']}>
                <Routes>
                  <Route
                    path="/w/:slug/*"
                    element={
                      <WorkspaceContext.Provider
                        value={{
                          workspace: { _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow' },
                          workspaceId: 'ws1',
                          currentUserRole: tc.role,
                          projects: [],
                          members: [],
                          notifications: [],
                          unreadNotifications: 0,
                        }}
                      >
                        <AppShell />
                      </WorkspaceContext.Provider>
                    }
                  />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      );

      for (const label of tc.expected) {
        expect(await screen.findByText(label)).toBeInTheDocument();
      }
      for (const hiddenLabel of tc.hidden) {
        expect(screen.queryByText(hiddenLabel)).not.toBeInTheDocument();
      }

      unmount();
    }
  });

  it('changes Kanban task status via dropdown across 7-status lifecycle and rolls back on error', async () => {
    let shouldFailMove = false;
    let currentTaskStatus = 'TODO';

    const workspaceId = '507f1f77bcf86cd799439011';
    const projectId = '507f1f77bcf86cd799439022';
    const taskId = '507f1f77bcf86cd799439033';

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url === '/api/auth/me') {
        return makeJsonResponse({
          user: { _id: 'u1', name: 'Ada', email: 'ada@projectflow.dev', avatarColor: '#4F46E5' },
          workspaces: [{ _id: workspaceId, name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
        });
      }
      if (url === `/api/workspaces/${workspaceId}/projects/${projectId}`) {
        return makeJsonResponse({
          project: {
            _id: projectId,
            key: 'PF',
            name: 'ProjectFlow Core',
            status: 'ACTIVE',
            health: 'ON_TRACK',
            priority: 'MEDIUM',
            progress: 0,
            description: '',
          },
          milestones: [],
          attachments: [],
          announcements: [],
          activities: [],
        });
      }
      if (url.startsWith(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`)) {
        return makeJsonResponse({
          data: [
            {
              _id: taskId,
              taskKey: 'PF-1',
              title: 'Verify Kanban state sync',
              status: currentTaskStatus,
              priority: 'HIGH',
              assigneeId: { _id: 'u1', name: 'Ada', avatarColor: '#4F46E5' },
              dueDate: null,
            },
          ],
          meta: { page: 1, limit: 200, total: 1, totalPages: 1 },
        });
      }
      if (url === `/api/workspaces/${workspaceId}/tasks/${taskId}/move` && init.method === 'PATCH') {
        if (shouldFailMove) {
          return makeJsonResponse(
            { error: { code: 'PROJECT_ARCHIVED', message: 'Project is archived' } },
            409
          );
        }
        const parsed = JSON.parse(init.body);
        currentTaskStatus = parsed.status;
        return makeJsonResponse({
          task: {
            _id: taskId,
            taskKey: 'PF-1',
            title: 'Verify Kanban state sync',
            status: currentTaskStatus,
            priority: 'HIGH',
          },
        });
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[`/w/projectflow/projects/${projectId}/board`]}>
              <Routes>
                <Route
                  path="/w/:slug/projects/:projectId/board"
                  element={
                    <WorkspaceContext.Provider
                      value={{
                        workspace: { _id: workspaceId, name: 'ProjectFlow', slug: 'projectflow' },
                        workspaceId,
                        currentUserRole: 'ADMIN',
                        members: [],
                        projects: [],
                      }}
                    >
                      <BoardPage />
                    </WorkspaceContext.Provider>
                  }
                />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const statusSelect = await screen.findByLabelText('Change status for PF-1');
    expect(statusSelect).toHaveValue('TODO');

    fireEvent.change(statusSelect, { target: { value: 'COMPLETED' } });

    await waitFor(() => {
      const moveCalls = fetchMock.mock.calls.filter(([url]) =>
        url.endsWith(`/tasks/${taskId}/move`)
      );
      expect(moveCalls).toHaveLength(1);
      expect(JSON.parse(moveCalls[0][1].body)).toEqual({ status: 'COMPLETED' });
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Change status for PF-1')).toHaveValue('COMPLETED');
    });

    shouldFailMove = true;
    fireEvent.change(screen.getByLabelText('Change status for PF-1'), {
      target: { value: 'IN_PROGRESS' },
    });

    expect(await screen.findByText('Project is archived')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText('Change status for PF-1')).toHaveValue('COMPLETED');
    });
  });

  it('evaluates 4-role frontend RBAC and overdue helpers accurately', () => {
    expect(canManageProjects('ADMIN')).toBe(true);
    expect(canManageProjects('PROJECT_MANAGER')).toBe(true);
    expect(canManageProjects('TEAM_LEAD')).toBe(false);
    expect(canManageProjects('MEMBER')).toBe(false);

    expect(canCreateMajorTasks('TEAM_LEAD')).toBe(false);
    expect(canCreateSubtasks('TEAM_LEAD')).toBe(true);
    expect(canCreateSubtasks('MEMBER')).toBe(false);
    expect(canAssignTasks('TEAM_LEAD')).toBe(true);
    expect(canAssignTasks('MEMBER')).toBe(false);
    expect(canReviewTasks('TEAM_LEAD')).toBe(true);
    expect(canReviewTasks('MEMBER')).toBe(false);

    expect(canDeleteTask('MEMBER', 'user-1', 'user-1')).toBe(true);
    expect(canDeleteTask('MEMBER', 'user-2', 'user-1')).toBe(false);
    expect(canDeleteComment('PROJECT_MANAGER', 'user-2', 'user-1')).toBe(true);

    const yesterday = new Date(Date.now() - 86400000).toISOString();
    expect(isOverdue(yesterday, 'TODO')).toBe(true);
    expect(isOverdue(yesterday, 'COMPLETED')).toBe(false);
  });

  it('clears auth session and redirects cleanly to /login on Sign out without bouncing back', async () => {
    let loggedIn = true;
    let currentRole = 'ADMIN';
    let currentUser = {
      _id: 'u1',
      name: 'Bilal Chisti',
      email: 'admin@projectflow.dev',
      avatarColor: '#4F46E5',
    };
    const workspaceId = '507f1f77bcf86cd799439011';

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url === '/api/auth/me') {
        if (!loggedIn) {
          return makeJsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, 401);
        }
        return makeJsonResponse({
          user: currentUser,
          workspaces: [{ _id: workspaceId, name: 'ProjectFlow', slug: 'projectflow', role: currentRole }],
        });
      }
      if (url === '/api/auth/login' && init.method === 'POST') {
        loggedIn = true;
        currentRole = 'PROJECT_MANAGER';
        currentUser = {
          _id: 'u2',
          name: 'Meera Nair',
          email: 'pm@projectflow.dev',
          avatarColor: '#0EA5E9',
        };
        return makeJsonResponse({ user: currentUser });
      }
      if (url === '/api/auth/logout' && init.method === 'POST') {
        loggedIn = false;
        return makeJsonResponse({ ok: true });
      }
      if (!loggedIn) {
        return makeJsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, 401);
      }
      if (url === '/api/workspaces/by-slug/projectflow') {
        return makeJsonResponse({
          workspace: { _id: workspaceId, name: 'ProjectFlow', slug: 'projectflow' },
          currentUserRole: currentRole,
        });
      }
      if (url.startsWith(`/api/workspaces/${workspaceId}/projects`)) {
        return makeJsonResponse({ data: [], meta: { total: 0 } });
      }
      if (url.startsWith(`/api/workspaces/${workspaceId}/members`)) {
        return makeJsonResponse({ members: [] });
      }
      if (url.startsWith(`/api/workspaces/${workspaceId}/notifications`)) {
        return makeJsonResponse({ notifications: [], unreadCount: 0 });
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/w/projectflow/dashboard']}>
              <Routes>
                <Route path="/" element={<RootRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route path="/w/:slug" element={<WorkspaceProvider />}>
                    <Route element={<AppShell />}>
                      <Route path="dashboard" element={<div>Workspace Dashboard Content</div>} />
                    </Route>
                  </Route>
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Workspace Dashboard Content')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /user menu/i }));
    await user.click(screen.getByRole('button', { name: /sign out/i }));

    expect(await screen.findByRole('heading', { name: /^projectflow$/i })).toBeInTheDocument();
    expect(screen.queryByText('Workspace Dashboard Content')).not.toBeInTheDocument();
    expect(screen.queryByText(/unauthorized/i)).not.toBeInTheDocument();

    const logoutCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/logout');
    expect(logoutCalls).toHaveLength(1);

    // Log back in as Project Manager and verify clean workspace re-entry without stale ADMIN nav
    await user.click(screen.getByRole('button', { name: /project manager/i }));
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText('Workspace Dashboard Content')).toBeInTheDocument();
    expect(screen.getByText('Milestones')).toBeInTheDocument();
    expect(screen.queryByText('Employees')).not.toBeInTheDocument();
  });
});
