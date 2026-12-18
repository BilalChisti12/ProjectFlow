import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardCheck,
  Flag,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Plus,
  Settings,
  User,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/Badge.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { focusFirstInteractive, handleFocusTrapKeyDown } from '../lib/a11y.js';
import { api } from '../lib/apiClient.js';
import { formatRelativeTime } from '../lib/formatters.js';
import { getEffectiveProjectRole } from '../lib/permissions.js';

function getRoleNavGroups(role, base) {
  switch (role) {
    case 'ADMIN':
      return [
        {
          heading: 'Work',
          items: [
            { to: `${base}/dashboard`, label: 'Dashboard', icon: LayoutDashboard },
            { to: `${base}/projects`, label: 'Projects', icon: FolderKanban },
            { to: `${base}/tasks`, label: 'Tasks', icon: CheckSquare },
            { to: `${base}/announcements`, label: 'Announcements', icon: Megaphone },
            { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
          ],
        },
        {
          heading: 'Governance',
          items: [
            { to: `${base}/employees`, label: 'Employees', icon: Users },
            { to: `${base}/teams`, label: 'Teams', icon: UsersRound },
            { to: `${base}/reports`, label: 'Reports', icon: BarChart3 },
            { to: `${base}/activity`, label: 'Activity Logs', icon: Activity },
            { to: `${base}/settings`, label: 'Settings', icon: Settings },
          ],
        },
      ];
    case 'PROJECT_MANAGER':
      return [
        {
          heading: 'Delivery',
          items: [
            { to: `${base}/dashboard`, label: 'Dashboard', icon: LayoutDashboard },
            { to: `${base}/projects`, label: 'My Projects', icon: FolderKanban },
            { to: `${base}/tasks`, label: 'Tasks', icon: CheckSquare },
            { to: `${base}/reviews`, label: 'Task Reviews', icon: ClipboardCheck },
            { to: `${base}/milestones`, label: 'Milestones', icon: Flag },
          ],
        },
        {
          heading: 'Coordination',
          items: [
            { to: `${base}/teams`, label: 'Teams', icon: UsersRound },
            { to: `${base}/reports`, label: 'Reports', icon: BarChart3 },
            { to: `${base}/announcements`, label: 'Announcements', icon: Megaphone },
            { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
          ],
        },
      ];
    case 'TEAM_LEAD':
      return [
        {
          heading: 'Team Execution',
          items: [
            { to: `${base}/dashboard`, label: 'Dashboard', icon: LayoutDashboard },
            { to: `${base}/projects`, label: 'My Projects', icon: FolderKanban },
            { to: `${base}/teams`, label: 'My Teams', icon: UsersRound },
            { to: `${base}/tasks`, label: 'Team Tasks', icon: CheckSquare },
            { to: `${base}/reviews`, label: 'Task Reviews', icon: ClipboardCheck },
          ],
        },
        {
          heading: 'Updates & Insights',
          items: [
            { to: `${base}/reports`, label: 'Team Performance', icon: BarChart3 },
            { to: `${base}/announcements`, label: 'Announcements', icon: Megaphone },
            { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
          ],
        },
      ];
    default:
      return [
        {
          heading: 'My Work',
          items: [
            { to: `${base}/dashboard`, label: 'Dashboard', icon: LayoutDashboard },
            { to: `${base}/projects`, label: 'My Projects', icon: FolderKanban },
            { to: `${base}/tasks`, label: 'My Tasks', icon: CheckSquare },
            { to: `${base}/schedule`, label: 'My Schedule', icon: CalendarDays },
          ],
        },
        {
          heading: 'Updates',
          items: [
            { to: `${base}/announcements`, label: 'Announcements', icon: Megaphone },
            { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
            { to: '/settings/profile', label: 'My Profile', icon: User },
          ],
        },
      ];
  }
}

function resolveSectionLabel(pathname, navItems, projects) {
  const boardMatch = pathname.match(/\/projects\/([^/]+)(?:\/board)?$/);
  if (boardMatch) {
    const project = projects.find((p) => p._id === boardMatch[1]);
    return project ? `${project.key} · ${project.name}` : 'Project Board';
  }

  const matched = navItems.find((item) => pathname.startsWith(item.to));
  if (matched) return matched.label;

  const fallbackMap = [
    ['/tasks', 'Tasks'],
    ['/reviews', 'Task Reviews'],
    ['/milestones', 'Milestones'],
    ['/announcements', 'Announcements'],
    ['/reports', 'Reports'],
    ['/activity', 'Activity Logs'],
    ['/notifications', 'Notifications'],
    ['/schedule', 'My Schedule'],
    ['/employees', 'Employees'],
    ['/teams', 'Teams'],
    ['/settings', 'Settings'],
  ];
  const found = fallbackMap.find(([suffix]) => pathname.includes(suffix));
  return found ? found[1] : 'Overview';
}

export function AppShell() {
  const { user, workspaces, logout } = useAuth();
  const {
    workspace,
    workspaceId,
    workspaceRole,
    currentUserRole,
    projects,
    notifications,
    unreadNotifications,
  } = useWorkspace();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [projectsExpanded, setProjectsExpanded] = useState(true);

  const wsRef = useRef(null);
  const mobileWsRef = useRef(null);
  const mobileDrawerRef = useRef(null);
  const mobileMenuTriggerRef = useRef(null);
  const notifRef = useRef(null);
  const helpRef = useRef(null);
  const userMenuRef = useRef(null);

  const base = `/w/${workspace.slug}`;
  const navGroups = useMemo(() => getRoleNavGroups(currentUserRole, base), [currentUserRole, base]);
  const navItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const activeProjects = projects.filter((p) => p.status !== 'ARCHIVED').slice(0, 7);
  const currentReturnPath = `${location.pathname}${location.search}`;
  const profilePath = `/settings/profile?returnTo=${encodeURIComponent(currentReturnPath)}`;

  const activeBoardMatch = location.pathname.match(/\/projects\/([^/]+)(?:\/board)?$/);
  const activeBoardProject = activeBoardMatch
    ? projects.find((p) => p._id === activeBoardMatch[1])
    : null;
  const headerRole = activeBoardProject
    ? getEffectiveProjectRole(activeBoardProject, currentUserRole, workspaceRole)
    : currentUserRole || workspaceRole || 'EMPLOYEE';

  useEffect(() => {
    setMobileMenuOpen(false);
    setWsDropdownOpen(false);
    setUserMenuOpen(false);
    setNotifOpen(false);
    setHelpOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handlePointerDown = (e) => {
      const inDesktopWs = wsRef.current && wsRef.current.contains(e.target);
      const inMobileWs = mobileWsRef.current && mobileWsRef.current.contains(e.target);
      if (!inDesktopWs && !inMobileWs) {
        setWsDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (helpRef.current && !helpRef.current.contains(e.target)) {
        setHelpOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setWsDropdownOpen(false);
        setNotifOpen(false);
        setHelpOpen(false);
        setUserMenuOpen(false);
        setMobileMenuOpen(false);
        return;
      }

      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) &&
        !document.activeElement?.isContentEditable
      ) {
        const searchEl = document.querySelector('main input[type="search"]');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const prevFocus = document.activeElement;
    const triggerEl = mobileMenuTriggerRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      focusFirstInteractive(mobileDrawerRef.current);
    });

    const trapHandler = (e) => {
      handleFocusTrapKeyDown(e, mobileDrawerRef.current);
    };
    window.addEventListener('keydown', trapHandler);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', trapHandler);
      document.body.style.overflow = prevOverflow;
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      } else {
        triggerEl?.focus?.();
      }
    };
  }, [mobileMenuOpen]);

  const markReadMutation = useMutation({
    mutationFn: (notificationId) =>
      api.patch(`/workspaces/${workspaceId}/notifications/${notificationId}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${workspaceId}/notifications/read-all`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'notifications'] });
    },
  });

  const currentSection = resolveSectionLabel(location.pathname, navItems, projects);

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const renderSidebarBody = (isMobile = false) => (
    <div className="flex h-full flex-col border-r border-line bg-rail">
      {isMobile && (
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-btn text-[11px] font-bold text-white">
              PF
            </span>
            <span className="text-[14px] font-semibold text-ink">ProjectFlow</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-2 text-ink-subtle hover:bg-hover hover:text-ink"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div ref={isMobile ? mobileWsRef : wsRef} className="relative border-b border-line px-3 py-2.5">
        <button
          type="button"
          onClick={() => setWsDropdownOpen((v) => !v)}
          aria-expanded={wsDropdownOpen}
          aria-haspopup="menu"
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-btn text-[11px] font-bold text-white">
              {workspace.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div
                title={workspace.name}
                className="truncate text-[13.5px] font-semibold text-ink"
              >
                {workspace.name}
              </div>
              <div
                title={`/${workspace.slug}`}
                className="font-mono-tabular truncate text-[11px] text-ink-subtle"
              >
                /{workspace.slug}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-150 ${
              wsDropdownOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {wsDropdownOpen && (
          <div
            aria-label="Switch workspace"
            className="pf-modal-enter absolute right-3 left-3 z-30 mt-1.5 rounded-lg border border-line bg-surface py-1.5 shadow-[0_14px_30px_-8px_rgba(24,24,22,0.16)] dark:shadow-[0_16px_36px_-8px_rgba(0,0,0,0.55)]"
          >
            <div className="px-3 py-1 text-[11px] font-medium text-ink-muted">
              Workspaces
            </div>
            <div className="max-h-52 overflow-y-auto">
              {workspaces.map((ws) => (
                <button
                  key={ws._id}
                  type="button"
                  onClick={() => {
                    setWsDropdownOpen(false);
                    setMobileMenuOpen(false);
                    navigate(`/w/${ws.slug}/dashboard`);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] text-ink hover:bg-rail focus-visible:bg-rail focus-visible:outline-none"
                >
                  <span title={ws.name} className="truncate">
                    {ws.name}
                  </span>
                  {ws._id === workspace._id && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </button>
              ))}
            </div>
            {workspaces.some((ws) => ws.role === 'ADMIN') && (
              <>
                <div className="my-1 border-t border-line" />
                <button
                  type="button"
                  onClick={() => {
                    setWsDropdownOpen(false);
                    setMobileMenuOpen(false);
                    navigate('/onboarding', { state: { from: currentReturnPath } });
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] font-medium text-accent hover:bg-accent-soft/70 focus-visible:bg-accent-soft/70 focus-visible:outline-none"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Workspace
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <nav className="space-y-4 px-2.5 py-3" aria-label="Portal navigation">
        {navGroups.map((group) => (
          <div key={group.heading} className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wide text-ink-subtle uppercase">
              {group.heading}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isNotif = item.label === 'Notifications';
              const target = item.to === '/settings/profile' ? profilePath : item.to;
              return (
                <NavLink
                  key={item.to}
                  to={target}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13.5px] transition-colors ${
                      isActive
                        ? 'bg-active-nav font-semibold text-ink'
                        : 'font-medium text-ink-2 hover:bg-hover hover:text-ink'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            isActive ? 'text-accent' : 'text-ink-subtle group-hover:text-ink'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isNotif && unreadNotifications > 0 && (
                        <span className="tabular-nums rounded-full bg-accent-btn px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-white">
                          {unreadNotifications > 99 ? '99+' : unreadNotifications}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-1 flex-1 overflow-y-auto px-2.5 pb-4">
        <div className="flex items-center justify-between px-2.5 pb-1.5">
          <button
            type="button"
            onClick={() => setProjectsExpanded((v) => !v)}
            aria-expanded={projectsExpanded}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-subtle hover:text-ink"
          >
            <ChevronDown
              className={`h-3 w-3 transition-transform ${
                projectsExpanded ? '' : '-rotate-90'
              }`}
              aria-hidden="true"
            />
            Projects ({activeProjects.length})
          </button>
          {projects.length > 0 && (
            <Link
              to={`${base}/projects`}
              onClick={() => setMobileMenuOpen(false)}
              className="text-[11.5px] font-medium text-accent hover:text-accent-ink"
            >
              All
            </Link>
          )}
        </div>
        {projectsExpanded &&
          (activeProjects.length === 0 ? (
            <p className="px-2.5 text-[12px] text-ink-subtle">No active projects</p>
          ) : (
            <div className="space-y-0.5">
              {activeProjects.map((project) => (
                <NavLink
                  key={project._id}
                  to={`${base}/projects/${project._id}/board`}
                  onClick={() => setMobileMenuOpen(false)}
                  title={`${project.key} · ${project.name}`}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                      isActive
                        ? 'bg-accent-soft font-medium text-accent-ink'
                        : 'text-ink-2 hover:bg-hover hover:text-ink'
                    }`
                  }
                >
                  <span className="font-mono-tabular w-9 shrink-0 text-[11px] font-medium text-ink-subtle">
                    {project.key}
                  </span>
                  <span className="truncate">{project.name}</span>
                </NavLink>
              ))}
            </div>
          ))}
      </div>

      <div className="border-t border-line p-2.5">
        <Link
          to={profilePath}
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-hover"
        >
          <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
          <div className="min-w-0 flex-1">
            <div title={user?.name} className="truncate text-[12.5px] font-medium text-ink">
              {user?.name}
            </div>
            <div
              title={user?.jobTitle || user?.email}
              className="truncate text-[11px] text-ink-subtle"
            >
              {user?.jobTitle || user?.email}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <aside
        aria-label="Workspace sidebar"
        className="hidden md:sticky md:top-0 md:block md:h-screen md:w-[240px] md:shrink-0"
      >
        {renderSidebarBody(false)}
      </aside>

      {mobileMenuOpen && (
        <div
          className="pf-fade-in fixed inset-0 z-40 flex md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div
            className="fixed inset-0 bg-[#181816]/35 backdrop-blur-[1px] dark:bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            tabIndex={-1}
            className="relative z-50 h-full w-[264px] max-w-[85vw] shadow-xl outline-none"
          >
            {renderSidebarBody(true)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line bg-canvas/95 px-4 backdrop-blur-xs md:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              className="rounded-md p-2 text-ink-2 hover:bg-hover md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-muted"
            >
              <Link
                to={`${base}/dashboard`}
                className="hidden truncate hover:text-ink sm:inline"
              >
                {workspace.name}
              </Link>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span title={currentSection} className="truncate font-medium text-ink">
                {currentSection}
              </span>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!activeBoardProject && (
              <span className="hidden sm:inline-flex">
                <RoleBadge role={headerRole} />
              </span>
            )}

            <ThemeToggle />

            {/* Help & Role/Shortcut Guide */}
            <div ref={helpRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setHelpOpen((v) => !v);
                  setNotifOpen(false);
                  setUserMenuOpen(false);
                }}
                aria-label="Workspace quick guide"
                aria-expanded={helpOpen}
                aria-haspopup="dialog"
                className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              {helpOpen && (
                <div
                  role="dialog"
                  aria-label="Workspace quick guide"
                  className="pf-modal-enter absolute right-0 z-30 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-4 text-[12.5px] shadow-[0_16px_40px_-10px_rgba(24,24,22,0.18)] dark:shadow-[0_18px_48px_-10px_rgba(0,0,0,0.6)]"
                >
                  <div className="font-semibold text-ink">Workflow & Shortcut Guide</div>
                  <ul className="mt-2 space-y-1.5 text-ink-2">
                    <li>
                      <strong className="text-ink">Review Gate:</strong> Team Members move completed
                      work to <em>In Review</em> for Team Lead or PM sign-off.
                    </li>
                    <li>
                      <strong className="text-ink">Dependencies:</strong> Tasks blocked by open
                      upstream work cannot start until prerequisites complete.
                    </li>
                    <li>
                      <strong className="text-ink">Shortcuts:</strong> Press{' '}
                      <kbd className="font-mono-tabular rounded border border-line-strong bg-rail px-1 text-[11px]">
                        /
                      </kbd>{' '}
                      to focus search,{' '}
                      <kbd className="font-mono-tabular rounded border border-line-strong bg-rail px-1 text-[11px]">
                        Esc
                      </kbd>{' '}
                      to close dialogs, and{' '}
                      <kbd className="font-mono-tabular rounded border border-line-strong bg-rail px-1 text-[11px]">
                        Ctrl+Enter
                      </kbd>{' '}
                      to post comments.
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Notification Bell Dropdown */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setUserMenuOpen(false);
                  setHelpOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                className="relative rounded-md p-2 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="tabular-nums absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-btn px-1 text-[10px] font-bold text-white ring-2 ring-canvas">
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Recent notifications"
                  className="pf-modal-enter absolute right-0 z-30 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface shadow-[0_16px_40px_-10px_rgba(24,24,22,0.18)] dark:shadow-[0_18px_48px_-10px_rgba(0,0,0,0.6)]"
                >
                  <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                    <span className="text-[13px] font-semibold text-ink">
                      Notifications
                    </span>
                    {unreadNotifications > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllReadMutation.mutate()}
                        className="rounded px-1.5 py-0.5 text-[12px] font-medium text-accent hover:bg-accent-soft hover:text-accent-ink"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 divide-y divide-line overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-7 text-center text-[12.5px] text-ink-muted">
                        You are all caught up.
                      </div>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) markReadMutation.mutate(n._id);
                            setNotifOpen(false);
                            if (n.link) {
                              navigate(`${base}/${n.link}`);
                            } else {
                              navigate(`${base}/notifications`);
                            }
                          }}
                          className={`block w-full px-3.5 py-2.5 text-left transition-colors hover:bg-subtle ${
                            !n.isRead ? 'bg-accent-soft/50' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span title={n.title} className="truncate text-[12.5px] font-medium text-ink">
                              {n.title}
                            </span>
                            {!n.isRead && (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-2">
                            {n.message}
                          </p>
                          <div className="mt-1 text-[11px] text-ink-muted">
                            {formatRelativeTime(n.createdAt)}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-line px-3.5 py-2 text-center">
                    <Link
                      to={`${base}/notifications`}
                      onClick={() => setNotifOpen(false)}
                      className="text-[12.5px] font-medium text-accent hover:text-accent-ink"
                    >
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifOpen(false);
                  setHelpOpen(false);
                }}
                className="flex items-center gap-1.5 rounded-full p-1 transition-colors hover:bg-hover"
                aria-label="User menu"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
              </button>

              {userMenuOpen && (
                <div
                  aria-label="User options"
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
                      const idx = buttons.indexOf(document.activeElement);
                      if (buttons.length > 0) {
                        const nextIdx =
                          e.key === 'ArrowDown'
                            ? (idx + 1) % buttons.length
                            : (idx - 1 + buttons.length) % buttons.length;
                        buttons[nextIdx].focus();
                      }
                    }
                  }}
                  className="pf-modal-enter absolute right-0 z-30 mt-2 w-56 rounded-xl border border-line bg-surface py-1.5 shadow-[0_16px_40px_-10px_rgba(24,24,22,0.18)] dark:shadow-[0_18px_48px_-10px_rgba(0,0,0,0.6)]"
                >
                  <div className="border-b border-line px-3.5 py-2">
                    <div title={user?.name} className="truncate text-[13px] font-semibold text-ink">
                      {user?.name}
                    </div>
                    <div title={user?.email} className="truncate text-[12px] text-ink-muted">
                      {user?.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigate(profilePath);
                    }}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13px] text-ink hover:bg-rail focus-visible:bg-rail focus-visible:outline-none"
                  >
                    <User className="h-3.5 w-3.5 text-ink-muted" />
                    Profile & Preferences
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13px] text-danger-ink hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none dark:hover:bg-red-950/40 dark:focus-visible:bg-red-950/40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 bg-canvas">
          {user?.mustChangePassword && (
            <div
              role="status"
              className="border-b border-amber-200/80 bg-amber-50/80 px-4 py-2 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 md:px-8"
            >
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
                <span>
                  You are signed in with a temporary password. Update it to secure your account.
                </span>
                <Link
                  to={profilePath}
                  className="font-semibold text-accent underline-offset-2 hover:underline"
                >
                  Change password now
                </Link>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
