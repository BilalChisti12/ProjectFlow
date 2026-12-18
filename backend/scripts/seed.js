import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { hashPassword } from '../src/utils/password.js';
import { Activity } from '../src/models/Activity.js';
import { Announcement } from '../src/models/Announcement.js';
import { Comment } from '../src/models/Comment.js';
import { Milestone } from '../src/models/Milestone.js';
import { Notification } from '../src/models/Notification.js';
import { Project } from '../src/models/Project.js';
import { Task } from '../src/models/Task.js';
import { Team } from '../src/models/Team.js';
import { User } from '../src/models/User.js';
import { Workspace } from '../src/models/Workspace.js';
import { WorkspaceMember } from '../src/models/WorkspaceMember.js';

const SEED_WORKSPACE_NAME =
  (process.env.SEED_WORKSPACE_NAME || '').trim() || env.APP_NAME;
const SEED_WORKSPACE_SLUG =
  (process.env.SEED_WORKSPACE_SLUG || '').trim().toLowerCase() || 'primary-workspace';
const SEED_DEFAULT_PASSWORD = (process.env.SEED_DEFAULT_PASSWORD || '').trim();
const SEED_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
const SEED_PM_EMAIL = (process.env.SEED_PM_EMAIL || '').trim().toLowerCase();
const SEED_LEAD_EMAIL = (process.env.SEED_LEAD_EMAIL || '').trim().toLowerCase();
const SEED_DEV_EMAIL = (process.env.SEED_DEV_EMAIL || '').trim().toLowerCase();
const SEED_QA_EMAIL = (process.env.SEED_QA_EMAIL || '').trim().toLowerCase();

if (
  !SEED_DEFAULT_PASSWORD ||
  !SEED_ADMIN_EMAIL ||
  !SEED_PM_EMAIL ||
  !SEED_LEAD_EMAIL ||
  !SEED_DEV_EMAIL ||
  !SEED_QA_EMAIL
) {
  throw new Error(
    'SEED_DEFAULT_PASSWORD and all SEED_*_EMAIL variables must be set in backend/.env before running npm run seed'
  );
}

const DEMO_PASSWORD = SEED_DEFAULT_PASSWORD;
const ADMIN_EMAIL = SEED_ADMIN_EMAIL;
const PM_EMAIL = SEED_PM_EMAIL;
const LEAD_EMAIL = SEED_LEAD_EMAIL;
const DEV_EMAIL = SEED_DEV_EMAIL;
const QA_EMAIL = SEED_QA_EMAIL;

async function ensureUser({ name, email, jobTitle, department, avatarColor }, passwordHash) {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      name,
      email,
      passwordHash,
      jobTitle,
      department,
      avatarColor,
      isActive: true,
    });
  }
  return user;
}

async function seed() {
  await connectDB();
  await Workspace.syncIndexes();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const admin = await ensureUser(
    {
      name: 'Bilal Chisti',
      email: ADMIN_EMAIL,
      jobTitle: 'VP of Engineering',
      department: 'Engineering',
      avatarColor: '#4F46E5',
    },
    passwordHash
  );

  const pm = await ensureUser(
    {
      name: 'Meera Nair',
      email: PM_EMAIL,
      jobTitle: 'Senior Project Manager',
      department: 'Product',
      avatarColor: '#0EA5E9',
    },
    passwordHash
  );

  const lead = await ensureUser(
    {
      name: 'Rohan Verma',
      email: LEAD_EMAIL,
      jobTitle: 'Platform Team Lead',
      department: 'Engineering',
      avatarColor: '#8B5CF6',
    },
    passwordHash
  );

  const dev = await ensureUser(
    {
      name: 'Arjun Patel',
      email: DEV_EMAIL,
      jobTitle: 'Full-Stack Developer',
      department: 'Engineering',
      avatarColor: '#10B981',
    },
    passwordHash
  );

  const qa = await ensureUser(
    {
      name: 'Sara Khan',
      email: QA_EMAIL,
      jobTitle: 'QA Engineer',
      department: 'QA',
      avatarColor: '#F59E0B',
    },
    passwordHash
  );

  let workspace = await Workspace.findOne({ slug: SEED_WORKSPACE_SLUG });
  if (!workspace) {
    workspace = await Workspace.create({
      name: SEED_WORKSPACE_NAME,
      slug: SEED_WORKSPACE_SLUG,
      description: 'Multi-role engineering, QA, and product delivery organization.',
      createdBy: admin._id,
      orgSyncedAt: new Date(),
    });
  } else if (!workspace.orgSyncedAt) {
    await Workspace.updateOne(
      { _id: workspace._id },
      { $set: { orgSyncedAt: new Date() } }
    );
  }

  const memberships = [
    { userId: admin._id, role: 'ADMIN', department: 'Engineering' },
    { userId: pm._id, role: 'EMPLOYEE', department: 'Product' },
    { userId: lead._id, role: 'EMPLOYEE', department: 'Engineering' },
    { userId: dev._id, role: 'EMPLOYEE', department: 'Engineering' },
    { userId: qa._id, role: 'EMPLOYEE', department: 'QA' },
  ];

  for (const item of memberships) {
    await WorkspaceMember.updateOne(
      { workspaceId: workspace._id, userId: item.userId },
      {
        $set: {
          role: item.role,
          department: item.department,
          status: 'ACTIVE',
          isActive: true,
        },
        $setOnInsert: {
          workspaceId: workspace._id,
          userId: item.userId,
        },
      },
      { upsert: true }
    );
  }

  const existingTeams = await Team.countDocuments({ workspaceId: workspace._id });
  const existingProjects = await Project.countDocuments({ workspaceId: workspace._id });

  // Migrate any earlier seed's legacy DONE status cleanly to COMPLETED without destroying user data
  await Task.updateMany(
    { workspaceId: workspace._id, status: 'DONE' },
    { $set: { status: 'COMPLETED', reviewStatus: 'APPROVED', progress: 100 } }
  );

  // Ensure seeded teams exist even when migrating an earlier 3-role workspace
  let coreTeam = await Team.findOne({ workspaceId: workspace._id, name: 'Core Platform Team' });
  if (!coreTeam) {
    coreTeam = await Team.create({
      workspaceId: workspace._id,
      name: 'Core Platform Team',
      description: 'Backend APIs, RBAC enforcement, and React workspace portals.',
      department: 'Engineering',
      leadId: lead._id,
      memberIds: [dev._id, qa._id],
      createdBy: admin._id,
    });
  }

  let qaTeam = await Team.findOne({ workspaceId: workspace._id, name: 'QA & Release Team' });
  if (!qaTeam) {
    qaTeam = await Team.create({
      workspaceId: workspace._id,
      name: 'QA & Release Team',
      description: 'Integration verification and production release checks.',
      department: 'QA',
      leadId: lead._id,
      memberIds: [qa._id],
      createdBy: admin._id,
    });
  }

  // Safely backfill hierarchy fields on pre-existing seeded projects if they predate 4-role fields
  if (existingProjects > 0) {
    await Project.updateMany(
      { workspaceId: workspace._id, managerId: null },
      {
        $set: {
          managerId: pm._id,
          teamIds: [coreTeam._id],
          teamLeadIds: [lead._id],
          memberIds: [dev._id, qa._id],
        },
      }
    );
  }

  if (existingTeams > 0 && existingProjects > 0) {
    logger.info('Seed already populated for 4-role workspace "projectflow"');
    await disconnectDB();
    return;
  }

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  if (existingProjects === 0) {
    const projectPf = await Project.create({
      workspaceId: workspace._id,
      key: 'PF',
      name: 'ProjectFlow 4-Role Portal',
      clientName: 'ProjectFlow Cloud',
      description: 'Complete role-based portals for Admin, PM, Team Lead, and Members.',
      objectives: [
        'Deliver 4 distinct role-based portals with backend RBAC enforcement',
        'Support full 7-status task review workflow and notifications',
      ],
      status: 'ACTIVE',
      priority: 'HIGH',
      managerId: pm._id,
      teamIds: [coreTeam._id],
      teamLeadIds: [lead._id],
      memberIds: [dev._id, qa._id],
      startDate: new Date(now - 7 * dayMs),
      endDate: new Date(now + 10 * dayMs),
      deadline: new Date(now + 10 * dayMs),
      nextTaskSeq: 7,
      createdBy: admin._id,
    });

    const projectApi = await Project.create({
      workspaceId: workspace._id,
      key: 'API',
      name: 'Security & Audit Hardening',
      clientName: 'ProjectFlow Security',
      description: 'Granular permissions, audit logging, and attachment validation.',
      objectives: ['Zero cross-tenant data leakage', 'Complete CSV report exports'],
      status: 'ACTIVE',
      priority: 'URGENT',
      managerId: pm._id,
      teamIds: [qaTeam._id],
      teamLeadIds: [lead._id],
      memberIds: [qa._id],
      startDate: new Date(now - 5 * dayMs),
      endDate: new Date(now + 3 * dayMs),
      deadline: new Date(now + 3 * dayMs),
      nextTaskSeq: 3,
      createdBy: admin._id,
    });

    await Milestone.insertMany([
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        title: 'RBAC & Backend APIs Complete',
        description: 'All 4 roles and resource guards verified.',
        dueDate: new Date(now - dayMs),
        status: 'COMPLETED',
        completedAt: new Date(now - dayMs),
        createdBy: pm._id,
      },
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        title: 'Role Portals & Review UI Release',
        description: 'Admin, PM, Team Lead, and Member portals integrated.',
        dueDate: new Date(now + 5 * dayMs),
        status: 'IN_PROGRESS',
        createdBy: pm._id,
      },
      {
        workspaceId: workspace._id,
        projectId: projectApi._id,
        title: 'Security Penetration & QA Sign-Off',
        description: 'Negative isolation and review workflow checks.',
        dueDate: new Date(now + 2 * dayMs),
        status: 'PLANNED',
        createdBy: pm._id,
      },
    ]);

    const pf1 = await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      taskNumber: 1,
      taskKey: 'PF-1',
      title: 'Implement HttpOnly JWT cookie auth and deactivation guard',
      description: 'Verify login, register, tokenVersion rotation, and account deactivation.',
      status: 'COMPLETED',
      priority: 'HIGH',
      progress: 100,
      position: 1000,
      assigneeId: dev._id,
      reporterId: pm._id,
      dueDate: new Date(now - 2 * dayMs),
      completedAt: new Date(now - dayMs),
      reviewStatus: 'APPROVED',
      reviewedBy: lead._id,
      reviewNotes: 'Approved after Vitest auth checks passed.',
    });

    const pf2 = await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      taskNumber: 2,
      taskKey: 'PF-2',
      title: 'Build Team Lead task review & approval workflow',
      description: 'Review queue for IN_REVIEW tasks with approve/request-changes feedback.',
      status: 'IN_REVIEW',
      priority: 'HIGH',
      progress: 90,
      position: 1000,
      assigneeId: dev._id,
      reporterId: lead._id,
      dueDate: new Date(now + 12 * 60 * 60 * 1000),
      reviewStatus: 'PENDING_REVIEW',
    });

    await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      parentTaskId: pf2._id,
      taskNumber: 3,
      taskKey: 'PF-3',
      title: 'Add comment reply threading on task details',
      description: 'Support parentCommentId replies and notification triggers.',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      progress: 60,
      position: 1000,
      assigneeId: dev._id,
      reporterId: lead._id,
      dueDate: new Date(now + 3 * dayMs),
    });

    await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      taskNumber: 4,
      taskKey: 'PF-4',
      title: 'Verify overdue task highlights & notifications',
      description: 'Ensure overdue tasks surface clearly in PM and Member portals.',
      status: 'TODO',
      priority: 'URGENT',
      progress: 0,
      position: 1000,
      assigneeId: qa._id,
      reporterId: lead._id,
      dueDate: new Date(now - dayMs),
    });

    const pf5 = await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      taskNumber: 5,
      taskKey: 'PF-5',
      title: 'Resolve external S3 attachment policy question',
      description: 'Blocked awaiting storage retention confirmation.',
      status: 'BLOCKED',
      priority: 'HIGH',
      progress: 25,
      position: 1000,
      assigneeId: lead._id,
      reporterId: pm._id,
      blockedReason: 'Confirming local disk vs cloud attachment retention rules.',
      dueDate: new Date(now + 2 * dayMs),
    });

    await Task.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      teamId: coreTeam._id,
      dependencies: [pf2._id],
      taskNumber: 6,
      taskKey: 'PF-6',
      title: 'Run final end-to-end portal regression suite',
      description: 'Depends on PF-2 review completion.',
      status: 'BACKLOG',
      priority: 'MEDIUM',
      progress: 0,
      position: 1000,
      assigneeId: qa._id,
      reporterId: pm._id,
      dueDate: new Date(now + 6 * dayMs),
    });

    await Task.insertMany([
      {
        workspaceId: workspace._id,
        projectId: projectApi._id,
        teamId: qaTeam._id,
        taskNumber: 1,
        taskKey: 'API-1',
        title: 'Verify cross-workspace and private-task IDOR guards',
        description: 'Confirm Members cannot read unrelated employees private tasks.',
        status: 'COMPLETED',
        priority: 'URGENT',
        progress: 100,
        position: 1000,
        assigneeId: qa._id,
        reporterId: pm._id,
        completedAt: new Date(now - dayMs),
        reviewStatus: 'APPROVED',
        reviewedBy: lead._id,
      },
      {
        workspaceId: workspace._id,
        projectId: projectApi._id,
        teamId: qaTeam._id,
        taskNumber: 2,
        taskKey: 'API-2',
        title: 'Validate CSV report exports across Admin & PM portals',
        description: 'Check CSV export formatting and formula-injection escaping.',
        status: 'CHANGES_REQUESTED',
        priority: 'HIGH',
        progress: 75,
        position: 1000,
        assigneeId: qa._id,
        reporterId: lead._id,
        reviewStatus: 'CHANGES_REQUESTED',
        reviewedBy: lead._id,
        reviewNotes: 'Please include overdue column in CSV export.',
        dueDate: new Date(now + 2 * dayMs),
      },
    ]);

    await Comment.create({
      workspaceId: workspace._id,
      projectId: projectPf._id,
      taskId: pf2._id,
      authorId: dev._id,
      body: 'Submitted PF-2 for Team Lead review with full status transition tests.',
    });

    await Announcement.insertMany([
      {
        workspaceId: workspace._id,
        authorId: admin._id,
        scope: 'WORKSPACE',
        title: 'Q4 4-Role Portal Rollout',
        body: 'All teams are now operating under the 4-role workflow: Admin -> PM -> Team Lead -> Members.',
      },
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        authorId: pm._id,
        scope: 'PROJECT',
        title: 'Sprint Review on Friday',
        body: 'Please ensure all IN_REVIEW tasks are reviewed by Team Leads before Friday 4 PM.',
      },
    ]);

    await Notification.insertMany([
      {
        workspaceId: workspace._id,
        recipientId: lead._id,
        actorId: dev._id,
        type: 'REVIEW_SUBMITTED',
        title: 'Task ready for review: PF-2',
        message: 'Arjun Patel submitted "Build Team Lead task review & approval workflow" for review.',
        entityType: 'TASK',
        entityId: pf2._id,
        link: `projects/${projectPf._id}/board?task=${pf2._id}`,
      },
      {
        workspaceId: workspace._id,
        recipientId: dev._id,
        actorId: lead._id,
        type: 'REVIEW_APPROVED',
        title: 'Task approved: PF-1',
        message: 'Rohan Verma approved "Implement HttpOnly JWT cookie auth and deactivation guard".',
        entityType: 'TASK',
        entityId: pf1._id,
        link: `projects/${projectPf._id}/board?task=${pf1._id}`,
      },
    ]);

    await Activity.insertMany([
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        actorId: admin._id,
        actorName: admin.name,
        action: 'PROJECT_CREATED',
        summary: 'created project PF (ProjectFlow 4-Role Portal)',
      },
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        taskId: pf1._id,
        actorId: lead._id,
        actorName: lead.name,
        action: 'TASK_APPROVED',
        summary: 'approved PF-1 (marked Completed)',
      },
      {
        workspaceId: workspace._id,
        projectId: projectPf._id,
        taskId: pf5._id,
        actorId: lead._id,
        actorName: lead.name,
        action: 'TASK_BLOCKED',
        summary: 'escalated blocked task PF-5',
      },
    ]);
  }

  logger.info(`Seed completed for 4-role workspace "${SEED_WORKSPACE_SLUG}"`, {
    accounts: [ADMIN_EMAIL, PM_EMAIL, LEAD_EMAIL, DEV_EMAIL, QA_EMAIL],
  });

  await disconnectDB();
}

seed().catch(async (err) => {
  logger.error('Seed script failed', { message: err.message });
  await disconnectDB();
  process.exit(1);
});
