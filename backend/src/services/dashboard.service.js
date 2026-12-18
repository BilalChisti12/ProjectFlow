import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { TASK_STATUSES } from '../constants/enums.js';
import { Activity } from '../models/Activity.js';
import { Milestone } from '../models/Milestone.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import {
  buildAccessibleProjectFilter,
  getUserTeamSets,
  getWorkspaceProjectCapabilities,
  resolveProjectRole,
} from './access.service.js';
import { syncDeadlineNotificationsIfStale } from './notification.service.js';
import { computeProjectHealth } from './project.service.js';

function toObjectId(id) {
  return id instanceof mongoose.Types.ObjectId
    ? id
    : new mongoose.Types.ObjectId(String(id));
}

function emptyStatusCounts() {
  return {
    BACKLOG: 0,
    TODO: 0,
    IN_PROGRESS: 0,
    IN_REVIEW: 0,
    CHANGES_REQUESTED: 0,
    COMPLETED: 0,
    BLOCKED: 0,
  };
}

function getLocalDayBounds(now, tzOffsetMinutes = 0) {
  const offsetMs = (Number.isFinite(Number(tzOffsetMinutes)) ? Number(tzOffsetMinutes) : 0) * 60 * 1000;
  const shifted = new Date(now.getTime() - offsetMs);
  const localMidnightUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate()
  );
  const startOfToday = new Date(localMidnightUtc + offsetMs);
  const endOfToday = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
  return { startOfToday, endOfToday };
}

export async function getWorkspaceDashboard(
  workspaceId,
  membership,
  { tzOffsetMinutes = 0 } = {}
) {
  const workspaceObjId = toObjectId(workspaceId);
  const userObjId = toObjectId(membership.userId);
  const now = new Date();
  const upcomingWindow = new Date(
    now.getTime() + env.UPCOMING_DEADLINE_WINDOW_DAYS * 24 * 60 * 60 * 1000
  );
  const { startOfToday, endOfToday } = getLocalDayBounds(now, tzOffsetMinutes);

  await syncDeadlineNotificationsIfStale(workspaceId, membership.userId);

  const [caps, projectFilter, teamSets] = await Promise.all([
    getWorkspaceProjectCapabilities(workspaceId, membership),
    buildAccessibleProjectFilter(workspaceId, membership),
    getUserTeamSets(workspaceId, membership.userId),
  ]);
  const role = caps.highestRole;

  const projects = await Project.find(projectFilter)
    .populate('managerId', '_id name avatarColor')
    .lean();

  const projectIds = projects.map((p) => toObjectId(p._id));

  let taskScopeFilter = { workspaceId: workspaceObjId };
  if (role === 'MEMBER') {
    taskScopeFilter = {
      workspaceId: workspaceObjId,
      $or: [{ assigneeId: userObjId }, { reporterId: userObjId }],
    };
  } else if (role === 'PROJECT_MANAGER') {
    taskScopeFilter = {
      workspaceId: workspaceObjId,
      projectId: { $in: projectIds },
    };
  } else if (role === 'TEAM_LEAD') {
    const ledTeamOids = teamSets.ledTeamIds.map(toObjectId);
    const ledMemberOids = teamSets.ledMemberIds.map(toObjectId);
    const ledProjectOids = caps.ledProjectIds.map(toObjectId);
    taskScopeFilter = {
      workspaceId: workspaceObjId,
      $or: [
        { assigneeId: userObjId },
        ...(ledTeamOids.length > 0 ? [{ teamId: { $in: ledTeamOids } }] : []),
        ...(ledMemberOids.length > 0 ? [{ assigneeId: { $in: ledMemberOids } }] : []),
        ...(ledProjectOids.length > 0 ? [{ projectId: { $in: ledProjectOids } }] : []),
      ],
    };
  }

  const facetPipeline = {
    statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
    overdueTotal: [
      { $match: { status: { $ne: 'COMPLETED' }, dueDate: { $lt: now } } },
      { $count: 'count' },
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
    upcomingTaskIds: [
      {
        $match: {
          status: { $ne: 'COMPLETED' },
          dueDate: { $gte: now, $lte: upcomingWindow },
        },
      },
      { $sort: { dueDate: 1 } },
      { $limit: 8 },
      { $project: { _id: 1 } },
    ],
  };

  if (role === 'ADMIN') {
    facetPipeline.byTeamAssignee = [
      {
        $group: {
          _id: {
            teamId: '$teamId',
            assigneeId: '$assigneeId',
            status: '$status',
            isOverdue: {
              $and: [
                { $ne: ['$status', 'COMPLETED'] },
                { $ne: ['$dueDate', null] },
                { $lt: ['$dueDate', now] },
              ],
            },
          },
          count: { $sum: 1 },
        },
      },
    ];
  } else if (role === 'PROJECT_MANAGER') {
    facetPipeline.assigneeWorkload = [
      { $match: { assigneeId: { $ne: null } } },
      {
        $group: {
          _id: '$assigneeId',
          openTasks: { $sum: { $cond: [{ $ne: ['$status', 'COMPLETED'] }, 1, 0] } },
          completedTasks: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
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
      { $sort: { openTasks: -1 } },
      { $limit: 100 },
    ];
  } else if (role === 'TEAM_LEAD') {
    facetPipeline.memberWorkload = [
      { $match: { assigneeId: { $ne: null } } },
      {
        $group: {
          _id: '$assigneeId',
          totalTasks: { $sum: 1 },
          inProgress: { $sum: { $cond: [{ $eq: ['$status', 'IN_PROGRESS'] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
          inReview: { $sum: { $cond: [{ $eq: ['$status', 'IN_REVIEW'] }, 1, 0] } },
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
    ];
    facetPipeline.reviewQueueIds = [
      { $match: { status: 'IN_REVIEW' } },
      { $sort: { updatedAt: -1 } },
      { $limit: 8 },
      { $project: { _id: 1 } },
    ];
  } else {
    facetPipeline.dueTodayIds = [
      {
        $match: {
          status: { $ne: 'COMPLETED' },
          dueDate: { $gte: startOfToday, $lt: endOfToday },
        },
      },
      { $sort: { dueDate: 1 } },
      { $limit: 20 },
      { $project: { _id: 1 } },
    ];
    facetPipeline.dueTodayCount = [
      {
        $match: {
          status: { $ne: 'COMPLETED' },
          dueDate: { $gte: startOfToday, $lt: endOfToday },
        },
      },
      { $count: 'count' },
    ];
  }

  const [
    [aggResult],
    myTasks,
    overdueTasks,
    recentActivity,
    milestoneAgg,
    recentNotifications,
  ] = await Promise.all([
    Task.aggregate([{ $match: taskScopeFilter }, { $facet: facetPipeline }]),
    Task.find({
      workspaceId: workspaceObjId,
      assigneeId: userObjId,
      status: { $ne: 'COMPLETED' },
    })
      .sort({ dueDate: 1, updatedAt: -1 })
      .limit(12)
      .populate('projectId', '_id name key')
      .lean(),
    Task.find({
      ...taskScopeFilter,
      status: { $ne: 'COMPLETED' },
      dueDate: { $lt: now },
    })
      .sort({ dueDate: 1 })
      .limit(10)
      .populate('projectId', '_id name key')
      .populate('assigneeId', '_id name avatarColor')
      .lean(),
    Activity.find(
      role === 'ADMIN'
        ? { workspaceId: workspaceObjId }
        : role === 'MEMBER'
          ? {
              workspaceId: workspaceObjId,
              $or: [
                { actorId: userObjId },
                ...(projectIds.length ? [{ projectId: { $in: projectIds } }] : []),
              ],
            }
          : {
              workspaceId: workspaceObjId,
              projectId: { $in: projectIds },
            }
    )
      .sort({ createdAt: -1 })
      .limit(15)
      .lean(),
    projectIds.length > 0
      ? Milestone.aggregate([
          { $match: { workspaceId: workspaceObjId, projectId: { $in: projectIds } } },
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
    Notification.find({ workspaceId: workspaceObjId, recipientId: userObjId })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
  ]);

  const statusCounts = emptyStatusCounts();
  let totalTasks = 0;
  for (const row of aggResult?.statusCounts || []) {
    if (TASK_STATUSES.includes(row._id)) {
      statusCounts[row._id] = row.count;
    }
    totalTasks += row.count;
  }
  const overdueCount = aggResult?.overdueTotal?.[0]?.count || 0;

  const projectTaskStats = new Map();
  for (const row of aggResult?.byProject || []) {
    if (!row._id) continue;
    projectTaskStats.set(String(row._id), {
      total: row.total,
      COMPLETED: row.COMPLETED,
      BLOCKED: row.BLOCKED,
      overdue: row.overdue,
    });
  }

  const projectMilestoneStats = new Map();
  for (const row of milestoneAgg || []) {
    if (!row._id) continue;
    projectMilestoneStats.set(String(row._id), {
      total: row.total,
      completed: row.completed,
      overdue: row.overdue,
    });
  }

  const projectProgress = projects.map((project) => {
    const pid = String(project._id);
    const counts = projectTaskStats.get(pid) || {
      total: 0,
      COMPLETED: 0,
      BLOCKED: 0,
      overdue: 0,
    };
    const mStats = projectMilestoneStats.get(pid) || {
      total: 0,
      completed: 0,
      overdue: 0,
    };
    const { progress, health } = computeProjectHealth({
      project,
      counts,
      milestoneStats: mStats,
    });
    return {
      _id: project._id,
      key: project.key,
      name: project.name,
      clientName: project.clientName || '',
      myProjectRole: resolveProjectRole({ membership, project, teamSets }) || 'MEMBER',
      status: project.status,
      priority: project.priority,
      deadline: project.endDate || project.deadline,
      manager: project.managerId,
      progress,
      health,
      totalTasks: counts.total,
      completedTasks: counts.COMPLETED,
      overdueTasks: counts.overdue,
    };
  });

  const completedTasks = statusCounts.COMPLETED;
  const donePercentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const summary = {
    totalProjects: projects.length,
    activeProjects: projects.filter((p) => p.status === 'ACTIVE').length,
    completedProjects: projects.filter((p) => p.status === 'COMPLETED').length,
    onHoldProjects: projects.filter((p) => p.status === 'ON_HOLD').length,
    delayedProjects: projectProgress.filter((p) => p.health === 'DELAYED').length,
    atRiskProjects: projectProgress.filter((p) => p.health === 'AT_RISK').length,
    totalTasks,
    completedTasks,
    pendingTasks: totalTasks - completedTasks,
    overdueCount,
    inReviewCount: statusCounts.IN_REVIEW,
    blockedCount: statusCounts.BLOCKED,
    donePercentage,
  };

  const upcomingProjectDeadlines = projectProgress
    .filter(
      (p) =>
        p.deadline &&
        p.status !== 'COMPLETED' &&
        p.status !== 'ARCHIVED' &&
        new Date(p.deadline) <= upcomingWindow
    )
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

  const upcomingIds = (aggResult?.upcomingTaskIds || []).map((x) => x._id);
  const upcomingTaskDeadlines =
    upcomingIds.length > 0
      ? await Task.find({ _id: { $in: upcomingIds }, workspaceId: workspaceObjId })
          .sort({ dueDate: 1 })
          .select('_id projectId teamId status priority assigneeId dueDate title taskKey reviewStatus')
          .populate('assigneeId', '_id name email avatarColor department')
          .populate('projectId', '_id key name')
          .lean()
      : [];

  const basePayload = {
    role,
    workspaceRole: membership.role,
    summary,
    statusCounts,
    myTasks,
    overdueTasks,
    recentActivity,
    projectProgress,
    upcomingProjectDeadlines,
    upcomingTaskDeadlines,
    recentNotifications,
  };

  if (role === 'ADMIN') {
    const [members, teams] = await Promise.all([
      WorkspaceMember.find({
        workspaceId: workspaceObjId,
        status: { $ne: 'REMOVED' },
      })
        .select('role isActive status userId')
        .lean(),
      Team.find({ workspaceId: workspaceObjId, status: { $ne: 'ARCHIVED' } })
        .populate('leadId', '_id name avatarColor')
        .lean(),
    ]);

    const activeMembers = members.filter(
      (m) => m.isActive !== false && m.status !== 'DEACTIVATED'
    );
    const assignedUserIds = new Set();
    for (const p of projects) {
      if (p.managerId?._id) assignedUserIds.add(String(p.managerId._id));
      for (const id of p.teamLeadIds || []) assignedUserIds.add(String(id));
      for (const id of p.memberIds || []) assignedUserIds.add(String(id));
    }
    const assignedEmployees = activeMembers.filter((m) =>
      assignedUserIds.has(String(m.userId))
    ).length;

    const employeeStats = {
      totalEmployees: members.length,
      activeEmployees: activeMembers.length,
      admins: activeMembers.filter((m) => m.role === 'ADMIN').length,
      employees: activeMembers.filter((m) => m.role !== 'ADMIN').length,
      assignedEmployees,
      unassignedEmployees: Math.max(0, activeMembers.length - assignedEmployees),
    };

    const taskBuckets = aggResult?.byTeamAssignee || [];
    const teamProductivity = teams.map((team) => {
      const tidStr = String(team._id);
      const teamMembersSet = new Set([
        ...(team.memberIds || []).map(String),
        ...(team.leadId?._id ? [String(team.leadId._id)] : []),
      ]);
      let totalTeamTasks = 0;
      let teamCompleted = 0;
      let teamOverdue = 0;
      for (const bucket of taskBuckets) {
        const bTid = bucket._id.teamId ? String(bucket._id.teamId) : '';
        const bAid = bucket._id.assigneeId ? String(bucket._id.assigneeId) : '';
        if (bTid === tidStr || (bAid && teamMembersSet.has(bAid))) {
          totalTeamTasks += bucket.count;
          if (bucket._id.status === 'COMPLETED') teamCompleted += bucket.count;
          if (bucket._id.isOverdue) teamOverdue += bucket.count;
        }
      }
      return {
        _id: team._id,
        name: team.name,
        department: team.department,
        lead: team.leadId,
        memberCount: (team.memberIds || []).length,
        totalTasks: totalTeamTasks,
        completedTasks: teamCompleted,
        overdueTasks: teamOverdue,
        completionRate:
          totalTeamTasks > 0 ? Math.round((teamCompleted / totalTeamTasks) * 100) : 0,
      };
    });

    return {
      ...basePayload,
      employeeStats,
      teamProductivity,
      attentionProjects: projectProgress.filter(
        (p) => p.health === 'DELAYED' || p.health === 'AT_RISK'
      ),
    };
  }

  if (role === 'PROJECT_MANAGER') {
    const workloadRows = aggResult?.assigneeWorkload || [];
    const assigneeIds = workloadRows.map((r) => r._id);
    const [assigneeUsers, upcomingMilestones] = await Promise.all([
      assigneeIds.length > 0
        ? User.find({ _id: { $in: assigneeIds } })
            .select('_id name email avatarColor department')
            .lean()
        : [],
      projectIds.length > 0
        ? Milestone.find({
            workspaceId: workspaceObjId,
            projectId: { $in: projectIds },
            status: { $ne: 'COMPLETED' },
          })
            .sort({ dueDate: 1 })
            .limit(6)
            .populate('projectId', '_id key name')
            .lean()
        : [],
    ]);

    const userMap = new Map(assigneeUsers.map((u) => [String(u._id), u]));
    const teamWorkload = workloadRows
      .filter((r) => userMap.has(String(r._id)))
      .map((r) => ({
        user: userMap.get(String(r._id)),
        openTasks: r.openTasks,
        completedTasks: r.completedTasks,
        overdueTasks: r.overdueTasks,
      }));

    let mTotal = 0;
    let mCompleted = 0;
    let mOverdue = 0;
    for (const ms of projectMilestoneStats.values()) {
      mTotal += ms.total;
      mCompleted += ms.completed;
      mOverdue += ms.overdue;
    }

    return {
      ...basePayload,
      teamWorkload,
      milestoneSummary: {
        total: mTotal,
        completed: mCompleted,
        overdue: mOverdue,
        upcoming: upcomingMilestones,
      },
    };
  }

  if (role === 'TEAM_LEAD') {
    const reviewIds = (aggResult?.reviewQueueIds || []).map((x) => x._id);
    const [ledTeams, reviewQueue] = await Promise.all([
      Team.find({
        workspaceId: workspaceObjId,
        leadId: userObjId,
        status: { $ne: 'ARCHIVED' },
      })
        .populate('memberIds', '_id name email jobTitle avatarColor')
        .lean(),
      reviewIds.length > 0
        ? Task.find({ _id: { $in: reviewIds }, workspaceId: workspaceObjId })
            .sort({ updatedAt: -1 })
            .select('_id projectId teamId status priority assigneeId dueDate title taskKey reviewStatus')
            .populate('assigneeId', '_id name email avatarColor department')
            .populate('projectId', '_id key name')
            .lean()
        : [],
    ]);

    const workloadByUid = new Map(
      (aggResult?.memberWorkload || []).map((r) => [String(r._id), r])
    );

    const memberMap = new Map();
    for (const team of ledTeams) {
      for (const m of team.memberIds || []) {
        const uid = String(m._id);
        if (!memberMap.has(uid)) {
          const statsRow = workloadByUid.get(uid);
          memberMap.set(uid, {
            user: m,
            totalTasks: statsRow?.totalTasks || 0,
            inProgress: statsRow?.inProgress || 0,
            completed: statsRow?.completed || 0,
            inReview: statsRow?.inReview || 0,
            overdue: statsRow?.overdue || 0,
          });
        }
      }
    }

    return {
      ...basePayload,
      assignedTeams: ledTeams.map((t) => ({
        _id: t._id,
        name: t.name,
        department: t.department,
        memberCount: (t.memberIds || []).length,
      })),
      totalTeamMembers: memberMap.size,
      memberWorkloads: [...memberMap.values()],
      reviewQueue,
    };
  }

  const dueTodayIds = (aggResult?.dueTodayIds || []).map((x) => x._id);
  const dueToday =
    dueTodayIds.length > 0
      ? await Task.find({ _id: { $in: dueTodayIds }, workspaceId: workspaceObjId })
          .sort({ dueDate: 1 })
          .select('_id projectId teamId status priority assigneeId dueDate title taskKey reviewStatus')
          .populate('projectId', '_id key name')
          .lean()
      : [];

  return {
    ...basePayload,
    dueToday,
    personalStats: {
      assignedProjects: projects.length,
      totalTasks,
      dueTodayCount: aggResult?.dueTodayCount?.[0]?.count || dueToday.length,
      inProgressCount: statusCounts.IN_PROGRESS,
      awaitingReviewCount: statusCounts.IN_REVIEW,
      changesRequestedCount: statusCounts.CHANGES_REQUESTED,
      completedCount: statusCounts.COMPLETED,
      overdueCount,
      completionRate: donePercentage,
    },
  };
}
