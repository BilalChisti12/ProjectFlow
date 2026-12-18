import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  Eye,
  Pencil,
  Plus,
  Send,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { useWorkspace } from '../app/workspaceContext.js';
import { Avatar } from '../components/Avatar.jsx';
import { Button } from '../components/Button.jsx';
import { Drawer } from '../components/Drawer.jsx';
import { Input, Select, Textarea } from '../components/Input.jsx';
import { MetricRail } from '../components/MetricRail.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { useToast } from '../components/ToastContext.js';
import {
  RESOURCE_REQUEST_STATUS_META,
  RESOURCE_REQUEST_TYPES,
  RESOURCE_REQUEST_TYPE_LABELS,
  ROLE_LABELS,
} from '../constants/enums.js';
import { useWorkspaceMemberOptions } from '../hooks/useWorkspaceMemberOptions.js';
import { runtimeConfig } from '../config/runtimeConfig.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import {
  canCreateTeams,
  canManageTeams,
  getEffectiveProjectRole,
  isAdmin,
  isPM,
  isTeamLead,
} from '../lib/permissions.js';
import { invalidateResourceRequests, invalidateTeams } from '../lib/queryInvalidation.js';
import { resourceRequestSchema, teamSchema, zodErrorsToFieldMap } from '../validators/schemas.js';
import { ForbiddenPage } from './StatusPages.jsx';

export function TeamsPage() {
  const {
    workspace,
    workspaceId,
    workspaceRole,
    currentUserRole,
    members: contextMembers,
    projects,
  } = useWorkspace();
  const members = useWorkspaceMemberOptions(workspaceId, contextMembers);
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [teamForm, setTeamForm] = useState({
    name: '',
    department: '',
    description: '',
    leadId: '',
    memberIds: [],
  });
  const [teamErrors, setTeamErrors] = useState({});
  const [teamServerErr, setTeamServerErr] = useState('');

  const [detailTeamId, setDetailTeamId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [declineRequestTarget, setDeclineRequestTarget] = useState(null);
  const [declineRequestNote, setDeclineRequestNote] = useState('');

  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    projectId: '',
    teamId: '',
    type: 'ADDITIONAL_RESOURCE',
    title: '',
    description: '',
  });
  const [reqErrors, setReqErrors] = useState({});
  const [reqServerErr, setReqServerErr] = useState('');

  const departments = workspace?.settings?.departments || runtimeConfig.defaultDepartments;

  const teamsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'teams', { page }],
    queryFn: () => api.get(`/workspaces/${workspaceId}/teams?page=${page}&limit=50`),
    enabled: Boolean(workspaceId && canManageTeams(currentUserRole)),
  });

  const requestsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'resource-requests'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/resource-requests?limit=50`),
    enabled: Boolean(workspaceId && canManageTeams(currentUserRole)),
  });

  const detailQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'team', detailTeamId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/teams/${detailTeamId}`),
    enabled: Boolean(workspaceId && detailTeamId),
  });

  const saveTeamMutation = useMutation({
    mutationFn: (payload) => {
      if (editingTeam) {
        return api.patch(`/workspaces/${workspaceId}/teams/${editingTeam._id}`, payload);
      }
      return api.post(`/workspaces/${workspaceId}/teams`, payload);
    },
    onSuccess: () => {
      invalidateTeams(queryClient, workspaceId);
      showToast(editingTeam ? 'Team updated' : 'Team created');
      setModalOpen(false);
    },
    onError: (err) => setTeamServerErr(getErrorMessage(err)),
  });

  const toggleTeamStatusMutation = useMutation({
    mutationFn: ({ teamId, status }) =>
      api.patch(`/workspaces/${workspaceId}/teams/${teamId}`, { status }),
    onSuccess: (_res, vars) => {
      invalidateTeams(queryClient, workspaceId);
      showToast(vars.status === 'ARCHIVED' ? 'Team archived' : 'Team reactivated');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const deleteTeamMutation = useMutation({
    mutationFn: (teamId) => api.delete(`/workspaces/${workspaceId}/teams/${teamId}`),
    onSuccess: () => {
      invalidateTeams(queryClient, workspaceId);
      showToast('Team deleted');
      setDeleteTarget(null);
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const createRequestMutation = useMutation({
    mutationFn: (payload) =>
      api.post(`/workspaces/${workspaceId}/resource-requests`, payload),
    onSuccess: () => {
      invalidateResourceRequests(queryClient, workspaceId);
      showToast('Resource request submitted');
      setReqModalOpen(false);
    },
    onError: (err) => setReqServerErr(getErrorMessage(err)),
  });

  const resolveRequestMutation = useMutation({
    mutationFn: ({ requestId, status, resolutionNote = '' }) =>
      api.patch(`/workspaces/${workspaceId}/resource-requests/${requestId}`, {
        status,
        resolutionNote,
      }),
    onSuccess: () => {
      invalidateResourceRequests(queryClient, workspaceId);
      setDeclineRequestTarget(null);
      setDeclineRequestNote('');
      showToast('Request updated');
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  if (!canManageTeams(currentUserRole)) {
    return (
      <ForbiddenPage message="Teams administration is restricted to Admins, Project Managers, and Team Leads." />
    );
  }

  const openCreateModal = () => {
    setEditingTeam(null);
    setTeamForm({
      name: '',
      department: '',
      description: '',
      leadId: '',
      memberIds: [],
    });
    setTeamErrors({});
    setTeamServerErr('');
    setModalOpen(true);
  };

  const openEditModal = (team) => {
    setEditingTeam(team);
    setTeamForm({
      name: team.name || '',
      department: team.department || '',
      description: team.description || '',
      leadId: team.leadId?._id || '',
      memberIds: (team.memberIds || []).map((m) => m._id || m),
    });
    setTeamErrors({});
    setTeamServerErr('');
    setModalOpen(true);
  };

  const handleSaveTeam = (e) => {
    e.preventDefault();
    setTeamErrors({});
    setTeamServerErr('');

    const parsed = teamSchema.safeParse(teamForm);
    if (!parsed.success) {
      setTeamErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    const payload = isAdmin(workspaceRole || currentUserRole)
      ? {
          ...parsed.data,
          leadId: teamForm.leadId || null,
          memberIds: teamForm.memberIds,
        }
      : {
          description: teamForm.description,
          department: teamForm.department,
          memberIds: teamForm.memberIds,
        };

    saveTeamMutation.mutate(payload);
  };

  const toggleMemberSelection = (uid) => {
    setTeamForm((prev) => ({
      ...prev,
      memberIds: prev.memberIds.includes(uid)
        ? prev.memberIds.filter((id) => id !== uid)
        : [...prev.memberIds, uid],
    }));
  };

  const eligibleLeads = members.filter((m) => m.isActive !== false);
  const teams = teamsQuery.data?.teams ?? [];
  const requests = requestsQuery.data?.requests ?? [];
  const adminUser = isAdmin(currentUserRole);

  const memberHint = (m) =>
    [m.department || m.user?.department, m.user?.jobTitle].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-7 md:px-8">
      <PageHeader
        title={isTeamLead(currentUserRole) ? 'My Teams' : 'Teams & Resource Allocation'}
        description="Manage team composition, workloads, leads, and staffing requests."
        actions={
          <>
            {(isPM(currentUserRole) || isTeamLead(currentUserRole)) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setReqForm({
                    projectId: '',
                    teamId: '',
                    type: 'ADDITIONAL_RESOURCE',
                    title: '',
                    description: '',
                  });
                  setReqErrors({});
                  setReqServerErr('');
                  setReqModalOpen(true);
                }}
              >
                <Send className="h-3.5 w-3.5" />
                {isPM(currentUserRole) ? 'Request Resources (Admin)' : 'Request / Reassign (PM)'}
              </Button>
            )}
            {canCreateTeams(currentUserRole) && (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create Team
              </Button>
            )}
          </>
        }
      />

      {/* Teams Grid */}
      {teamsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : teamsQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(teamsQuery.error)}
          onRetry={() => teamsQuery.refetch()}
        />
      ) : teams.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="No teams found"
          description={
            adminUser
              ? 'Create teams and assign Team Leads to organize engineering delivery.'
              : 'No teams are currently assigned to you.'
          }
          action={
            adminUser ? (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create Team
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((team) => {
            const totalTasks = team.taskStats?.total || 0;
            const completedTasks = team.taskStats?.completed || 0;
            const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
            const teamMembers = team.memberIds || [];
            const isToggling =
              toggleTeamStatusMutation.isPending &&
              toggleTeamStatusMutation.variables?.teamId === team._id;

            return (
              <div
                key={team._id}
                className={`flex flex-col justify-between rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong ${
                  team.status === 'ARCHIVED' ? 'opacity-70' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-[15.5px] font-semibold text-ink">
                          {team.name}
                        </h2>
                        {team.status === 'ARCHIVED' && (
                          <span className="rounded bg-rail px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="tabular-nums mt-0.5 text-[12px] text-ink-muted">
                        {team.department || 'General'} · {team.memberCount} members
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setDetailTeamId(team._id)}
                        title="View workload & performance"
                        aria-label={`View workload for ${team.name}`}
                        className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(team)}
                        title="Edit team"
                        aria-label={`Edit ${team.name}`}
                        className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {adminUser && (
                        <>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() =>
                              toggleTeamStatusMutation.mutate({
                                teamId: team._id,
                                status: team.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED',
                              })
                            }
                            title={team.status === 'ARCHIVED' ? 'Activate team' : 'Archive team'}
                            aria-label={
                              team.status === 'ARCHIVED'
                                ? `Activate ${team.name}`
                                : `Archive ${team.name}`
                            }
                            className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                          >
                            {team.status === 'ARCHIVED' ? (
                              <ArchiveRestore className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(team)}
                            title="Delete team"
                            aria-label={`Delete ${team.name}`}
                            className="rounded-md p-2 text-ink-muted transition-colors hover:bg-red-50 hover:text-danger-ink dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {team.description && (
                    <p className="mt-2 line-clamp-2 text-[13px] text-ink-2">
                      {team.description}
                    </p>
                  )}

                  {teamMembers.length > 0 && (
                    <div className="mt-3 flex items-center gap-1.5">
                      <div className="flex -space-x-1.5">
                        {teamMembers.slice(0, 5).map((mem) => (
                          <Avatar
                            key={mem._id || mem}
                            name={mem.name || 'Member'}
                            color={mem.avatarColor}
                            size="xs"
                            className="ring-2 ring-surface"
                          />
                        ))}
                      </div>
                      {teamMembers.length > 5 && (
                        <span className="tabular-nums text-[11px] font-medium text-ink-muted">
                          +{teamMembers.length - 5}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-line pt-3 text-[12.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-ink-muted">Lead:</span>
                      {team.leadId ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                          <Avatar
                            name={team.leadId.name}
                            color={team.leadId.avatarColor}
                            size="xs"
                          />
                          {team.leadId.name}
                        </span>
                      ) : (
                        <span className="text-ink-muted">Unassigned</span>
                      )}
                    </div>
                    <div className="tabular-nums text-[12px] text-ink-2">
                      {completedTasks}/{totalTasks} done ({pct}%)
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent-btn transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationControls meta={teamsQuery.data?.meta} page={page} onPageChange={setPage} />

      {/* Resource / Reassignment Requests Queue */}
      {requests.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-semibold text-ink">
            Resource & Reassignment Requests ({requests.length})
          </h2>
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {requests.map((r) => {
              const reqProject = r.projectId
                ? projects.find((p) => String(p._id) === String(r.projectId._id || r.projectId))
                : null;
              const reqProjectRole = reqProject
                ? getEffectiveProjectRole(reqProject, currentUserRole, workspaceRole)
                : currentUserRole;
              const canResolve =
                r.status === 'PENDING' &&
                (adminUser || (isPM(reqProjectRole) && r.targetRole === 'PROJECT_MANAGER'));
              const statusMeta =
                RESOURCE_REQUEST_STATUS_META[r.status] ||
                RESOURCE_REQUEST_STATUS_META.PENDING;
              const isResolving =
                resolveRequestMutation.isPending &&
                resolveRequestMutation.variables?.requestId === r._id;

              return (
                <div
                  key={r._id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-rail px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
                        {RESOURCE_REQUEST_TYPE_LABELS[r.type] || r.type}
                      </span>
                      <span className="text-[13.5px] font-semibold text-ink">
                        {r.title}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusMeta.bg} ${statusMeta.text}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-ink-2">{r.description}</p>
                    <div className="mt-1 text-[11.5px] text-ink-muted">
                      From {r.requesterId?.name} → {ROLE_LABELS[r.targetRole] || r.targetRole}
                      {r.projectId ? ` · Project ${r.projectId.key}` : ''}
                    </div>
                  </div>
                  {canResolve && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isResolving}
                        onClick={() =>
                          resolveRequestMutation.mutate({
                            requestId: r._id,
                            status: 'APPROVED',
                          })
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isResolving}
                        onClick={() => {
                          setDeclineRequestTarget(r);
                          setDeclineRequestNote('');
                        }}
                      >
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Create / Edit Team Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTeam ? `Edit ${editingTeam.name}` : 'Create Team'}
      >
        <form onSubmit={handleSaveTeam} noValidate className="space-y-4">
          {teamServerErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {teamServerErr}
            </div>
          )}
          <Input
            id="team-name"
            label="Team name"
            disabled={!adminUser}
            value={teamForm.name}
            onChange={(e) => {
              setTeamForm((p) => ({ ...p, name: e.target.value }));
              if (teamErrors.name) setTeamErrors((p) => ({ ...p, name: undefined }));
            }}
            error={teamErrors.name}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="team-dept"
              label="Department"
              value={teamForm.department}
              onChange={(e) => setTeamForm((p) => ({ ...p, department: e.target.value }))}
            >
              <option value="">General</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            <Select
              id="team-lead"
              label="Team Lead"
              disabled={!adminUser}
              value={teamForm.leadId}
              onChange={(e) => setTeamForm((p) => ({ ...p, leadId: e.target.value }))}
            >
              <option value="">Unassigned</option>
              {eligibleLeads.map((m) => {
                const hint = memberHint(m);
                return (
                  <option key={m.userId} value={m.userId}>
                    {m.user?.name}
                    {hint ? ` (${hint})` : ''}
                  </option>
                );
              })}
            </Select>
          </div>
          <Textarea
            id="team-desc"
            label="Description"
            value={teamForm.description}
            onChange={(e) => setTeamForm((p) => ({ ...p, description: e.target.value }))}
          />
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-ink">
              <span>Team Members</span>
              <span className="tabular-nums text-[11.5px] font-normal text-ink-muted">
                {teamForm.memberIds.length} selected
              </span>
            </div>
            <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-line bg-canvas p-1.5">
              {members
                .filter((m) => m.isActive !== false)
                .map((m) => (
                <label
                  key={m.userId}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-[13px] hover:bg-hover/60"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={teamForm.memberIds.includes(String(m.userId))}
                      onChange={() => toggleMemberSelection(String(m.userId))}
                      className="accent-accent-btn"
                    />
                    <span className="text-ink">{m.user?.name}</span>
                  </span>
                  <span className="text-[11.5px] text-ink-muted">
                    {memberHint(m) || 'Employee'}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveTeamMutation.isPending}>
              {editingTeam ? 'Save changes' : 'Create team'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Decline Resource Request Modal */}
      <Modal
        open={Boolean(declineRequestTarget)}
        onClose={() => setDeclineRequestTarget(null)}
        title={`Decline "${declineRequestTarget?.title || 'Request'}"`}
        description="Provide context so the requester knows how to adjust staffing."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!declineRequestTarget) return;
            resolveRequestMutation.mutate({
              requestId: declineRequestTarget._id,
              status: 'REJECTED',
              resolutionNote: declineRequestNote.trim(),
            });
          }}
          className="space-y-4"
        >
          <Textarea
            id="decline-resource-note"
            label="Reason for declining (optional)"
            rows={3}
            placeholder="Budget/headcount limit or alternate suggestion..."
            value={declineRequestNote}
            onChange={(e) => setDeclineRequestNote(e.target.value)}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setDeclineRequestTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={resolveRequestMutation.isPending}
            >
              Confirm Decline
            </Button>
          </div>
        </form>
      </Modal>

      {/* Team Details & Workload Drawer */}
      <Drawer
        open={Boolean(detailTeamId)}
        onClose={() => setDetailTeamId(null)}
        title={detailQuery.data?.team?.name || 'Team Details'}
        subtitle={detailQuery.data?.team?.department || 'Team Composition & Workload'}
      >
        {detailQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : detailQuery.isError ? (
          <ErrorRetry
            message={getErrorMessage(detailQuery.error)}
            onRetry={() => detailQuery.refetch()}
          />
        ) : detailQuery.data ? (
          <div className="space-y-6">
            <MetricRail
              columnsClass="grid-cols-2"
              items={[
                { label: 'Tasks', value: detailQuery.data.stats.totalTasks },
                {
                  label: 'Completed',
                  value: detailQuery.data.stats.completedTasks,
                  valueClassName: 'text-success-ink',
                },
                {
                  label: 'Overdue',
                  value: detailQuery.data.stats.overdueTasks,
                  valueClassName:
                    detailQuery.data.stats.overdueTasks > 0 ? 'text-danger-ink' : 'text-ink',
                },
                {
                  label: 'Blocked',
                  value: detailQuery.data.stats.blockedTasks,
                  valueClassName:
                    detailQuery.data.stats.blockedTasks > 0 ? 'text-warning-ink' : 'text-ink',
                },
              ]}
            />

            <div>
              <h3 className="mb-2.5 text-[13.5px] font-semibold text-ink">
                Member Workload Breakdown
              </h3>
              {detailQuery.data.memberWorkloads.length === 0 ? (
                <p className="text-[13px] text-ink-muted">No members assigned.</p>
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {detailQuery.data.memberWorkloads.map((w) => (
                    <div
                      key={w.user._id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[12.5px]"
                    >
                      <div className="flex items-center gap-2">
                        <Avatar name={w.user.name} color={w.user.avatarColor} size="xs" />
                        <span className="font-medium text-ink">{w.user.name}</span>
                      </div>
                      <div className="tabular-nums flex items-center gap-3 text-ink-2">
                        <span>Active: {w.inProgress}</span>
                        <span>Review: {w.inReview}</span>
                        <span className="text-success-ink">Done: {w.completed}</span>
                        {w.overdue > 0 && (
                          <span className="font-medium text-danger-ink">
                            Overdue: {w.overdue}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Resource / Reassignment Request Modal */}
      <Modal
        open={reqModalOpen}
        onClose={() => setReqModalOpen(false)}
        title="Submit Resource or Reassignment Request"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setReqErrors({});
            setReqServerErr('');
            const parsed = resourceRequestSchema.safeParse(reqForm);
            if (!parsed.success) {
              setReqErrors(zodErrorsToFieldMap(parsed.error));
              return;
            }
            createRequestMutation.mutate({
              ...reqForm,
              projectId: reqForm.projectId || null,
              teamId: reqForm.teamId || null,
            });
          }}
          className="space-y-4"
        >
          {reqServerErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {reqServerErr}
            </div>
          )}
          <Select
            id="req-type"
            label="Request type"
            value={reqForm.type}
            onChange={(e) => setReqForm((p) => ({ ...p, type: e.target.value }))}
          >
            {RESOURCE_REQUEST_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="req-proj"
              label="Project (optional)"
              value={reqForm.projectId}
              onChange={(e) => setReqForm((p) => ({ ...p, projectId: e.target.value }))}
            >
              <option value="">Any</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.key} · {p.name}
                </option>
              ))}
            </Select>
            <Select
              id="req-team"
              label="Team (optional)"
              value={reqForm.teamId}
              onChange={(e) => setReqForm((p) => ({ ...p, teamId: e.target.value }))}
            >
              <option value="">Any</option>
              {teams.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <Input
            id="req-title"
            label="Summary"
            placeholder="Need additional QA capacity for sprint release"
            value={reqForm.title}
            onChange={(e) => {
              setReqForm((p) => ({ ...p, title: e.target.value }));
              if (reqErrors.title) setReqErrors((p) => ({ ...p, title: undefined }));
            }}
            error={reqErrors.title}
          />
          <Textarea
            id="req-desc"
            label="Justification"
            value={reqForm.description}
            onChange={(e) => {
              setReqForm((p) => ({ ...p, description: e.target.value }));
              if (reqErrors.description) {
                setReqErrors((p) => ({ ...p, description: undefined }));
              }
            }}
            error={reqErrors.description}
          />
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setReqModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createRequestMutation.isPending}>
              Submit request
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Team Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete team "${deleteTarget?.name}"?`}
        description="Tasks and projects will remain intact, with team linkage removed."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteTeamMutation.isPending}
            onClick={() => deleteTeamMutation.mutate(deleteTarget._id)}
          >
            Delete team
          </Button>
        </div>
      </Modal>
    </div>
  );
}
