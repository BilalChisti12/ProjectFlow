import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../app/AuthContext.jsx';
import { THEME_STORAGE_KEY } from '../app/themeContext.js';
import { ThemeProvider } from '../app/ThemeContext.jsx';
import { WorkspaceContext } from '../app/workspaceContext.js';
import { ToastProvider } from '../components/Toast.jsx';
import { TaskDrawer } from '../features/kanban/TaskDrawer.jsx';
import { ProjectModal } from '../features/projects/ProjectModal.jsx';
import { isDueToday, isOverdue } from '../lib/formatters.js';
import { AppShell } from '../layouts/AppShell.jsx';
import { ActivityLogsPage } from '../pages/ActivityLogsPage.jsx';
import { AnnouncementsPage } from '../pages/AnnouncementsPage.jsx';
import { BoardPage } from '../pages/BoardPage.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { EmployeesPage } from '../pages/EmployeesPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { MilestonesPage } from '../pages/MilestonesPage.jsx';
import { MySchedulePage } from '../pages/MySchedulePage.jsx';
import { NotificationsPage } from '../pages/NotificationsPage.jsx';
import { OnboardingPage } from '../pages/OnboardingPage.jsx';
import { ProfileSettingsPage } from '../pages/ProfileSettingsPage.jsx';
import { ProjectsPage } from '../pages/ProjectsPage.jsx';
import { ReportsPage } from '../pages/ReportsPage.jsx';
import { ForbiddenPage, NotFoundPage } from '../pages/StatusPages.jsx';
import { TaskReviewsPage } from '../pages/TaskReviewsPage.jsx';
import { TasksHubPage } from '../pages/TasksHubPage.jsx';
import { TeamsPage } from '../pages/TeamsPage.jsx';
import { WorkspaceSettingsPage } from '../pages/WorkspaceSettingsPage.jsx';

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

const baseWorkspaceValue = {
  workspace: {
    _id: 'ws1',
    name: 'ProjectFlow',
    slug: 'projectflow',
    description: 'Core workspace',
    settings: {
      requireTeamLeadReview: true,
      departments: ['Engineering', 'QA'],
    },
  },
  workspaceId: 'ws1',
  workspaceRole: 'ADMIN',
  currentUserRole: 'ADMIN',
  projects: [{ _id: 'p1', key: 'PF', name: 'ProjectFlow Core', status: 'ACTIVE' }],
  members: [
    {
      _id: 'm1',
      userId: 'u1',
      role: 'ADMIN',
      department: 'Engineering',
      isActive: true,
      user: { _id: 'u1', name: 'Bilal Chisti', email: 'admin@projectflow.dev', avatarColor: '#4F46E5' },
    },
  ],
  notifications: [],
  unreadNotifications: 0,
  refetchWorkspace: vi.fn(),
  refetchNotifications: vi.fn(),
};

function renderInWorkspace(ui, role = 'ADMIN', overrides = {}) {
  const queryClient = createTestQueryClient();
  const workspaceRole =
    overrides.workspaceRole ?? (role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE');
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/w/projectflow/dashboard']}>
            <WorkspaceContext.Provider
              value={{
                ...baseWorkspaceValue,
                workspaceRole,
                currentUserRole: role,
                ...overrides,
              }}
            >
              {ui}
            </WorkspaceContext.Provider>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('ProjectFlow Polished UI & UX Behaviors', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage?.removeItem?.(THEME_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage?.removeItem?.(THEME_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
  });

  it('toggles password visibility and highlights active demo quick-fill on LoginPage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => makeJsonResponse({ error: { code: 'UNAUTHORIZED' } }, 401))
    );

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

    const passwordInput = await screen.findByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    expect(
      screen.getByText(/Dear Evaluator, here are the demo credentials for each role for your ease of access/i)
    ).toBeInTheDocument();
    const adminChip = screen.getByRole('button', { name: /^admin$/i });
    await user.click(adminChip);
    expect(adminChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/^email$/i)).toHaveValue('admin@projectflow.dev');
    expect(passwordInput).toHaveValue('Password123');
    expect(screen.queryByRole('link', { name: /create an account/i })).not.toBeInTheDocument();
  });

  it('allows Admin to add employees with auto-generated password email credentials and no invite code UI', async () => {
    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes('/members') && (!init.method || init.method === 'GET')) {
        return makeJsonResponse({
          members: [
            ...baseWorkspaceValue.members,
            {
              _id: 'm0',
              userId: 'u0',
              role: 'EMPLOYEE',
              department: 'QA',
              isActive: true,
              projectAssignments: [],
              user: { _id: 'u0', name: 'Neha Rao', email: 'neha@projectflow.dev', avatarColor: '#0EA5E9' },
            },
          ],
        });
      }
      if (url.includes('/employees') && init.method === 'POST') {
        return makeJsonResponse(
          {
            member: {
              _id: 'm2',
              workspaceId: 'ws1',
              userId: 'u2',
              role: 'EMPLOYEE',
              department: 'Engineering',
              jobTitle: 'Backend Engineer',
              isActive: true,
              joinedAt: new Date().toISOString(),
              user: { _id: 'u2', name: 'Priya Nair', email: 'priya@projectflow.dev', avatarColor: '#10B981' },
            },
            temporaryPassword: 'TempPass9@xy',
          },
          201
        );
      }
      if (url === '/api/send-credentials' && init.method === 'POST') {
        return makeJsonResponse({ sent: true, mode: 'smtp', reason: '', messageId: 'msg-1' });
      }
      if (url === '/api/auth/me') {
        return makeJsonResponse({
          user: { _id: 'u1', name: 'Bilal Chisti', email: 'admin@projectflow.dev' },
          workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
        });
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderInWorkspace(<EmployeesPage />, 'ADMIN');
    expect(await screen.findByText('Employee Directory')).toBeInTheDocument();
    expect(await screen.findByText('No project assignments')).toBeInTheDocument();
    expect(screen.queryByText(/workspace invite code/i)).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /add employee/i }));

    expect(screen.queryByLabelText(/initial password/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^workspace access$/i)).toHaveValue('EMPLOYEE');
    await user.type(screen.getByLabelText(/full name/i), 'Priya Nair');
    await user.type(screen.getByLabelText(/^email$/i), 'priya@projectflow.dev');
    await user.click(screen.getByRole('button', { name: /add employee & send email/i }));

    expect(await screen.findByText('Employee Account Ready')).toBeInTheDocument();
    expect(screen.getByText('TempPass9@xy')).toBeInTheDocument();
    expect(screen.getByText(/credentials email sent to/i)).toBeInTheDocument();

    const sendMailCall = fetchMock.mock.calls.find(([url]) => url === '/api/send-credentials');
    expect(sendMailCall).toBeTruthy();
    expect(JSON.parse(sendMailCall[1].body)).toEqual({
      workspaceId: 'ws1',
      to: 'priya@projectflow.dev',
      name: 'Priya Nair',
      email: 'priya@projectflow.dev',
      temporaryPassword: 'TempPass9@xy',
      role: 'EMPLOYEE',
      isReset: false,
    });
  });

  it('allows Admin client project intake with PM, Team Lead, and Team Member assignment controls', async () => {
    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url === '/api/auth/me') {
        return makeJsonResponse({
          user: { _id: 'u1', name: 'Bilal Chisti', email: 'admin@projectflow.dev' },
          workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
        });
      }
      if (url.includes('/teams')) {
        return makeJsonResponse({ teams: [{ _id: 't1', name: 'Core Team', department: 'Engineering' }] });
      }
      if (url.includes('/projects') && init.method === 'POST') {
        const body = JSON.parse(init.body);
        expect(body.clientName).toBe('ProjectFlow Logistics');
        expect(body.managerId).toBe('u2');
        expect(body.teamLeadIds).toEqual(['u3']);
        expect(body.memberIds).toEqual(['u4']);
        return makeJsonResponse({ project: { _id: 'p2', ...body } }, 201);
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter>
              <WorkspaceContext.Provider
                value={{
                  ...baseWorkspaceValue,
                  currentUserRole: 'ADMIN',
                  members: [
                    ...baseWorkspaceValue.members,
                    {
                      _id: 'm2',
                      userId: 'u2',
                      role: 'EMPLOYEE',
                      department: 'Management',
                      isActive: true,
                      user: { _id: 'u2', name: 'Meera PM', jobTitle: 'Delivery Lead' },
                    },
                    {
                      _id: 'm3',
                      userId: 'u3',
                      role: 'EMPLOYEE',
                      department: 'Engineering',
                      isActive: true,
                      user: { _id: 'u3', name: 'Rohan Lead', jobTitle: 'Tech Lead' },
                    },
                    {
                      _id: 'm4',
                      userId: 'u4',
                      role: 'EMPLOYEE',
                      department: 'Engineering',
                      isActive: true,
                      user: { _id: 'u4', name: 'Arjun Dev', jobTitle: 'Software Engineer' },
                    },
                  ],
                }}
              >
                <ProjectModal open onClose={vi.fn()} workspaceId="ws1" />
              </WorkspaceContext.Provider>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/project name/i), 'Fleet Tracker');
    await user.type(screen.getByLabelText(/^key$/i), 'FLT');
    await user.type(screen.getByLabelText(/client \/ account/i), 'ProjectFlow Logistics');
    expect(screen.getByRole('option', { name: /Meera PM \(Management · Delivery Lead\)/i })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/project manager/i), 'u2');
    const checkboxes = screen.getAllByRole('checkbox');
    const rohanCheckboxes = checkboxes.filter((cb) =>
      cb.closest('label')?.textContent?.includes('Rohan Lead')
    );
    expect(rohanCheckboxes.length).toBeGreaterThanOrEqual(2);
    await user.click(rohanCheckboxes[0]);
    const arjunCheckboxes = checkboxes.filter((cb) =>
      cb.closest('label')?.textContent?.includes('Arjun Dev')
    );
    expect(arjunCheckboxes.length).toBeGreaterThanOrEqual(2);
    await user.click(arjunCheckboxes[1]);
    await user.click(screen.getByRole('button', { name: /create project/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workspaces/ws1/projects',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('renders Admin workspace slug preview and hides workspace creation for non-Admins on OnboardingPage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        makeJsonResponse({
          user: { _id: 'u1', name: 'Ada', email: 'ada@projectflow.dev' },
          workspaces: [{ _id: 'ws0', name: 'ProjectFlow Org', slug: 'projectflow-org', role: 'ADMIN' }],
        })
      )
    );

    const queryClient = createTestQueryClient();
    const view = render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/onboarding']}>
              <Routes>
                <Route path="/onboarding" element={<OnboardingPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const nameInput = await screen.findByLabelText(/workspace name/i);
    const user = userEvent.setup();
    await user.type(nameInput, 'Core Platform');

    expect(screen.getByText('/w/core-platform/dashboard')).toBeInTheDocument();
    expect(screen.queryByText(/join with invite code/i)).not.toBeInTheDocument();
    view.unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        makeJsonResponse({
          user: { _id: 'u2', name: 'Dev', email: 'dev@projectflow.dev' },
          workspaces: [],
        })
      )
    );

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/onboarding']}>
              <Routes>
                <Route path="/onboarding" element={<OnboardingPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/no active workspace assignment/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/workspace name/i)).not.toBeInTheDocument();
  });

  it('closes AppShell header menus on Escape key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        makeJsonResponse({
          user: { _id: 'u1', name: 'Ada', email: 'ada@projectflow.dev' },
          workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
        })
      )
    );

    const queryClient = createTestQueryClient();
    render(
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
                        ...baseWorkspaceValue,
                        workspace: { _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow' },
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

    const user = userEvent.setup();
    const userMenuBtn = await screen.findByRole('button', { name: /user menu/i });
    await user.click(userMenuBtn);
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument();
  });

  it('requires confirmation before deleting a milestone and highlights overdue milestones', async () => {
    const yesterday = new Date(Date.now() - 86400000 * 2).toISOString();
    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes('/milestones') && (!init.method || init.method === 'GET')) {
        return makeJsonResponse({
          milestones: [
            {
              _id: 'm1',
              title: 'Alpha Freeze',
              status: 'IN_PROGRESS',
              dueDate: yesterday,
              projectId: { _id: 'p1', key: 'PF', name: 'ProjectFlow' },
            },
          ],
        });
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    renderInWorkspace(<MilestonesPage />, 'PROJECT_MANAGER');

    expect(await screen.findByText('Alpha Freeze')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThanOrEqual(1);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /delete alpha freeze/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/delete milestone\?/i)).toBeInTheDocument();
    const deleteCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
    expect(deleteCalls).toHaveLength(0);
  });

  it('formats activity actions and notification types into readable labels', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url.includes('/activity')) {
          return makeJsonResponse({
            activities: [
              {
                _id: 'a1',
                actorName: 'Priya',
                summary: 'submitted PF-1 for review',
                action: 'TASK_SUBMITTED_REVIEW',
                createdAt: new Date().toISOString(),
              },
            ],
            meta: { page: 1, totalPages: 1, total: 1 },
          });
        }
        if (url.includes('/notifications')) {
          return makeJsonResponse({
            notifications: [
              {
                _id: 'n1',
                title: 'Review Ready',
                message: 'PF-1 needs your review',
                type: 'REVIEW_SUBMITTED',
                isRead: false,
                createdAt: new Date().toISOString(),
              },
            ],
            unreadCount: 1,
          });
        }
        return makeJsonResponse({});
      })
    );

    renderInWorkspace(<ActivityLogsPage />);
    expect(await screen.findByText('Submitted for Review')).toBeInTheDocument();

    renderInWorkspace(<NotificationsPage />);
    expect(await screen.findByText('Review Requested')).toBeInTheDocument();
  });

  it('renders all 4 role dashboards and remaining workspace pages cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') {
          return makeJsonResponse({
            user: {
              _id: 'u1',
              name: 'Bilal Chisti',
              email: 'admin@projectflow.dev',
              avatarColor: '#4F46E5',
              notificationPreferences: { taskAssigned: true },
            },
            workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
          });
        }
        if (url.includes('/dashboard')) {
          return makeJsonResponse({
            summary: {
              totalProjects: 2,
              activeProjects: 1,
              completedProjects: 1,
              delayedProjects: 0,
              onHoldProjects: 0,
              totalTasks: 4,
              pendingTasks: 2,
              completedTasks: 2,
              overdueCount: 0,
              donePercentage: 50,
            },
            statusCounts: { TODO: 1, IN_PROGRESS: 1, IN_REVIEW: 1, COMPLETED: 1 },
            employeeStats: {
              totalEmployees: 5,
              activeEmployees: 5,
              admins: 1,
              employees: 4,
              assignedEmployees: 3,
              unassignedEmployees: 1,
            },
            personalStats: { assignedProjects: 1, totalTasks: 2, dueTodayCount: 0, inProgressCount: 1, awaitingReviewCount: 0, overdueCount: 0, completionRate: 50 },
          });
        }
        if (url.includes('/projects')) {
          return makeJsonResponse({
            data: [{ _id: 'p1', key: 'PF', name: 'ProjectFlow Core', status: 'ACTIVE', health: 'ON_TRACK', priority: 'HIGH', progress: 50, taskCounts: { total: 4, COMPLETED: 2 } }],
          });
        }
        if (url.includes('/tasks')) {
          return makeJsonResponse({
            data: [{ _id: 't1', taskKey: 'PF-1', title: 'Polish UI', status: 'IN_REVIEW', priority: 'HIGH', projectId: { _id: 'p1', key: 'PF', name: 'ProjectFlow Core' } }],
          });
        }
        if (url.includes('/members')) {
          return makeJsonResponse({ members: baseWorkspaceValue.members });
        }
        if (url.includes('/teams')) {
          return makeJsonResponse({ teams: [{ _id: 'tm1', name: 'Platform', department: 'Engineering', memberCount: 3, status: 'ACTIVE', taskStats: { total: 4, completed: 2 } }] });
        }
        if (url.includes('/resource-requests')) {
          return makeJsonResponse({ requests: [] });
        }
        if (url.includes('/reports')) {
          return makeJsonResponse({
            projectStatusSummary: { total: 1 },
            delayedProjects: [],
            taskCompletionSummary: { total: 4, completed: 2, overdue: 0 },
            projectPerformance: [],
            teamProductivity: [],
            employeePerformance: [
              {
                userId: 'u1',
                name: 'Bilal Chisti',
                email: 'admin@projectflow.dev',
                department: 'Engineering',
                jobTitle: 'Engineering Lead',
                totalTasks: 4,
                completedTasks: 2,
                overdueTasks: 0,
                completionRate: 50,
              },
            ],
            overdueTasks: [],
            milestoneSummary: [],
          });
        }
        if (url.includes('/announcements')) {
          return makeJsonResponse({
            announcements: [{ _id: 'an1', title: 'Sprint Kickoff', body: 'Ready to ship', scope: 'WORKSPACE', authorId: { name: 'Bilal' }, createdAt: new Date().toISOString() }],
          });
        }
        return makeJsonResponse({});
      })
    );

    let view = renderInWorkspace(<DashboardPage />, 'ADMIN');
    expect(await screen.findByText(/executive overview/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<DashboardPage />, 'PROJECT_MANAGER');
    expect(await screen.findByText(/project manager portal/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<DashboardPage />, 'TEAM_LEAD');
    expect(await screen.findByText(/team lead portal/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<DashboardPage />, 'MEMBER');
    expect(await screen.findByText(/my workspace/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<ProjectsPage />, 'ADMIN');
    expect(await screen.findByText('ProjectFlow Core')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<TasksHubPage />, 'TEAM_LEAD');
    expect(await screen.findByRole('heading', { name: 'Team Tasks' })).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<TaskReviewsPage />, 'TEAM_LEAD');
    expect(await screen.findByText(/submissions awaiting review \(1\)/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<MySchedulePage />, 'MEMBER');
    expect(await screen.findByText(/my schedule & announcements/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<EmployeesPage />, 'ADMIN');
    expect(await screen.findByText('Employee Directory')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<TeamsPage />, 'ADMIN');
    expect(await screen.findByText('Platform')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<ReportsPage />, 'ADMIN');
    expect(await screen.findByText(/reports & analytics/i)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: /employee performance/i }));
    expect(await screen.findByText('Engineering Lead')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<AnnouncementsPage />, 'ADMIN');
    expect(await screen.findByText('Sprint Kickoff')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<WorkspaceSettingsPage />, 'ADMIN');
    expect(await screen.findByText(/role & workflow governance/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<ProfileSettingsPage />, 'ADMIN');
    expect(await screen.findByText(/my profile & preferences/i)).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<NotFoundPage />);
    expect(screen.getByText('404')).toBeInTheDocument();
    view.unmount();

    view = renderInWorkspace(<ForbiddenPage />);
    expect(screen.getByText('403')).toBeInTheDocument();
    view.unmount();
  });

  it('resolves per-project roles independently on ProjectsPage and BoardPage for EMPLOYEE accounts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') {
          return makeJsonResponse({
            user: { _id: 'u2', name: 'Meera Nair', email: 'pm@projectflow.dev', avatarColor: '#0EA5E9' },
            workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'EMPLOYEE' }],
          });
        }
        if (url === '/api/workspaces/ws1/projects/p2') {
          return makeJsonResponse({
            project: {
              _id: 'p2',
              key: 'SEC',
              name: 'Security Portal',
              clientName: 'ProjectFlow Security',
              status: 'ACTIVE',
              health: 'ON_TRACK',
              priority: 'MEDIUM',
              progress: 25,
              myProjectRole: 'MEMBER',
              teamIds: [],
            },
            milestones: [],
            attachments: [],
            announcements: [],
            activities: [],
          });
        }
        if (url.startsWith('/api/workspaces/ws1/projects/p2/tasks')) {
          return makeJsonResponse({ data: [], meta: { total: 0 } });
        }
        if (url.includes('/projects')) {
          return makeJsonResponse({
            data: [
              {
                _id: 'p1',
                key: 'PF',
                name: 'ProjectFlow Core',
                clientName: 'ProjectFlow Cloud',
                status: 'ACTIVE',
                health: 'ON_TRACK',
                priority: 'HIGH',
                progress: 50,
                myProjectRole: 'PROJECT_MANAGER',
                taskCounts: { total: 4, COMPLETED: 2 },
              },
              {
                _id: 'p2',
                key: 'SEC',
                name: 'Security Portal',
                clientName: 'ProjectFlow Security',
                status: 'ACTIVE',
                health: 'ON_TRACK',
                priority: 'MEDIUM',
                progress: 25,
                myProjectRole: 'MEMBER',
                taskCounts: { total: 2, COMPLETED: 0 },
              },
            ],
          });
        }
        return makeJsonResponse({});
      })
    );

    const view = renderInWorkspace(<ProjectsPage />, 'PROJECT_MANAGER', {
      workspaceRole: 'EMPLOYEE',
    });
    expect(await screen.findByText('ProjectFlow Core')).toBeInTheDocument();
    expect(screen.getByText('Security Portal')).toBeInTheDocument();
    expect(screen.getByText('Project Manager')).toBeInTheDocument();
    expect(screen.getByText('Team Member')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit projectflow core/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit security portal/i })).not.toBeInTheDocument();
    view.unmount();

    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/w/projectflow/projects/p2/board']}>
              <Routes>
                <Route
                  path="/w/:slug/projects/:projectId/board"
                  element={
                    <WorkspaceContext.Provider
                      value={{
                        ...baseWorkspaceValue,
                        workspaceRole: 'EMPLOYEE',
                        currentUserRole: 'PROJECT_MANAGER',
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

    expect(await screen.findByText('Security Portal')).toBeInTheDocument();
    expect(screen.getByText('Team Member')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+?\s*new task/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
  });

  it('toggles and persists dark/light theme across LoginPage, OnboardingPage, ProfileSettingsPage, AppShell, and standalone NotFoundPage', async () => {
    const store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    });

    let authed = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url.includes('/api/auth/me')) {
          if (!authed) {
            return makeJsonResponse({ error: { code: 'UNAUTHORIZED' } }, 401);
          }
          return makeJsonResponse({
            user: {
              _id: 'u1',
              name: 'Bilal Chisti',
              email: 'admin@projectflow.dev',
              role: 'ADMIN',
              avatarColor: '#1E40AF',
            },
            workspaces: [baseWorkspaceValue.workspace],
          });
        }
        return makeJsonResponse({});
      })
    );

    const user = userEvent.setup();
    const queryClient = createTestQueryClient();

    // 1. LoginPage starts light and toggles to persisted dark theme
    const loginView = render(
      <ThemeProvider>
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
      </ThemeProvider>
    );

    const loginSwitch = await screen.findByRole('switch', { name: /switch to dark theme/i });
    expect(loginSwitch).toHaveAttribute('aria-checked', 'false');
    await user.click(loginSwitch);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('switch', { name: /switch to light theme/i })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    loginView.unmount();

    authed = true;
    const authedQueryClient = createTestQueryClient();

    // 2. Persisted dark theme carries into OnboardingPage and can switch back to light
    const onboardingView = render(
      <ThemeProvider>
        <QueryClientProvider client={authedQueryClient}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/onboarding']}>
                <OnboardingPage />
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );
    const onboardingSwitch = await screen.findByRole('switch', {
      name: /switch to light theme/i,
    });
    expect(onboardingSwitch).toHaveAttribute('aria-checked', 'true');
    onboardingView.unmount();

    // 3. AppShell workspace header exposes theme switch across workspace routes
    const shellView = render(
      <ThemeProvider>
        <QueryClientProvider client={authedQueryClient}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/w/projectflow/dashboard']}>
                <WorkspaceContext.Provider value={baseWorkspaceValue}>
                  <Routes>
                    <Route path="/w/:slug/*" element={<AppShell />} />
                  </Routes>
                </WorkspaceContext.Provider>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );
    const shellSwitch = await screen.findByRole('switch', { name: /switch to light theme/i });
    expect(shellSwitch).toHaveAttribute('aria-checked', 'true');
    shellView.unmount();

    // 4. ProfileSettingsPage renders synced header + appearance switches and flips back to light
    const profileView = render(
      <ThemeProvider>
        <QueryClientProvider client={authedQueryClient}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/settings/profile']}>
                <ProfileSettingsPage />
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );
    const profileSwitches = await screen.findAllByRole('switch', {
      name: /switch to light theme/i,
    });
    expect(profileSwitches.length).toBeGreaterThanOrEqual(2);
    await user.click(profileSwitches[0]);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    profileView.unmount();

    // 5. Standalone NotFoundPage also renders the theme toggle
    const statusView = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/missing']}>
          <NotFoundPage />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(
      screen.getByRole('switch', { name: /switch to dark theme/i })
    ).toHaveAttribute('aria-checked', 'false');
    statusView.unmount();
  });

  it('enforces critique fixes across EmployeesPage, TaskDrawer, WorkspaceSettingsPage, OnboardingPage, AppShell, and formatters', async () => {
    // 1. formatters: today's date-only deadline stays Due Today without duplicating as Overdue
    const now = new Date();
    const todayDateOnly = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00.000Z`;
    expect(isDueToday(todayDateOnly, 'TODO')).toBe(true);
    expect(isOverdue(todayDateOnly, 'TODO')).toBe(false);

    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url === '/api/auth/me') {
        return makeJsonResponse({
          user: { _id: 'u1', name: 'Bilal Chisti', email: 'admin@projectflow.dev', avatarColor: '#1E40AF' },
          workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
        });
      }
      if (url.includes('/members') && (!init.method || init.method === 'GET')) {
        return makeJsonResponse({
          members: [
            ...baseWorkspaceValue.members,
            {
              _id: 'm2',
              userId: 'u2',
              role: 'EMPLOYEE',
              department: 'Engineering',
              isActive: true,
              projectAssignments: [],
              user: { _id: 'u2', name: 'Priya Nair', email: 'priya@projectflow.dev', avatarColor: '#10B981' },
            },
          ],
        });
      }
      if (url.includes('/reset-password') && init.method === 'POST') {
        return makeJsonResponse({
          member: {
            _id: 'm2',
            role: 'EMPLOYEE',
            user: { _id: 'u2', name: 'Priya Nair', email: 'priya@projectflow.dev' },
          },
          temporaryPassword: 'ResetPass42!',
        });
      }
      if (url === '/api/send-credentials' && init.method === 'POST') {
        return makeJsonResponse({
          sent: false,
          mode: 'preview',
          reason: 'SMTP is not configured on this Vercel deployment',
        });
      }
      if (url.includes('/tasks/t1') && (!init.method || init.method === 'GET')) {
        return makeJsonResponse({
          task: {
            _id: 't1',
            taskKey: 'PF-7',
            title: 'Verify review validation',
            description: 'Ensure notes are required',
            status: 'IN_REVIEW',
            priority: 'HIGH',
            progress: 80,
          },
          comments: [],
          activities: [],
          subtasks: [],
          attachments: [],
        });
      }
      return makeJsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();

    // 2. EmployeesPage: Reset Temporary Password + locked credentials modal does not dismiss on Escape
    const empView = renderInWorkspace(<EmployeesPage />, 'ADMIN');
    const [resetBtn] = await screen.findAllByRole('button', {
      name: /reset temporary password for priya nair/i,
    });
    await user.click(resetBtn);
    await user.click(await screen.findByRole('button', { name: /generate new password/i }));
    expect(await screen.findByText('Temporary Password Reset')).toBeInTheDocument();
    expect(screen.getByText('ResetPass42!')).toBeInTheDocument();
    expect(screen.getByText(/smtp is not configured on this vercel deployment/i)).toBeInTheDocument();
    const resetMailCall = fetchMock.mock.calls.find(([url]) => url === '/api/send-credentials');
    expect(JSON.parse(resetMailCall[1].body)).toMatchObject({
      workspaceId: 'ws1',
      to: 'priya@projectflow.dev',
      temporaryPassword: 'ResetPass42!',
      isReset: true,
    });
    await user.keyboard('{Escape}');
    expect(screen.getByText('ResetPass42!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /done — i saved credentials/i }));
    expect(screen.queryByText('ResetPass42!')).not.toBeInTheDocument();
    empView.unmount();

    // 3. WorkspaceSettingsPage: non-Admins see ForbiddenPage (403) rather than disabled inputs
    const settingsView = renderInWorkspace(<WorkspaceSettingsPage />, 'MEMBER', {
      workspaceRole: 'EMPLOYEE',
    });
    expect(await screen.findByText('Access restricted')).toBeInTheDocument();
    settingsView.unmount();

    // 4. TaskDrawer: locks Status dropdown in review gate & validates Send Back notes >= 3 chars
    const drawerView = renderInWorkspace(
      <TaskDrawer
        taskId="t1"
        onClose={vi.fn()}
        workspaceId="ws1"
        projectId="p1"
        members={baseWorkspaceValue.members}
        currentUserRole="TEAM_LEAD"
      />,
      'TEAM_LEAD'
    );
    expect(await screen.findByText('Submitted for Review')).toBeInTheDocument();
    expect(screen.getByLabelText(/^status$/i)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /request changes/i }));
    await user.click(screen.getByRole('button', { name: /send back/i }));
    expect(
      await screen.findByText(/at least 3 characters explaining required changes/i)
    ).toBeInTheDocument();
    drawerView.unmount();

    // 5. OnboardingPage: normalizes slug input to lowercase immediately
    const onboardView = renderInWorkspace(<OnboardingPage />, 'ADMIN');
    const slugInput = await screen.findByLabelText(/url slug/i);
    await user.type(slugInput, 'MyOrg');
    expect(slugInput).toHaveValue('myorg');
    onboardView.unmount();

    // 6. AppShell: displays effective Team Lead portal role badge and Announcements link
    const shellView = renderInWorkspace(<AppShell />, 'TEAM_LEAD', {
      workspaceRole: 'EMPLOYEE',
    });
    expect(await screen.findByText('Announcements')).toBeInTheDocument();
    expect(screen.queryByText(/^employee$/i)).not.toBeInTheDocument();
    shellView.unmount();
  });

  it('eliminates duplicate Completed, Archived-health, Board role, and Milestone status badges across the UI', async () => {
    const completedProject = {
      _id: 'p-done',
      key: 'PF',
      name: 'ProjectFlow Web App',
      status: 'COMPLETED',
      health: 'COMPLETED',
      priority: 'HIGH',
      progress: 100,
      manager: { name: 'Meera Nair' },
      managerId: { name: 'Meera Nair' },
      totalTasks: 4,
      completedTasks: 4,
      overdueTasks: 0,
      taskCounts: { total: 4, COMPLETED: 4 },
    };
    const archivedProject = {
      _id: 'p-arch',
      key: 'ARC',
      name: 'Legacy Portal',
      status: 'ARCHIVED',
      health: 'ON_TRACK',
      priority: 'LOW',
      progress: 100,
      manager: { name: 'Meera Nair' },
      managerId: { name: 'Meera Nair' },
      totalTasks: 2,
      completedTasks: 2,
      overdueTasks: 0,
      taskCounts: { total: 2, COMPLETED: 2 },
    };
    const activeRiskProject = {
      _id: 'p-risk',
      key: 'API',
      name: 'Core API',
      status: 'ACTIVE',
      health: 'AT_RISK',
      priority: 'URGENT',
      progress: 40,
      manager: { name: 'Meera Nair' },
      managerId: { name: 'Meera Nair' },
      totalTasks: 5,
      completedTasks: 2,
      overdueTasks: 1,
      taskCounts: { total: 5, COMPLETED: 2 },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') {
          return makeJsonResponse({
            user: { _id: 'u1', name: 'Bilal Chisti', email: 'admin@projectflow.dev', avatarColor: '#4F46E5' },
            workspaces: [{ _id: 'ws1', name: 'ProjectFlow', slug: 'projectflow', role: 'ADMIN' }],
          });
        }
        if (url.includes('/dashboard')) {
          return makeJsonResponse({
            summary: {
              totalProjects: 3,
              activeProjects: 1,
              completedProjects: 1,
              delayedProjects: 0,
              onHoldProjects: 0,
              totalTasks: 11,
              pendingTasks: 3,
              completedTasks: 8,
              overdueCount: 1,
              donePercentage: 73,
            },
            statusCounts: { COMPLETED: 8, IN_PROGRESS: 3 },
            employeeStats: { totalEmployees: 5, activeEmployees: 5, admins: 1, employees: 4, assignedEmployees: 4, unassignedEmployees: 1 },
            projectProgress: [completedProject, archivedProject, activeRiskProject],
            teamProductivity: [],
            attentionProjects: [],
            upcomingProjectDeadlines: [],
            recentActivity: [],
            teamWorkload: [],
            milestoneSummary: { total: 0, completed: 0, overdue: 0, upcoming: [] },
          });
        }
        if (url === '/api/workspaces/ws1/projects/p-done') {
          return makeJsonResponse({
            project: completedProject,
            milestones: [],
            attachments: [],
            announcements: [],
            activities: [],
          });
        }
        if (url.startsWith('/api/workspaces/ws1/projects/p-done/tasks')) {
          return makeJsonResponse({ data: [], meta: { total: 0 } });
        }
        if (url.includes('/projects')) {
          return makeJsonResponse({ data: [completedProject, archivedProject, activeRiskProject] });
        }
        if (url.includes('/reports')) {
          return makeJsonResponse({
            projectStatusSummary: { total: 3 },
            delayedProjects: [],
            taskCompletionSummary: { total: 11, completed: 8, overdue: 1 },
            projectPerformance: [
              { projectId: 'p-done', key: 'PF', name: 'ProjectFlow Web App', manager: 'Meera Nair', status: 'COMPLETED', health: 'COMPLETED', completedTasks: 4, totalTasks: 4, overdueTasks: 0, progress: 100 },
              { projectId: 'p-arch', key: 'ARC', name: 'Legacy Portal', manager: 'Meera Nair', status: 'ARCHIVED', health: 'ON_TRACK', completedTasks: 2, totalTasks: 2, overdueTasks: 0, progress: 100 },
              { projectId: 'p-risk', key: 'API', name: 'Core API', manager: 'Meera Nair', status: 'ACTIVE', health: 'AT_RISK', completedTasks: 2, totalTasks: 5, overdueTasks: 1, progress: 40 },
            ],
            teamProductivity: [],
            employeePerformance: [],
            overdueTasks: [],
            milestoneSummary: [],
          });
        }
        if (url.includes('/milestones')) {
          return makeJsonResponse({
            milestones: [
              {
                _id: 'ms1',
                title: 'Beta Signoff',
                status: 'IN_PROGRESS',
                dueDate: new Date(Date.now() + 86400000 * 5).toISOString(),
                projectId: { _id: 'p1', key: 'PF', name: 'ProjectFlow Web App' },
              },
            ],
          });
        }
        return makeJsonResponse({});
      })
    );

    // 1. AdminDashboard & PMDashboard: Completed appears once on the project row (not twice), Archived omits On Track, Active+At Risk both show
    for (const role of ['ADMIN', 'PROJECT_MANAGER']) {
      const dashView = renderInWorkspace(<DashboardPage />, role);
      const completedRow = (await screen.findByText('ProjectFlow Web App')).closest('a');
      expect(within(completedRow).getAllByText('Completed')).toHaveLength(1);
      expect(screen.queryByText('On Track')).not.toBeInTheDocument();
      expect(screen.getByText('Active')).toBeInTheDocument();
      expect(screen.getByText('At Risk')).toBeInTheDocument();
      dashView.unmount();
    }

    // 2. ProjectsPage: Completed appears once (outside filter select), Archived omits On Track
    const projView = renderInWorkspace(<ProjectsPage />, 'ADMIN');
    expect(await screen.findByText('ProjectFlow Web App')).toBeInTheDocument();
    const completedSpansProj = screen
      .getAllByText('Completed')
      .filter((el) => el.tagName === 'SPAN');
    expect(completedSpansProj).toHaveLength(1);
    expect(screen.queryByText('On Track')).not.toBeInTheDocument();
    expect(screen.getByText('At Risk')).toBeInTheDocument();
    projView.unmount();

    // 3. ReportsPage: Completed appears once (Health column shows — instead of duplicate Completed), Archived shows —
    const repView = renderInWorkspace(<ReportsPage />, 'ADMIN');
    expect(await screen.findByText('ProjectFlow Web App')).toBeInTheDocument();
    const completedSpansRep = screen
      .getAllByText('Completed')
      .filter((el) => el.tagName === 'SPAN');
    expect(completedSpansRep).toHaveLength(1);
    expect(screen.queryByText('On Track')).not.toBeInTheDocument();
    expect(screen.getByText('At Risk')).toBeInTheDocument();
    repView.unmount();

    // 4. AppShell + BoardPage together: single Completed badge and single Administrator RoleBadge
    const boardShellView = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/w/projectflow/projects/p-done/board']}>
              <Routes>
                <Route
                  path="/w/:slug/*"
                  element={
                    <WorkspaceContext.Provider
                      value={{
                        ...baseWorkspaceValue,
                        projects: [completedProject],
                      }}
                    >
                      <AppShell />
                    </WorkspaceContext.Provider>
                  }
                >
                  <Route path="projects/:projectId/board" element={<BoardPage />} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );
    const boardHeading = await screen.findByRole('heading', { name: 'ProjectFlow Web App' });
    expect(within(boardHeading.parentElement).getAllByText('Completed')).toHaveLength(1);
    expect(screen.getAllByText('Administrator')).toHaveLength(1);
    boardShellView.unmount();

    // 5. MilestonesPage: manager sees status <select> without duplicate MilestoneBadge; member sees MilestoneBadge
    const pmMilestonesView = renderInWorkspace(<MilestonesPage />, 'PROJECT_MANAGER');
    expect(await screen.findByText('Beta Signoff')).toBeInTheDocument();
    expect(screen.getByLabelText('Status for Beta Signoff')).toHaveValue('IN_PROGRESS');
    expect(screen.queryByText('In Progress', { selector: 'span' })).not.toBeInTheDocument();
    pmMilestonesView.unmount();

    const memberMilestonesView = renderInWorkspace(<MilestonesPage />, 'MEMBER', {
      workspaceRole: 'EMPLOYEE',
    });
    expect(await screen.findByText('Beta Signoff')).toBeInTheDocument();
    expect(screen.queryByLabelText('Status for Beta Signoff')).not.toBeInTheDocument();
    expect(screen.getByText('In Progress', { selector: 'span' })).toBeInTheDocument();
    memberMilestonesView.unmount();
  });
});
