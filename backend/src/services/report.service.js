import mongoose from 'mongoose';
import { Activity } from '../models/Activity.js';
import { Milestone } from '../models/Milestone.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import {
  buildAccessibleProjectFilter,
  getWorkspaceProjectCapabilities,
} from './access.service.js';
import { computeProjectHealth } from './project.service.js';

function toObjectId(id) {
  return id instanceof mongoose.Types.ObjectId
    ? id
    : new mongoose.Types.ObjectId(String(id));
}

export async function getWorkspaceReports(workspaceId, membership) {
  const wsOid = toObjectId(workspaceId);
  const userOid = toObjectId(membership.userId);
  const now = new Date();
  const caps = await getWorkspaceProjectCapabilities(workspaceId, membership);
  const role = caps.highestRole;

  if (!['ADMIN', 'PROJECT_MANAGER', 'TEAM_LEAD'].includes(role)) {
    throw new AppError(
      'Reports are available to Admins, Project Managers, and Team Leads on assigned projects',
      403,
      'FORBIDDEN'
    );
  }

  const projectFilter = await buildAccessibleProjectFilter(workspaceId, membership);
  const projects = await Project.find(projectFilter)
    .populate('managerId', '_id name email')
    .lean();
  const projectIds = projects.map((p) => toObjectId(p._id));

  let taskFilter = { workspaceId: wsOid };
  if (role === 'PROJECT_MANAGER') {
    taskFilter = { workspaceId: wsOid, projectId: { $in: projectIds } };
  } else if (role === 'TEAM_LEAD') {
    const ledProjOids = caps.ledProjectIds.map(toObjectId);
    const ledTeamOids = caps.ledTeamIds.map(toObjectId);
    const ledMemberOids = caps.ledMemberIds.map(toObjectId);
    taskFilter = {
      workspaceId: wsOid,
      $or: [
        ...(ledProjOids.length > 0 ? [{ projectId: { $in: ledProjOids } }] : []),
        ...(ledTeamOids.length > 0 ? [{ teamId: { $in: ledTeamOids } }] : []),
        ...(ledMemberOids.length > 0 ? [{ assigneeId: { $in: ledMemberOids } }] : []),
        { assigneeId: userOid },
      ],
    };
  }

  const [
    [taskAgg],
    milestoneStatsRows,
    milestones,
    teams,
    members,
  ] = await Promise.all([
    Task.aggregate([
      { $match: taskFilter },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
                inProgress: { $sum: { $cond: [{ $eq: ['$status', 'IN_PROGRESS'] }, 1, 0] } },
                inReview: { $sum: { $cond: [{ $eq: ['$status', 'IN_REVIEW'] }, 1, 0] } },
                blocked: { $sum: { $cond: [{ $eq: ['$status', 'BLOCKED'] }, 1, 0] } },
                overdue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$status', 'COMPLETED'] },
                          { $ne: ['$dueDate', null] },
                          { $lt: ['$dueDate', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          byProject: [
            {
              $group: {
                _id: '$projectId',
                total: { $sum: 1 },
                COMPLETED: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
                BLOCKED: { $sum: { $cond: [{ $eq: ['$status', 'BLOCKED'] }, 1, 0] } },
                overdue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$status', 'COMPLETED'] },
                          { $ne: ['$dueDate', null] },
                          { $lt: ['$dueDate', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          byAssignee: [
            { $match: { assigneeId: { $ne: null } } },
            {
              $group: {
                _id: '$assigneeId',
                totalTasks: { $sum: 1 },
                completedTasks: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
                inProgressTasks: { $sum: { $cond: [{ $eq: ['$status', 'IN_PROGRESS'] }, 1, 0] } },
                overdueTasks: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$status', 'COMPLETED'] },
                          { $ne: ['$dueDate', null] },
                          { $lt: ['$dueDate', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          byTeamAssignee: [
            {
              $group: {
                _id: {
                  teamId: '$teamId',
                  assigneeId: '$assigneeId',
                },
                total: { $sum: 1 },
                completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
                overdue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$status', 'COMPLETED'] },
                          { $ne: ['$dueDate', null] },
                          { $lt: ['$dueDate', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          overdueTasks: [
            { $match: { status: { $ne: 'COMPLETED' }, dueDate: { $lt: now } } },
            { $sort: { dueDate: 1 } },
            { $limit: 200 },
            {
              $project: {
                _id: 1,
                taskKey: 1,
                title: 1,
                projectId: 1,
                assigneeId: 1,
                priority: 1,
                status: 1,
                dueDate: 1,
              },
            },
          ],
        },
      },
    ]),
    projectIds.length > 0
      ? Milestone.aggregate([
          { $match: { workspaceId: wsOid, projectId: { $in: projectIds } } },
          {
            $group: {
              _id: '$projectId',
              total: { $sum: 1 },
              completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
              overdue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $ne: ['$status', 'COMPLETED'] },
                        { $lt: ['$dueDate', now] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
      : [],
    projectIds.length > 0
      ? Milestone.find({ workspaceId, projectId: { $in: projectIds } })
          .sort({ dueDate: 1 })
          .limit(200)
          .populate('projectId', '_id key name')
          .lean()
      : [],
    role === 'ADMIN'
      ? Team.find({ workspaceId }).populate('leadId', '_id name').lean()
      : role === 'TEAM_LEAD'
        ? Team.find({ workspaceId, leadId: membership.userId }).populate('leadId', '_id name').lean()
        : Team.find({
            workspaceId,
            _id: { $in: projects.flatMap((p) => p.teamIds || []) },
          })
            .populate('leadId', '_id name')
            .lean(),
    role === 'ADMIN'
      ? WorkspaceMember.find({ workspaceId, status: { $ne: 'REMOVED' } })
          .populate('userId', '_id name email jobTitle department')
          .lean()
      : [],
  ]);

  const assigneeRows = taskAgg?.byAssignee || [];
  const overdueTaskRows = taskAgg?.overdueTasks || [];
  const userIdsNeeded = new Set([
    ...assigneeRows.map((r) => String(r._id)),
    ...overdueTaskRows.map((t) => (t.assigneeId ? String(t.assigneeId) : null)).filter(Boolean),
  ]);
  for (const m of members) {
    if (m.userId?._id) userIdsNeeded.delete(String(m.userId._id));
  }

  const fetchedUsers =
    userIdsNeeded.size > 0
      ? await User.find({ _id: { $in: [...userIdsNeeded] } })
          .select('_id name email jobTitle department')
          .lean()
      : [];

  const userDirectory = new Map(fetchedUsers.map((u) => [String(u._id), u]));
  for (const m of members) {
    if (m.userId?._id) userDirectory.set(String(m.userId._id), m.userId);
  }

  const projectMap = new Map(projects.map((p) => [String(p._id), p]));
  const projectTaskStats = new Map(
    (taskAgg?.byProject || []).map((r) => [String(r._id), r])
  );
  const milestoneStatMap = new Map(
    (milestoneStatsRows || []).map((r) => [String(r._id), r])
  );

  const projectPerformance = projects.map((p) => {
    const pStats = projectTaskStats.get(String(p._id));
    const counts = {
      total: pStats?.total || 0,
      COMPLETED: pStats?.COMPLETED || 0,
      BLOCKED: pStats?.BLOCKED || 0,
      overdue: pStats?.overdue || 0,
    };
    const mRow = milestoneStatMap.get(String(p._id));
    const mStats = {
      total: mRow?.total || 0,
      completed: mRow?.completed || 0,
      overdue: mRow?.overdue || 0,
    };
    const { progress, health } = computeProjectHealth({
      project: p,
      counts,
      milestoneStats: mStats,
    });
    return {
      projectId: p._id,
      key: p.key,
      name: p.name,
      clientName: p.clientName || '',
      status: p.status,
      priority: p.priority,
      manager: p.managerId?.name || 'Unassigned',
      deadline: p.endDate || p.deadline,
      totalTasks: counts.total,
      completedTasks: counts.COMPLETED,
      overdueTasks: counts.overdue,
      blockedTasks: counts.BLOCKED,
      progress,
      health,
    };
  });

  const employeeMap = new Map();
  if (role === 'ADMIN') {
    for (const m of members) {
      if (!m.userId) continue;
      employeeMap.set(String(m.userId._id), {
        userId: m.userId._id,
        name: m.userId.name,
        email: m.userId.email,
        workspaceRole: m.role,
        jobTitle: m.userId.jobTitle || '',
        department: m.department || m.userId.department || '',
        totalTasks: 0,
        completedTasks: 0,
        inProgressTasks: 0,
        overdueTasks: 0,
        completionRate: 0,
      });
    }
  }

  for (const row of assigneeRows) {
    const uid = String(row._id);
    const userObj = userDirectory.get(uid);
    if (!userObj && !employeeMap.has(uid)) continue;

    const existing = employeeMap.get(uid) || {
      userId: userObj._id,
      name: userObj.name,
      email: userObj.email,
      workspaceRole: 'EMPLOYEE',
      jobTitle: userObj.jobTitle || '',
      department: userObj.department || '',
      totalTasks: 0,
      completedTasks: 0,
      inProgressTasks: 0,
      overdueTasks: 0,
      completionRate: 0,
    };
    existing.totalTasks = row.totalTasks;
    existing.completedTasks = row.completedTasks;
    existing.inProgressTasks = row.inProgressTasks;
    existing.overdueTasks = row.overdueTasks;
    employeeMap.set(uid, existing);
  }

  const employeePerformance = [...employeeMap.values()].map((emp) => ({
    ...emp,
    completionRate:
      emp.totalTasks > 0 ? Math.round((emp.completedTasks / emp.totalTasks) * 100) : 0,
  }));

  const teamAssigneeBuckets = taskAgg?.byTeamAssignee || [];
  const teamProductivity = teams.map((team) => {
    const tidStr = String(team._id);
    const memberSet = new Set([
      ...(team.memberIds || []).map(String),
      ...(team.leadId?._id ? [String(team.leadId._id)] : []),
    ]);
    let total = 0;
    let completed = 0;
    let overdue = 0;
    for (const bucket of teamAssigneeBuckets) {
      const bTid = bucket._id.teamId ? String(bucket._id.teamId) : '';
      const bAid = bucket._id.assigneeId ? String(bucket._id.assigneeId) : '';
      if (bTid === tidStr || (bAid && memberSet.has(bAid))) {
        total += bucket.total;
        completed += bucket.completed;
        overdue += bucket.overdue;
      }
    }
    return {
      teamId: team._id,
      name: team.name,
      department: team.department,
      lead: team.leadId?.name || 'Unassigned',
      memberCount: (team.memberIds || []).length,
      totalTasks: total,
      completedTasks: completed,
      overdueTasks: overdue,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  });

  const delayedProjects = projectPerformance.filter(
    (p) => p.health === 'DELAYED' || p.health === 'AT_RISK'
  );

  const overdueTasks = overdueTaskRows.map((t) => {
    const proj = projectMap.get(String(t.projectId));
    const userObj = t.assigneeId ? userDirectory.get(String(t.assigneeId)) : null;
    return {
      taskId: t._id,
      taskKey: t.taskKey,
      title: t.title,
      projectId: t.projectId,
      projectKey: proj?.key || '',
      assignee: userObj?.name || 'Unassigned',
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
    };
  });

  const milestoneSummary = milestones.map((m) => ({
    milestoneId: m._id,
    title: m.title,
    projectKey: m.projectId?.key || '',
    projectName: m.projectId?.name || '',
    dueDate: m.dueDate,
    status: m.status,
  }));

  const summaryRow = taskAgg?.summary?.[0] || {};

  return {
    scope: role,
    projectPerformance,
    employeePerformance,
    teamProductivity,
    delayedProjects,
    overdueTasks,
    milestoneSummary,
    projectStatusSummary: {
      total: projects.length,
      PLANNING: projects.filter((p) => p.status === 'PLANNING').length,
      ACTIVE: projects.filter((p) => p.status === 'ACTIVE').length,
      ON_HOLD: projects.filter((p) => p.status === 'ON_HOLD').length,
      COMPLETED: projects.filter((p) => p.status === 'COMPLETED').length,
      ARCHIVED: projects.filter((p) => p.status === 'ARCHIVED').length,
    },
    taskCompletionSummary: {
      total: summaryRow.total || 0,
      completed: summaryRow.completed || 0,
      inProgress: summaryRow.inProgress || 0,
      inReview: summaryRow.inReview || 0,
      blocked: summaryRow.blocked || 0,
      overdue: summaryRow.overdue || 0,
    },
  };
}

export async function listWorkspaceActivity(
  workspaceId,
  membership,
  { action, projectId, page = 1, limit = 40 } = {}
) {
  let filter = { workspaceId };

  if (membership.role !== 'ADMIN') {
    const [projectFilter, caps] = await Promise.all([
      buildAccessibleProjectFilter(workspaceId, membership),
      getWorkspaceProjectCapabilities(workspaceId, membership),
    ]);
    const projects = await Project.find(projectFilter).select('_id').lean();
    const projectIds = projects.map((p) => p._id);

    if (caps.highestRole === 'MEMBER') {
      filter = {
        workspaceId,
        $or: [
          { actorId: membership.userId },
          ...(projectIds.length > 0 ? [{ projectId: { $in: projectIds } }] : []),
        ],
      };
    } else {
      filter = { workspaceId, projectId: { $in: projectIds } };
    }
  }

  const andFilters = [filter];
  if (action) andFilters.push({ action });
  if (projectId) andFilters.push({ projectId });

  const finalFilter = andFilters.length === 1 ? andFilters[0] : { $and: andFilters };
  const skip = (page - 1) * limit;

  const [activities, total] = await Promise.all([
    Activity.find(finalFilter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('projectId', '_id key name')
      .lean(),
    Activity.countDocuments(finalFilter),
  ]);

  return {
    activities,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
