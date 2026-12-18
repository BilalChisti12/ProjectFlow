import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { useTheme } from '../app/themeContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/Input.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { useToast } from '../components/ToastContext.js';
import { AVATAR_COLORS } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import {
  changePasswordSchema,
  profileSchema,
  zodErrorsToFieldMap,
} from '../validators/schemas.js';

const NOTIFICATION_PREFS = [
  {
    key: 'taskAssigned',
    label: 'New task assignments',
    description: 'Get notified when a task or subtask is assigned to you.',
  },
  {
    key: 'taskReviewed',
    label: 'Task review submissions and decisions',
    description: 'Updates when work enters In Review, is approved, or needs changes.',
  },
  {
    key: 'deadlineReminder',
    label: 'Upcoming (24h) and overdue deadlines',
    description: 'Alerts for tasks approaching due dates or marked overdue.',
  },
  {
    key: 'comments',
    label: 'Task comments and replies',
    description: 'Notifications when teammates comment or reply on your tasks.',
  },
  {
    key: 'announcements',
    label: 'Project and workspace announcements',
    description: 'Leadership broadcasts scoped to your workspace, projects, or teams.',
  },
];

export function ProfileSettingsPage() {
  const { user, workspaces, refreshAuth } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const [profileForm, setProfileForm] = useState({
    name: '',
    jobTitle: '',
    department: '',
    avatarColor: AVATAR_COLORS[0],
  });
  const [profileErrors, setProfileErrors] = useState({});

  const [prefs, setPrefs] = useState({
    taskAssigned: true,
    taskReviewed: true,
    deadlineReminder: true,
    comments: true,
    announcements: true,
  });

  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
  });
  const [pwErrors, setPwErrors] = useState({});
  const [pwServerError, setPwServerError] = useState('');

  const rawReturn = searchParams.get('returnTo') || location.state?.from || '';
  const safeReturnPath =
    typeof rawReturn === 'string' && rawReturn.startsWith('/w/') ? rawReturn : '';
  const returnSlug = safeReturnPath.match(/^\/w\/([^/?#]+)/)?.[1] || '';
  const activeWorkspace =
    workspaces.find((ws) => ws.slug === returnSlug) || workspaces[0];
  const activeWsId = activeWorkspace?._id;
  const backPath =
    safeReturnPath || (activeWorkspace ? `/w/${activeWorkspace.slug}/dashboard` : '/');

  const personalStatsQuery = useQuery({
    queryKey: ['profile-stats', activeWsId],
    queryFn: () => api.get(`/workspaces/${activeWsId}/dashboard`),
    enabled: Boolean(activeWsId && !user?.mustChangePassword),
  });

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      name: user.name || '',
      jobTitle: user.jobTitle || '',
      department: user.department || '',
      avatarColor: user.avatarColor || AVATAR_COLORS[0],
    });
    if (user.notificationPreferences) {
      setPrefs({
        taskAssigned: user.notificationPreferences.taskAssigned !== false,
        taskReviewed: user.notificationPreferences.taskReviewed !== false,
        deadlineReminder: user.notificationPreferences.deadlineReminder !== false,
        comments: user.notificationPreferences.comments !== false,
        announcements: user.notificationPreferences.announcements !== false,
      });
    }
  }, [user]);

  const profileMutation = useMutation({
    mutationFn: (payload) => api.patch('/auth/me', payload),
    onSuccess: async () => {
      await refreshAuth();
      showToast('Profile & preferences saved');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const passwordMutation = useMutation({
    mutationFn: (payload) => api.post('/auth/change-password', payload),
    onSuccess: async () => {
      await refreshAuth();
      setPwForm({ currentPassword: '', newPassword: '' });
      setPwServerError('');
      showToast('Password updated across sessions');
    },
    onError: (err) => setPwServerError(getErrorMessage(err)),
  });

  const handleProfileSubmit = (e) => {
    e.preventDefault();
    setProfileErrors({});
    const parsed = profileSchema.safeParse(profileForm);
    if (!parsed.success) {
      setProfileErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }
    profileMutation.mutate({ ...parsed.data, notificationPreferences: prefs });
  };

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    setPwErrors({});
    setPwServerError('');
    const parsed = changePasswordSchema.safeParse(pwForm);
    if (!parsed.success) {
      setPwErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }
    passwordMutation.mutate(parsed.data);
  };

  const summary = personalStatsQuery.data?.summary || personalStatsQuery.data?.personalStats;

  const mustChangePassword = Boolean(user?.mustChangePassword);

  const passwordSection = (
    <section
      id="password"
      className={`rounded-lg border p-6 ${
        mustChangePassword
          ? 'border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20'
          : 'border-line bg-surface'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15.5px] font-semibold text-ink">
            {mustChangePassword ? 'First Sign-In: Set Your New Password' : 'Change Password'}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            {mustChangePassword
              ? 'You are signed in with a temporary password. Set a personal password now before continuing.'
              : 'Changing your password invalidates older sessions on other devices.'}
          </p>
        </div>
        {mustChangePassword && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11.5px] font-medium text-amber-950 dark:bg-amber-950/70 dark:text-amber-200">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Required
          </span>
        )}
      </div>

      <form onSubmit={handlePasswordSubmit} noValidate className="mt-5 space-y-4">
        {pwServerError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-[#991B1B] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {pwServerError}
          </div>
        )}

        <Input
          id="current-password"
          type="password"
          label="Current password"
          autoComplete="current-password"
          value={pwForm.currentPassword}
          onChange={(e) => {
            setPwForm((p) => ({ ...p, currentPassword: e.target.value }));
            if (pwErrors.currentPassword) {
              setPwErrors((p) => ({ ...p, currentPassword: undefined }));
            }
          }}
          error={pwErrors.currentPassword}
        />

        <Input
          id="new-password"
          type="password"
          label="New password"
          autoComplete="new-password"
          hint="8+ characters with at least one letter and one number."
          value={pwForm.newPassword}
          onChange={(e) => {
            setPwForm((p) => ({ ...p, newPassword: e.target.value }));
            if (pwErrors.newPassword) {
              setPwErrors((p) => ({ ...p, newPassword: undefined }));
            }
          }}
          error={pwErrors.newPassword}
        />

        <div className="flex justify-end border-t border-line pt-4">
          <Button type="submit" loading={passwordMutation.isPending}>
            Update password
          </Button>
        </div>
      </form>
    </section>
  );

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur-xs">
        <div className="mx-auto flex h-12 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to workspace
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
            <span className="hidden text-[12.5px] font-medium text-ink-2 sm:inline">
              {user?.email}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader
          title="My Profile & Preferences"
          description="Update personal information, appearance, notification settings, and password."
        />

        {mustChangePassword && passwordSection}

        {personalStatsQuery.isLoading && activeWsId ? (
          <div className="h-20 animate-pulse motion-reduce:animate-none rounded-lg border border-line bg-surface" />
        ) : summary ? (
          <MetricRail
            items={[
              { label: 'Workspaces', value: workspaces.length },
              { label: 'Tasks in Scope', value: summary.totalTasks ?? 0 },
              {
                label: 'Completed',
                value: summary.completedTasks ?? 0,
                valueClassName: 'text-success-ink',
              },
              {
                label: 'Completion',
                value: `${summary.donePercentage ?? summary.completionRate ?? 0}%`,
                valueClassName: 'text-accent',
              },
            ]}
          />
        ) : null}

        {/* Profile & Notification Preferences */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <div className="mb-5 flex items-center justify-between gap-3.5 border-b border-line pb-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <Avatar
                name={profileForm.name || user?.name}
                color={profileForm.avatarColor}
                size="lg"
              />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-ink">
                  {profileForm.name || user?.name}
                </div>
                <div className="truncate text-[13px] text-ink-muted">{user?.email}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[12.5px] text-ink-muted">
              <span className="hidden sm:inline">
                {theme === 'dark' ? 'Dark theme' : 'Light theme'}
              </span>
              <ThemeToggle />
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} noValidate className="space-y-5">
            <div className="space-y-4">
              <Input
                id="profile-name"
                label="Full name"
                autoComplete="name"
                value={profileForm.name}
                onChange={(e) => {
                  setProfileForm((p) => ({ ...p, name: e.target.value }));
                  if (profileErrors.name) setProfileErrors((p) => ({ ...p, name: undefined }));
                }}
                error={profileErrors.name}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="profile-job"
                  label="Job title"
                  placeholder="Backend Engineer"
                  value={profileForm.jobTitle}
                  onChange={(e) => {
                    setProfileForm((p) => ({ ...p, jobTitle: e.target.value }));
                    if (profileErrors.jobTitle) {
                      setProfileErrors((p) => ({ ...p, jobTitle: undefined }));
                    }
                  }}
                  error={profileErrors.jobTitle}
                />
                <Input
                  id="profile-dept"
                  label="Department"
                  placeholder="Engineering"
                  value={profileForm.department}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, department: e.target.value }))
                  }
                />
              </div>

              <div>
                <div className="mb-2 text-[13px] font-medium text-ink">
                  Avatar accent color
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {AVATAR_COLORS.map((color) => {
                    const selected = profileForm.avatarColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Select color ${color}`}
                        aria-pressed={selected}
                        onClick={() =>
                          setProfileForm((p) => ({ ...p, avatarColor: color }))
                        }
                        style={{ backgroundColor: color }}
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform ${
                          selected
                            ? 'scale-105 ring-2 ring-ink ring-offset-2 ring-offset-surface'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        {selected && <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-5">
              <h2 className="text-[14px] font-semibold text-ink">
                Notification Preferences
              </h2>
              <div className="divide-y divide-line border-t border-line">
                {NOTIFICATION_PREFS.map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start justify-between gap-4 py-3"
                  >
                    <div>
                      <div className="text-[13px] font-medium text-ink">
                        {item.label}
                      </div>
                      <div className="text-[12px] text-ink-muted">{item.description}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs[item.key]}
                      onChange={(e) =>
                        setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))
                      }
                      className="mt-1 h-4 w-4 shrink-0 rounded border-line-strong accent-accent-btn"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end border-t border-line pt-4">
              <Button type="submit" loading={profileMutation.isPending}>
                Save profile & preferences
              </Button>
            </div>
          </form>
        </section>

        {!mustChangePassword && passwordSection}
      </main>
    </div>
  );
}
