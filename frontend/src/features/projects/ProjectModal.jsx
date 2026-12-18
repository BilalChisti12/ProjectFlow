import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../../app/workspaceContext.js';
import { Button } from '../../components/Button.jsx';
import { Input, SearchInput, Select, Textarea } from '../../components/Input.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useToast } from '../../components/ToastContext.js';
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_META,
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
} from '../../constants/enums.js';
import { useWorkspaceMemberOptions } from '../../hooks/useWorkspaceMemberOptions.js';
import { api, getErrorMessage } from '../../lib/apiClient.js';
import { formatDateInputValue } from '../../lib/formatters.js';
import { canAssignManager, canAssignProjectTeam } from '../../lib/permissions.js';
import { invalidateProjects } from '../../lib/queryInvalidation.js';
import { projectSchema, zodErrorsToFieldMap } from '../../validators/schemas.js';

export function ProjectModal({ open, onClose, workspaceId, project = null }) {
  const { workspaceRole, currentUserRole, members: contextMembers } = useWorkspace();
  const members = useWorkspaceMemberOptions(open ? workspaceId : null, contextMembers);
  const effectiveAdminCheck = workspaceRole || currentUserRole;
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const isEditing = Boolean(project);
  const canAssignStaff =
    canAssignManager(effectiveAdminCheck) || canAssignProjectTeam(effectiveAdminCheck);

  const teamsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'teams'],
    queryFn: () => api.get(`/workspaces/${workspaceId}/teams`),
    enabled: Boolean(open && workspaceId),
  });

  const [form, setForm] = useState({
    name: '',
    clientName: '',
    key: '',
    status: 'ACTIVE',
    priority: 'MEDIUM',
    managerId: '',
    teamIds: [],
    teamLeadIds: [],
    memberIds: [],
    startDate: '',
    endDate: '',
    objectivesText: '',
    description: '',
  });
  const [staffSearch, setStaffSearch] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setServerError('');
    setStaffSearch('');
    if (project) {
      setForm({
        name: project.name || '',
        clientName: project.clientName || '',
        key: project.key || '',
        status: project.status || 'ACTIVE',
        priority: project.priority || 'MEDIUM',
        managerId: project.managerId?._id || project.managerId || '',
        teamIds: (project.teamIds || []).map((t) => String(t._id || t)),
        teamLeadIds: (project.teamLeadIds || []).map((u) => String(u._id || u)),
        memberIds: (project.memberIds || []).map((u) => String(u._id || u)),
        startDate: formatDateInputValue(project.startDate),
        endDate: formatDateInputValue(project.endDate || project.deadline),
        objectivesText: (project.objectives || []).join('\n'),
        description: project.description || '',
      });
    } else {
      setForm({
        name: '',
        clientName: '',
        key: '',
        status: 'ACTIVE',
        priority: 'MEDIUM',
        managerId: '',
        teamIds: [],
        teamLeadIds: [],
        memberIds: [],
        startDate: '',
        endDate: '',
        objectivesText: '',
        description: '',
      });
    }
  }, [open, project]);

  const mutation = useMutation({
    mutationFn: (payload) => {
      if (isEditing) {
        const { key: _omitKey, ...updatePayload } = payload;
        return api.patch(`/workspaces/${workspaceId}/projects/${project._id}`, updatePayload);
      }
      return api.post(`/workspaces/${workspaceId}/projects`, payload);
    },
    onSuccess: () => {
      invalidateProjects(queryClient, workspaceId, project?._id || null);
      showToast(isEditing ? 'Project updated' : 'Project created');
      onClose();
    },
    onError: (err) => setServerError(getErrorMessage(err, 'Unable to save project')),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = projectSchema.safeParse({
      name: form.name,
      clientName: form.clientName,
      key: form.key.toUpperCase(),
      description: form.description,
      status: form.status,
      priority: form.priority,
    });
    const nextErrors = parsed.success ? {} : zodErrorsToFieldMap(parsed.error);

    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      nextErrors.endDate = 'End date must be on or after start date';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const objectives = form.objectivesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload = {
      ...parsed.data,
      clientName: form.clientName.trim(),
      objectives,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      deadline: form.endDate || null,
    };

    if (canAssignStaff) {
      payload.managerId = form.managerId || null;
      payload.teamIds = form.teamIds;
      payload.teamLeadIds = form.teamLeadIds;
      payload.memberIds = form.memberIds;
    }

    mutation.mutate(payload);
  };

  const toggleId = (field, id) => {
    setForm((prev) => {
      const exists = prev[field].includes(id);
      const next = exists ? prev[field].filter((item) => item !== id) : [...prev[field], id];
      // Prevent conflicting Team Lead / Team Member duplicate assignment on add
      if (!exists && field === 'teamLeadIds') {
        return {
          ...prev,
          teamLeadIds: next,
          memberIds: prev.memberIds.filter((item) => item !== id),
        };
      }
      if (!exists && field === 'memberIds') {
        return {
          ...prev,
          memberIds: next,
          teamLeadIds: prev.teamLeadIds.filter((item) => item !== id),
        };
      }
      return { ...prev, [field]: next };
    });
  };

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members]
  );
  const teams = useMemo(() => teamsQuery.data?.teams ?? [], [teamsQuery.data]);
  const staffQuery = staffSearch.trim().toLowerCase();
  const filteredStaffMembers = useMemo(() => {
    if (!staffQuery) return activeMembers;
    return activeMembers.filter((m) => {
      const label = [m.user?.name, m.department, m.user?.jobTitle].filter(Boolean).join(' ');
      return label.toLowerCase().includes(staffQuery);
    });
  }, [activeMembers, staffQuery]);
  const filteredTeams = useMemo(() => {
    if (!staffQuery) return teams;
    return teams.filter((t) =>
      [t.name, t.department].filter(Boolean).join(' ').toLowerCase().includes(staffQuery)
    );
  }, [teams, staffQuery]);

  const formatEmployeeSubtitle = (m) =>
    [m.department || m.user?.department, m.user?.jobTitle].filter(Boolean).join(' · ');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit ${project.key}` : 'Add Client Project'}
      description="Capture client details and assign Project Manager, Team Leads, Teams, and Team Members."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {serverError}
          </div>
        )}

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                id="proj-name"
                label="Project name"
                placeholder="ProjectFlow Portal"
                value={form.name}
                onChange={(e) => {
                  setForm((p) => ({ ...p, name: e.target.value }));
                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                }}
                error={fieldErrors.name}
              />
            </div>
            <Input
              id="proj-key"
              label="Key"
              placeholder="PF"
              disabled={isEditing}
              hint={isEditing ? 'Key cannot change after creation.' : '2-6 chars'}
              className="font-mono-tabular uppercase"
              value={form.key}
              onChange={(e) => {
                setForm((p) => ({ ...p, key: e.target.value.toUpperCase().slice(0, 6) }));
                if (fieldErrors.key) setFieldErrors((p) => ({ ...p, key: undefined }));
              }}
              error={fieldErrors.key}
            />
          </div>

          <Input
            id="proj-client"
            label="Client / Account"
            placeholder="ProjectFlow Cloud"
            value={form.clientName}
            onChange={(e) => {
              setForm((p) => ({ ...p, clientName: e.target.value }));
              if (fieldErrors.clientName) setFieldErrors((p) => ({ ...p, clientName: undefined }));
            }}
            error={fieldErrors.clientName}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              id="proj-status"
              label="Status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PROJECT_STATUS_META[status].label}
                </option>
              ))}
            </Select>

            <Select
              id="proj-priority"
              label="Priority"
              value={form.priority}
              onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
            >
              {TASK_PRIORITIES.map((pr) => (
                <option key={pr} value={pr}>
                  {TASK_PRIORITY_META[pr].label}
                </option>
              ))}
            </Select>

            {canAssignStaff ? (
              <Select
                id="proj-manager"
                label="Project Manager"
                value={form.managerId}
                onChange={(e) => setForm((p) => ({ ...p, managerId: e.target.value }))}
              >
                <option value="">Default (Creator)</option>
                {activeMembers.map((m) => {
                  const sub = formatEmployeeSubtitle(m);
                  return (
                    <option key={m.userId} value={m.userId}>
                      {m.user?.name}
                      {sub ? ` (${sub})` : ''}
                    </option>
                  );
                })}
              </Select>
            ) : (
              <div />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              id="proj-start"
              type="date"
              label="Start date"
              value={form.startDate}
              onChange={(e) => {
                setForm((p) => ({ ...p, startDate: e.target.value }));
                if (fieldErrors.endDate) setFieldErrors((p) => ({ ...p, endDate: undefined }));
              }}
            />
            <Input
              id="proj-end"
              type="date"
              label="End date / Deadline"
              value={form.endDate}
              onChange={(e) => {
                setForm((p) => ({ ...p, endDate: e.target.value }));
                if (fieldErrors.endDate) setFieldErrors((p) => ({ ...p, endDate: undefined }));
              }}
              error={fieldErrors.endDate}
            />
          </div>
        </div>

        <div className="border-t border-line pt-4">
          {canAssignStaff ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-ink">
                    Staffing & Team Assignments
                  </h3>
                  <p className="text-[12px] text-ink-muted">
                    Assign Team Leads, Team Members, and delivery teams. Lead &amp; Member roles stay mutually exclusive.
                  </p>
                </div>
                <SearchInput
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  onClear={() => setStaffSearch('')}
                  placeholder="Filter people or teams..."
                  ariaLabel="Filter people or teams"
                  className="max-w-[220px]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-ink">
                    <span>Team Leads</span>
                    <span className="tabular-nums text-[11.5px] font-normal text-ink-muted">
                      {form.teamLeadIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-36 space-y-0.5 overflow-y-auto rounded-lg border border-line bg-canvas p-1.5">
                    {filteredStaffMembers.length === 0 ? (
                      <span className="block px-2 py-1.5 text-[12px] text-ink-muted">
                        No matching employees
                      </span>
                    ) : (
                      filteredStaffMembers.map((m) => {
                        const isPm = form.managerId && String(m.userId) === String(form.managerId);
                        return (
                          <label
                            key={m.userId}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[12.5px] hover:bg-hover/60"
                          >
                            <input
                              type="checkbox"
                              checked={form.teamLeadIds.includes(String(m.userId))}
                              onChange={() => toggleId('teamLeadIds', String(m.userId))}
                              className="accent-accent-btn"
                            />
                            <span title={m.user?.name} className="min-w-0 flex-1 truncate text-ink">
                              {m.user?.name}
                            </span>
                            {(isPm || m.department || m.user?.jobTitle) && (
                              <span className="shrink-0 text-[11px] text-ink-muted">
                                {isPm ? 'PM' : m.department || m.user?.jobTitle}
                              </span>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-ink">
                    <span>Team Members</span>
                    <span className="tabular-nums text-[11.5px] font-normal text-ink-muted">
                      {form.memberIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-36 space-y-0.5 overflow-y-auto rounded-lg border border-line bg-canvas p-1.5">
                    {filteredStaffMembers.length === 0 ? (
                      <span className="block px-2 py-1.5 text-[12px] text-ink-muted">
                        No matching employees
                      </span>
                    ) : (
                      filteredStaffMembers.map((m) => {
                        const isPm = form.managerId && String(m.userId) === String(form.managerId);
                        return (
                          <label
                            key={m.userId}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[12.5px] hover:bg-hover/60"
                          >
                            <input
                              type="checkbox"
                              checked={form.memberIds.includes(String(m.userId))}
                              onChange={() => toggleId('memberIds', String(m.userId))}
                              className="accent-accent-btn"
                            />
                            <span title={m.user?.name} className="min-w-0 flex-1 truncate text-ink">
                              {m.user?.name}
                            </span>
                            {(isPm || m.department || m.user?.jobTitle) && (
                              <span className="shrink-0 text-[11px] text-ink-muted">
                                {isPm ? 'PM' : m.department || m.user?.jobTitle}
                              </span>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-ink">
                    <span>Teams</span>
                    <span className="tabular-nums text-[11.5px] font-normal text-ink-muted">
                      {form.teamIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-36 space-y-0.5 overflow-y-auto rounded-lg border border-line bg-canvas p-1.5">
                    {filteredTeams.length === 0 ? (
                      <span className="block px-2 py-1.5 text-[12px] text-ink-muted">
                        No matching teams
                      </span>
                    ) : (
                      filteredTeams.map((t) => {
                        const memberCount = Array.isArray(t.memberIds) ? t.memberIds.length : 0;
                        return (
                          <label
                            key={t._id}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[12.5px] hover:bg-hover/60"
                          >
                            <input
                              type="checkbox"
                              checked={form.teamIds.includes(String(t._id))}
                              onChange={() => toggleId('teamIds', String(t._id))}
                              className="accent-accent-btn"
                            />
                            <span title={t.name} className="min-w-0 flex-1 truncate text-ink">
                              {t.name}
                            </span>
                            {memberCount > 0 && (
                              <span className="tabular-nums shrink-0 text-[11px] text-ink-muted">
                                {memberCount}m
                              </span>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-line bg-subtle px-3 py-2 text-[12.5px] text-ink-2">
              Project Manager, Team Leads, Teams, and Team Members are assigned by Workspace Admins.
            </div>
          )}
        </div>

        <div className="space-y-4 border-t border-line pt-4">
          <Textarea
            id="proj-objectives"
            label="Objectives (one per line)"
            rows={2}
            placeholder="Complete RBAC enforcement&#10;Launch beta release"
            value={form.objectivesText}
            onChange={(e) => setForm((p) => ({ ...p, objectivesText: e.target.value }))}
          />

          <Textarea
            id="proj-desc"
            label="Description"
            rows={2}
            placeholder="Scope, deliverables, and constraints..."
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            error={fieldErrors.description}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            {isEditing ? 'Save changes' : 'Create project'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
