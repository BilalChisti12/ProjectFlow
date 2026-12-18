import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../layouts/AppShell.jsx';
import { LoadingSkeleton } from '../components/StateViews.jsx';
import { NotFoundPage } from '../pages/StatusPages.jsx';
import { ProtectedRoute, RootRedirect } from './ProtectedRoute.jsx';
import { WorkspaceProvider } from './WorkspaceContext.jsx';

const ActivityLogsPage = lazy(() =>
  import('../pages/ActivityLogsPage.jsx').then((m) => ({ default: m.ActivityLogsPage }))
);
const AnnouncementsPage = lazy(() =>
  import('../pages/AnnouncementsPage.jsx').then((m) => ({ default: m.AnnouncementsPage }))
);
const BoardPage = lazy(() =>
  import('../pages/BoardPage.jsx').then((m) => ({ default: m.BoardPage }))
);
const DashboardPage = lazy(() =>
  import('../pages/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage }))
);
const EmployeesPage = lazy(() =>
  import('../pages/EmployeesPage.jsx').then((m) => ({ default: m.EmployeesPage }))
);
const LoginPage = lazy(() =>
  import('../pages/LoginPage.jsx').then((m) => ({ default: m.LoginPage }))
);
const SetupPage = lazy(() =>
  import('../pages/SetupPage.jsx').then((m) => ({ default: m.SetupPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('../pages/ForgotPasswordPage.jsx').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('../pages/ResetPasswordPage.jsx').then((m) => ({ default: m.ResetPasswordPage }))
);
const MilestonesPage = lazy(() =>
  import('../pages/MilestonesPage.jsx').then((m) => ({ default: m.MilestonesPage }))
);
const MySchedulePage = lazy(() =>
  import('../pages/MySchedulePage.jsx').then((m) => ({ default: m.MySchedulePage }))
);
const NotificationsPage = lazy(() =>
  import('../pages/NotificationsPage.jsx').then((m) => ({ default: m.NotificationsPage }))
);
const OnboardingPage = lazy(() =>
  import('../pages/OnboardingPage.jsx').then((m) => ({ default: m.OnboardingPage }))
);
const ProfileSettingsPage = lazy(() =>
  import('../pages/ProfileSettingsPage.jsx').then((m) => ({ default: m.ProfileSettingsPage }))
);
const ProjectsPage = lazy(() =>
  import('../pages/ProjectsPage.jsx').then((m) => ({ default: m.ProjectsPage }))
);
const ReportsPage = lazy(() =>
  import('../pages/ReportsPage.jsx').then((m) => ({ default: m.ReportsPage }))
);
const TaskReviewsPage = lazy(() =>
  import('../pages/TaskReviewsPage.jsx').then((m) => ({ default: m.TaskReviewsPage }))
);
const TasksHubPage = lazy(() =>
  import('../pages/TasksHubPage.jsx').then((m) => ({ default: m.TasksHubPage }))
);
const TeamsPage = lazy(() =>
  import('../pages/TeamsPage.jsx').then((m) => ({ default: m.TeamsPage }))
);
const WorkspaceSettingsPage = lazy(() =>
  import('../pages/WorkspaceSettingsPage.jsx').then((m) => ({
    default: m.WorkspaceSettingsPage,
  }))
);

function RouteFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <LoadingSkeleton rows={4} />
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/settings/profile" element={<ProfileSettingsPage />} />

            <Route path="/w/:slug" element={<WorkspaceProvider />}>
              <Route element={<AppShell />}>
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="projects/:projectId" element={<BoardPage />} />
                <Route path="projects/:projectId/board" element={<BoardPage />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="members" element={<Navigate to="../employees" replace />} />
                <Route path="teams" element={<TeamsPage />} />
                <Route path="tasks" element={<TasksHubPage />} />
                <Route path="reviews" element={<TaskReviewsPage />} />
                <Route path="milestones" element={<MilestonesPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="announcements" element={<AnnouncementsPage />} />
                <Route path="activity" element={<ActivityLogsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="schedule" element={<MySchedulePage />} />
                <Route path="settings" element={<WorkspaceSettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
