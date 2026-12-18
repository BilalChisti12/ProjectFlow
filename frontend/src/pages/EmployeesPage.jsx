import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Pencil,
  Plus,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge, StatusDotBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Drawer } from '../components/Drawer.jsx';
import { Input, SearchInput, Select, filterSelectClass } from '../components/Input.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import { ROLES, ROLE_LABELS } from '../constants/enums.js';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatDate } from '../lib/formatters.js';
import { sendEmployeeCredentialsEmail } from '../lib/mailClient.js';
import { canCreateEmployees, isAdmin } from '../lib/permissions.js';
import { invalidateMembers } from '../lib/queryInvalidation.js';
import { createEmployeeSchema, zodErrorsToFieldMap } from '../validators/schemas.js';
import { ForbiddenPage } from './StatusPages.jsx';

export function EmployeesPage() {
  const { user } = useAuth();
  const { workspace, workspaceId, currentUserRole } = useWorkspace();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    jobTitle: '',
    department: '',
    role: 'EMPLOYEE',
  });
  const [createErrors, setCreateErrors] = useState({});
  const [createServerErr, setCreateServerErr] = useState('');
  const [provisionedCreds, setProvisionedCreds] = useState(null);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    jobTitle: '',
    department: '',
    role: 'EMPLOYEE',
    isActive: true,
  });
  const [editErrors, setEditErrors] = useState({});
  const [editServerErr, setEditServerErr] = useState('');

  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState(null);
  const [profileMemberId, setProfileMemberId] = useState(null);

  const adminUser = isAdmin(currentUserRole);
  const departments = workspace?.settings?.departments || runtimeConfig.defaultDepartments;

  const membersQuery = useQuery({
    queryKey: [
      'workspace',
      workspaceId,
      'employees',
      { searchTerm, roleFilter, deptFilter, activeFilter, page },
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set('q', searchTerm.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (deptFilter) params.set('department', deptFilter);
      if (activeFilter) params.set('active', activeFilter);
      params.set('page', String(page));
      params.set('limit', '25');
      return api.get(`/workspaces/${workspaceId}/members?${params.toString()}`);
    },
    enabled: Boolean(workspaceId && adminUser),
  });

  const profileQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'employee-profile', profileMemberId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members/${profileMemberId}`),
    enabled: Boolean(workspaceId && profileMemberId),
  });

  const createEmployeeMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post(`/workspaces/${workspaceId}/employees`, payload);
      const email = res.member?.user?.email || payload.email;
      const name = res.member?.user?.name || payload.name;
      const role = res.member?.role || payload.role;
      const emailDelivery = await sendEmployeeCredentialsEmail({
        workspaceId,
        to: email,
        name,
        email,
        temporaryPassword: res.temporaryPassword,
        role,
        isReset: false,
      });
      return { ...res, emailDelivery };
    },
    onSuccess: (res) => {
      invalidateMembers(queryClient, workspaceId);
      setCreateOpen(false);
      setProvisionedCreds({
        name: res.member?.user?.name || createForm.name,
        email: res.member?.user?.email || createForm.email,
        role: res.member?.role || createForm.role,
        temporaryPassword: res.temporaryPassword,
        emailDelivery: res.emailDelivery,
      });
      showToast(
        res.emailDelivery?.sent
          ? 'Employee created and credentials emailed'
          : 'Employee created with temporary password'
      );
    },
    onError: (err) => setCreateServerErr(getErrorMessage(err)),
  });

  const editEmployeeMutation = useMutation({
    mutationFn: ({ memberId, payload }) =>
      api.patch(`/workspaces/${workspaceId}/members/${memberId}/details`, payload),
    onSuccess: () => {
      invalidateMembers(queryClient, workspaceId);
      showToast('Employee details updated');
      setEditTarget(null);
    },
    onError: (err) => setEditServerErr(getErrorMessage(err, 'Failed to update employee')),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ memberId, isActive }) =>
      api.patch(`/workspaces/${workspaceId}/members/${memberId}/details`, { isActive }),
    onSuccess: (res) => {
      invalidateMembers(queryClient, workspaceId);
      showToast(res.member.isActive ? 'Employee activated' : 'Employee deactivated');
      setDeactivateTarget(null);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async (memberId) => {
      const res = await api.post(`/workspaces/${workspaceId}/members/${memberId}/reset-password`);
      const email = res.member?.user?.email || '';
      const name = res.member?.user?.name || 'Employee';
      const role = res.member?.role || 'EMPLOYEE';
      const emailDelivery = email
        ? await sendEmployeeCredentialsEmail({
            workspaceId,
            to: email,
            name,
            email,
            temporaryPassword: res.temporaryPassword,
            role,
            isReset: true,
          })
        : {
            sent: false,
            mode: 'preview',
            reason: 'Employee email unavailable; share or copy the temporary password directly.',
          };
      return { ...res, emailDelivery };
    },
    onSuccess: (res) => {
      invalidateMembers(queryClient, workspaceId);
      setResetPasswordTarget(null);
      setProvisionedCreds({
        name: res.member?.user?.name || 'Employee',
        email: res.member?.user?.email || '',
        role: res.member?.role || 'EMPLOYEE',
        temporaryPassword: res.temporaryPassword,
        emailDelivery: res.emailDelivery,
        isReset: true,
      });
      showToast(
        res.emailDelivery?.sent
          ? 'New temporary password generated and emailed'
          : 'New temporary password generated'
      );
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  if (!canCreateEmployees(currentUserRole)) {
    return <ForbiddenPage message="Only Workspace Admins can manage all employees and roles." />;
  }

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    setCreateErrors({});
    setCreateServerErr('');
    const parsed = createEmployeeSchema.safeParse(createForm);
    if (!parsed.success) {
      setCreateErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }
    createEmployeeMutation.mutate(parsed.data);
  };

  const handleEditSubmit = (e) => {
    e.preventDefault();
    setEditErrors({});
    setEditServerErr('');
    if (editForm.name.trim().length < 2) {
      setEditErrors({ name: 'Name must be at least 2 characters' });
      return;
    }
    editEmployeeMutation.mutate({
      memberId: editTarget._id,
      payload: {
        ...editForm,
        name: editForm.name.trim(),
      },
    });
  };

  const openEdit = (member) => {
    setEditTarget(member);
    setEditErrors({});
    setEditServerErr('');
    setEditForm({
      name: member.user?.name || '',
      jobTitle: member.user?.jobTitle || '',
      department: member.department || member.user?.department || '',
      role: member.role,
      isActive: member.isActive !== false,
    });
  };

  const handleCopyCredentials = async () => {
    if (!provisionedCreds) return;
    const text = [
      `Workspace: ${workspace.name}`,
      `Email: ${provisionedCreds.email}`,
      `Temporary Password: ${provisionedCreds.temporaryPassword}`,
      `Login URL: ${window.location.origin}/login`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Credentials copied to clipboard');
    } catch {
      showToast('Copy failed — please copy the password manually', 'error');
    }
  };

  const employees = membersQuery.data?.members ?? [];
  const totalEmployees = membersQuery.data?.meta?.total ?? employees.length;
  const hasFilters = Boolean(searchTerm.trim() || roleFilter || deptFilter || activeFilter);

  const clearFilters = () => {
    setSearchTerm('');
    setRoleFilter('');
    setDeptFilter('');
    setActiveFilter('');
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title="Employee Directory"
        description="Add employees and view their per-project roles across active projects."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setCreateForm({
                name: '',
                email: '',
                jobTitle: '',
                department: '',
                role: 'EMPLOYEE',
              });
              setCreateErrors({});
              setCreateServerErr('');
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </Button>
        }
      />

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setSearchTerm('');
              setPage(1);
            }}
            placeholder="Search name, email, project..."
            ariaLabel="Search employees"
          />
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by workspace access"
            className={filterSelectClass}
          >
            <option value="">All workspace members</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className={filterSelectClass}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className={filterSelectClass}
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>

        {!membersQuery.isLoading && !membersQuery.isError && (
          <span className="tabular-nums text-[12px] text-ink-muted">
            {totalEmployees} {totalEmployees === 1 ? 'employee' : 'employees'}
          </span>
        )}
      </div>

      {/* Directory List & Table */}
      {membersQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : membersQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(membersQuery.error)}
          onRetry={() => membersQuery.refetch()}
        />
      ) : employees.length === 0 ? (
        <EmptyState
          icon={Users}
          title={hasFilters ? 'No employees match your filters' : 'No employees found'}
          description="Try clearing search filters or add a new employee."
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {/* Mobile Employee Cards */}
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
            {employees.map((m) => {
              const isSelf = String(m.userId) === String(user?._id);
              return (
                <div key={m._id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={m.user?.name || 'User'}
                        color={m.user?.avatarColor}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-ink">
                          {m.user?.name}
                          {isSelf && (
                            <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                              (you)
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[12px] text-ink-muted">{m.user?.email}</div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium ${
                        m.isActive ? 'text-success-ink' : 'text-danger-ink'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          m.isActive ? 'bg-success-ink' : 'bg-danger-ink'
                        }`}
                        aria-hidden="true"
                      />
                      {m.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.role === 'ADMIN' ? (
                        <RoleBadge role="ADMIN" />
                      ) : m.projectAssignments?.length > 0 ? (
                        m.projectAssignments.map((pa) => (
                          <span
                            key={pa.projectId}
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-subtle px-2 py-0.5 text-[11px] text-ink-2"
                          >
                            <strong className="font-mono-tabular text-ink">{pa.key}</strong>
                            <span>·</span>
                            <span>{ROLE_LABELS[pa.projectRole] || pa.projectRole}</span>
                          </span>
                        ))
                      ) : (
                        <span className="text-[12px] text-ink-muted">No project roles yet</span>
                      )}
                      {m.department && (
                        <span className="text-[12px] text-ink-2">{m.department}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setProfileMemberId(m._id)}
                        aria-label={`View profile for ${m.user?.name}`}
                        className="rounded-md p-2 text-ink-muted hover:bg-hover hover:text-ink"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        aria-label={`Edit ${m.user?.name}`}
                        className="rounded-md p-2 text-ink-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {!isSelf && m.isActive && (
                        <button
                          type="button"
                          onClick={() => setResetPasswordTarget(m)}
                          aria-label={`Reset temporary password for ${m.user?.name}`}
                          className="rounded-md p-2 text-ink-muted hover:bg-hover hover:text-ink"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() =>
                            m.isActive
                              ? setDeactivateTarget(m)
                              : toggleActiveMutation.mutate({ memberId: m._id, isActive: true })
                          }
                          aria-label={
                            m.isActive
                              ? `Deactivate ${m.user?.name}`
                              : `Activate ${m.user?.name}`
                          }
                          className={`rounded-md p-2 ${
                            m.isActive
                              ? 'text-ink-muted hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50'
                              : 'text-success-ink hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                          }`}
                        >
                          {m.isActive ? (
                            <UserX className="h-4 w-4" />
                          ) : (
                            <UserCheck className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-rail/80 text-[12px] font-medium text-ink-subtle">
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Project Assignments & Roles</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Joined</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-[13.5px]">
                {employees.map((m) => {
                  const isSelf = String(m.userId) === String(user?._id);
                  const assignments = m.projectAssignments || [];
                  return (
                    <tr key={m._id} className="transition-colors hover:bg-subtle">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={m.user?.name || 'User'}
                            color={m.user?.avatarColor}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-ink">
                              {m.user?.name}
                              {isSelf && (
                                <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                                  (you)
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-ink-muted">
                              {m.user?.email}
                              {m.user?.jobTitle ? ` · ${m.user.jobTitle}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {m.role === 'ADMIN' && assignments.length === 0 ? (
                          <RoleBadge role="ADMIN" />
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {m.role === 'ADMIN' && <RoleBadge role="ADMIN" />}
                            {assignments.slice(0, 3).map((pa) => (
                              <Link
                                key={pa.projectId}
                                to={`/w/${workspace.slug}/projects/${pa.projectId}/board`}
                                title={`${pa.name || pa.key} (${ROLE_LABELS[pa.projectRole] || pa.projectRole})`}
                                className="inline-flex items-center gap-1 rounded-md border border-line bg-subtle px-2 py-0.5 text-[11.5px] text-ink-2 transition-colors hover:border-line-strong hover:bg-hover"
                              >
                                <strong className="font-mono-tabular text-ink">
                                  {pa.key}
                                </strong>
                                <span>·</span>
                                <span>{ROLE_LABELS[pa.projectRole] || pa.projectRole}</span>
                              </Link>
                            ))}
                            {assignments.length > 3 && (
                              <button
                                type="button"
                                onClick={() => setProfileMemberId(m._id)}
                                className="rounded-md border border-line bg-rail px-2 py-0.5 text-[11.5px] font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink"
                              >
                                +{assignments.length - 3} more
                              </button>
                            )}
                            {m.role !== 'ADMIN' && assignments.length === 0 && (
                              <span className="text-[12px] text-ink-muted">
                                No project assignments
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[13px] text-ink-2">
                        {m.department || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                            m.isActive ? 'text-success-ink' : 'text-danger-ink'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              m.isActive ? 'bg-success-ink' : 'bg-danger-ink'
                            }`}
                            aria-hidden="true"
                          />
                          {m.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="tabular-nums px-4 py-3 text-[12.5px] text-ink-muted">
                        {formatDate(m.joinedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => setProfileMemberId(m._id)}
                            title="View profile & task history"
                            aria-label={`View profile for ${m.user?.name}`}
                            className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            title="Edit employee & details"
                            aria-label={`Edit ${m.user?.name}`}
                            className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!isSelf && m.isActive && (
                            <button
                              type="button"
                              onClick={() => setResetPasswordTarget(m)}
                              title="Reset temporary password"
                              aria-label={`Reset temporary password for ${m.user?.name}`}
                              className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                m.isActive
                                  ? setDeactivateTarget(m)
                                  : toggleActiveMutation.mutate({
                                      memberId: m._id,
                                      isActive: true,
                                    })
                              }
                              title={m.isActive ? 'Deactivate access' : 'Activate access'}
                              aria-label={
                                m.isActive
                                  ? `Deactivate ${m.user?.name}`
                                  : `Activate ${m.user?.name}`
                              }
                              className={`rounded-md p-2 transition-colors ${
                                m.isActive
                                  ? 'text-ink-muted hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50'
                                  : 'text-success-ink hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                              }`}
                            >
                              {m.isActive ? (
                                <UserX className="h-3.5 w-3.5" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationControls
            meta={membersQuery.data?.meta}
            page={page}
            onPageChange={setPage}
          />
        </>
      )}

      {/* Create Employee Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Employee"
        description="A temporary password will be automatically generated and emailed to the employee."
      >
        <form onSubmit={handleCreateSubmit} noValidate className="space-y-4">
          {createServerErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {createServerErr}
            </div>
          )}
          <Input
            id="emp-name"
            label="Full name"
            placeholder="Priya Sharma"
            value={createForm.name}
            onChange={(e) => {
              setCreateForm((p) => ({ ...p, name: e.target.value }));
              if (createErrors.name) setCreateErrors((p) => ({ ...p, name: undefined }));
            }}
            error={createErrors.name}
          />
          <Input
            id="emp-email"
            type="email"
            label="Email"
            placeholder={runtimeConfig.emailPlaceholder}
            value={createForm.email}
            onChange={(e) => {
              setCreateForm((p) => ({ ...p, email: e.target.value }));
              if (createErrors.email) setCreateErrors((p) => ({ ...p, email: undefined }));
            }}
            error={createErrors.email}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="emp-role"
              label="Workspace Access"
              value={createForm.role}
              onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
            >
              <option value="EMPLOYEE">Employee (project roles assigned per project)</option>
              <option value="ADMIN">Administrator</option>
            </Select>
            <Select
              id="emp-dept"
              label="Department"
              value={createForm.department}
              onChange={(e) => setCreateForm((p) => ({ ...p, department: e.target.value }))}
            >
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>
          <Input
            id="emp-title"
            label="Job title"
            placeholder="Senior Engineer"
            value={createForm.jobTitle}
            onChange={(e) => setCreateForm((p) => ({ ...p, jobTitle: e.target.value }))}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createEmployeeMutation.isPending}>
              Add Employee & Send Email
            </Button>
          </div>
        </form>
      </Modal>

      {/* Provisioned Temporary Credentials Modal */}
      <Modal
        open={Boolean(provisionedCreds)}
        onClose={() => setProvisionedCreds(null)}
        closeOnBackdrop={false}
        closeOnEscape={false}
        title={provisionedCreds?.isReset ? 'Temporary Password Reset' : 'Employee Account Ready'}
        description={`Credentials generated for ${provisionedCreds?.name || 'employee'}. Copy or record this password before closing.`}
      >
        {provisionedCreds && (
          <div className="space-y-4">
            {provisionedCreds.emailDelivery?.sent ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-ink" />
                <span>
                  Credentials email sent to <strong>{provisionedCreds.email}</strong>.
                </span>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-200">
                <div className="font-medium">
                  {provisionedCreds.emailDelivery?.mode === 'error'
                    ? 'Email delivery failed — share credentials manually'
                    : 'Email delivery preview (SMTP not configured)'}
                </div>
                <div className="mt-0.5 text-amber-900 dark:text-amber-300">
                  {provisionedCreds.emailDelivery?.reason ||
                    'Copy and share the temporary credentials directly with the employee.'}
                </div>
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-line bg-subtle p-3.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Email</span>
                <span className="font-medium text-ink">{provisionedCreds.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Workspace access</span>
                <span className="font-medium text-ink">
                  {ROLE_LABELS[provisionedCreds.role] || provisionedCreds.role}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Temporary password</span>
                <code className="font-mono-tabular rounded bg-accent-soft px-2 py-0.5 text-[13px] font-semibold text-accent-ink">
                  {provisionedCreds.temporaryPassword}
                </code>
              </div>
            </div>

            <p className="text-[12px] text-ink-muted">
              This temporary password is shown once. The employee will be prompted to change it on
              first sign-in.
            </p>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={handleCopyCredentials}>
                <Copy className="h-3.5 w-3.5" />
                Copy credentials
              </Button>
              <Button onClick={() => setProvisionedCreds(null)}>Done — I saved credentials</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Employee Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit ${editTarget?.user?.name || 'Employee'}`}
      >
        <form onSubmit={handleEditSubmit} noValidate className="space-y-4">
          {editServerErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {editServerErr}
            </div>
          )}
          <Input
            id="edit-emp-name"
            label="Full name"
            value={editForm.name}
            onChange={(e) => {
              setEditForm((p) => ({ ...p, name: e.target.value }));
              if (editErrors.name) setEditErrors((p) => ({ ...p, name: undefined }));
            }}
            error={editErrors.name}
          />
          <Input
            id="edit-emp-title"
            label="Job title"
            value={editForm.jobTitle}
            onChange={(e) => setEditForm((p) => ({ ...p, jobTitle: e.target.value }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="edit-emp-role"
              label="Workspace Access"
              value={editForm.role}
              onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
            >
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Administrator</option>
            </Select>
            <Select
              id="edit-emp-dept"
              label="Department"
              value={editForm.department}
              onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
            >
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
            <input
              type="checkbox"
              checked={editForm.isActive}
              onChange={(e) => setEditForm((p) => ({ ...p, isActive: e.target.checked }))}
              className="accent-accent-btn"
            />
            Workspace access active
          </label>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editEmployeeMutation.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Deactivate Confirmation Modal */}
      <Modal
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={`Deactivate ${deactivateTarget?.user?.name}?`}
        description="They will lose workspace access immediately until reactivated. Their historical tasks and comments remain intact."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeactivateTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={toggleActiveMutation.isPending}
            onClick={() =>
              toggleActiveMutation.mutate({
                memberId: deactivateTarget._id,
                isActive: false,
              })
            }
          >
            Deactivate access
          </Button>
        </div>
      </Modal>

      {/* Confirm Temporary Password Reset Modal */}
      <Modal
        open={Boolean(resetPasswordTarget)}
        onClose={() => setResetPasswordTarget(null)}
        title="Reset Temporary Password"
        description={`Generate a new one-time password for ${resetPasswordTarget?.user?.name || 'this employee'}.`}
      >
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          Their previous password will stop working immediately, and they will be prompted to set a
          personal password on next sign-in.
        </p>
        <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={() => setResetPasswordTarget(null)}>
            Cancel
          </Button>
          <Button
            loading={resetPasswordMutation.isPending}
            onClick={() => resetPasswordMutation.mutate(resetPasswordTarget._id)}
          >
            Generate new password
          </Button>
        </div>
      </Modal>

      {/* Employee Profile Drawer */}
      <Drawer
        open={Boolean(profileMemberId)}
        onClose={() => setProfileMemberId(null)}
        title={profileQuery.data?.member?.user?.name || 'Employee Profile'}
        subtitle={profileQuery.data?.member?.user?.email}
        headerBadge={
          profileQuery.data?.member ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <RoleBadge role={profileQuery.data.member.role} />
              {profileQuery.data.member.department && (
                <span className="rounded-md bg-rail px-2 py-0.5 text-[11.5px] font-medium text-ink-2">
                  {profileQuery.data.member.department}
                </span>
              )}
            </div>
          ) : null
        }
      >
        {profileQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : profileQuery.isError ? (
          <ErrorRetry
            message={getErrorMessage(profileQuery.error)}
            onRetry={() => profileQuery.refetch()}
          />
        ) : profileQuery.data ? (
          <div className="space-y-6">
            <MetricRail
              columnsClass="grid-cols-2"
              items={[
                { label: 'Tasks', value: profileQuery.data.stats.totalTasks },
                {
                  label: 'Completed',
                  value: profileQuery.data.stats.completedTasks,
                  valueClassName: 'text-success-ink',
                },
                {
                  label: 'In Progress',
                  value: profileQuery.data.stats.inProgressTasks,
                  valueClassName: 'text-progress-ink',
                },
                {
                  label: 'Overdue',
                  value: profileQuery.data.stats.overdueTasks,
                  valueClassName:
                    profileQuery.data.stats.overdueTasks > 0 ? 'text-danger-ink' : 'text-ink',
                },
              ]}
            />

            <div>
              <h3 className="mb-2 text-[13.5px] font-semibold text-ink">
                Assigned Teams ({profileQuery.data.teams.length})
              </h3>
              {profileQuery.data.teams.length === 0 ? (
                <p className="text-[13px] text-ink-muted">No teams assigned.</p>
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {profileQuery.data.teams.map((t) => (
                    <div
                      key={t._id}
                      className="flex items-center justify-between py-2.5 text-[13px]"
                    >
                      <span className="font-medium text-ink">{t.name}</span>
                      <span className="text-[12px] text-ink-muted">{t.department}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-[13.5px] font-semibold text-ink">
                Project Assignments ({profileQuery.data.projects.length})
              </h3>
              {profileQuery.data.projects.length === 0 ? (
                <p className="text-[13px] text-ink-muted">No explicit project assignments.</p>
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {profileQuery.data.projects.map((p) => (
                    <Link
                      key={p._id}
                      to={`/w/${workspace.slug}/projects/${p._id}/board`}
                      className="-mx-2 flex items-center justify-between rounded-md px-2 py-2.5 text-[13px] transition-colors hover:bg-subtle"
                    >
                      <span title={`${p.key} · ${p.name}`} className="min-w-0 truncate">
                        <span className="font-mono-tabular mr-2 text-[12px] text-ink-muted">
                          {p.key}
                        </span>
                        <span className="font-medium text-ink">{p.name}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        {p.projectRole && <RoleBadge role={p.projectRole} />}
                        <StatusDotBadge status={p.status} type="project" />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-[13.5px] font-semibold text-ink">
                Task History ({profileQuery.data.tasks.length})
              </h3>
              {profileQuery.data.tasks.length === 0 ? (
                <p className="text-[13px] text-ink-muted">No assigned tasks yet.</p>
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {profileQuery.data.tasks.map((t) => (
                    <div
                      key={t._id}
                      className="flex items-center justify-between gap-2 py-2.5 text-[12.5px]"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono-tabular mr-1.5 text-ink-muted">
                          {t.taskKey}
                        </span>
                        <span className="text-ink">{t.title}</span>
                      </div>
                      <StatusDotBadge status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
