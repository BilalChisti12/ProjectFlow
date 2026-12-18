import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Project } from '../src/models/Project.js';
import { Task } from '../src/models/Task.js';
import { Team } from '../src/models/Team.js';
import { User } from '../src/models/User.js';
import { WorkspaceMember } from '../src/models/WorkspaceMember.js';
import { isOriginAllowed } from '../src/config/env.js';
import { verifyFileSignature } from '../src/utils/fileSignature.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
  createPersistedUser,
  loginAsAgent,
} from './helpers/testDb.js';

const app = createApp();

beforeAll(async () => {
  await connectTestDB();
});

beforeEach(async () => {
  await clearTestDB();
});

afterAll(async () => {
  await closeTestDB();
});

describe('Production Security, Scalability & Business Logic Hardening', () => {
  it('supports setup bootstrap with SETUP_TOKEN, upgrades legacy bcrypt hashes to scrypt on login, and executes password reset', async () => {
    const prevSetup = env.ENABLE_INITIAL_SETUP;
    const prevToken = env.SETUP_TOKEN;
    env.ENABLE_INITIAL_SETUP = true;
    env.SETUP_TOKEN = 'test-setup-secret-12345';

    try {
      const preStatus = await request(app).get('/api/auth/setup-status');
      expect(preStatus.status).toBe(200);
      expect(preStatus.body.initialized).toBe(false);
      expect(preStatus.body.setupEnabled).toBe(true);
      expect(preStatus.body.requiresSetupToken).toBe(true);

      const badTokenRes = await request(app).post('/api/auth/bootstrap').send({
        setupToken: 'wrong-token',
        workspaceName: 'Acme Corp',
        name: 'Root Admin',
        email: 'root@acme.test',
        password: 'Password123',
      });
      expect(badTokenRes.status).toBe(403);

      const okRes = await request(app).post('/api/auth/bootstrap').send({
        setupToken: 'test-setup-secret-12345',
        workspaceName: 'Acme Corp',
        name: 'Root Admin',
        email: 'root@acme.test',
        password: 'Password123',
      });
      expect(okRes.status).toBe(201);
      expect(okRes.body.user.email).toBe('root@acme.test');

      // Re-running bootstrap once initialized must reject with 409
      const secondRes = await request(app).post('/api/auth/bootstrap').send({
        setupToken: 'test-setup-secret-12345',
        workspaceName: 'Acme 2',
        name: 'Second Admin',
        email: 'second@acme.test',
        password: 'Password123',
      });
      expect(secondRes.status).toBe(409);
      expect(secondRes.body.error.code).toBe('ALREADY_INITIALIZED');
    } finally {
      env.ENABLE_INITIAL_SETUP = prevSetup;
      env.SETUP_TOKEN = prevToken;
    }

    // Legacy bcryptjs hash upgrades automatically to $scrypt$ on login
    const legacyHash = await bcrypt.hash('LegacyPass123', 4);
    await User.create({
      name: 'Legacy User',
      email: 'legacy@acme.test',
      passwordHash: legacyHash,
      isActive: true,
    });

    const { agent: legacyAgent } = await loginAsAgent(app, {
      email: 'legacy@acme.test',
      password: 'LegacyPass123',
    });

    const upgradedUser = await User.findOne({ email: 'legacy@acme.test' })
      .select('+passwordHash')
      .lean();
    expect(upgradedUser.passwordHash.startsWith('scrypt$')).toBe(true);

    // Password reset flow stores hashed token and revokes existing session tokenVersion
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'legacy@acme.test' });
    expect(forgotRes.status).toBe(200);

    const crypto = await import('crypto');
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await User.updateOne(
      { _id: upgradedUser._id },
      {
        $set: {
          resetPasswordTokenHash: tokenHash,
          resetPasswordExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      }
    );

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      token: rawToken,
      newPassword: 'NewPassword123',
    });
    expect(resetRes.status).toBe(200);

    // Old session cookie should now be invalidated due to tokenVersion increment
    const staleMe = await legacyAgent.get('/api/auth/me');
    expect(staleMe.status).toBe(401);

    // Replay of same reset token fails
    const replayRes = await request(app).post('/api/auth/reset-password').send({
      token: rawToken,
      newPassword: 'AnotherPassword123',
    });
    expect(replayRes.status).toBe(400);
  });

  it('prevents circular dependencies, stale review status on reopen, invalid extensions, nested comment replies, and disguised upload magic bytes', async () => {
    const { agent: adminAgent, workspace, user: adminUser } = await bootstrapAdminWorkspace(app, {
      name: 'Admin One',
      email: 'admin1@acme.test',
    });
    const workspaceId = workspace._id.toString();

    const empRes = await adminAgent.post(`/api/workspaces/${workspaceId}/employees`).send({
      name: 'Dev User',
      email: 'dev@acme.test',
      password: 'Password123',
    });
    expect(empRes.status).toBe(201);
    const devUserId = empRes.body.member.userId;

    const { agent: devAgent } = await loginAsAgent(app, {
      email: 'dev@acme.test',
      password: 'Password123',
    });
    await devAgent.post('/api/auth/change-password').send({
      currentPassword: 'Password123',
      newPassword: 'DevPassword123',
    });

    const projectRes = await adminAgent.post(`/api/workspaces/${workspaceId}/projects`).send({
      name: 'Core Platform',
      key: 'CORE',
      managerId: adminUser._id.toString(),
      memberIds: [devUserId],
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(projectRes.status).toBe(201);
    const projectId = projectRes.body.project._id;

    // Project date range validation (endDate < startDate rejected)
    const badProjDates = await adminAgent.post(`/api/workspaces/${workspaceId}/projects`).send({
      name: 'Invalid Project',
      key: 'BAD',
      startDate: '2026-06-01',
      endDate: '2026-05-01',
    });
    expect(badProjDates.status).toBe(400);

    // Circular dependencies: A -> B -> A must fail
    const tA = await adminAgent.post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`).send({
      title: 'Task A',
      assigneeId: devUserId,
    });
    const tB = await adminAgent.post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`).send({
      title: 'Task B',
      assigneeId: devUserId,
      dependencies: [tA.body.task._id],
    });
    const cycleRes = await adminAgent
      .patch(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}`)
      .send({ dependencies: [tB.body.task._id] });
    expect(cycleRes.status).toBe(400);
    expect(cycleRes.body.error.code).toBe('CIRCULAR_DEPENDENCY');

    // Moving task to COMPLETED and back to TODO resets reviewStatus from APPROVED to NONE
    await adminAgent
      .patch(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/move`)
      .send({ status: 'COMPLETED' });
    const reopened = await adminAgent
      .patch(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/move`)
      .send({ status: 'TODO' });
    expect(reopened.status).toBe(200);
    expect(reopened.body.task.reviewStatus).toBe('NONE');

    // Cannot request deadline extension on COMPLETED task or past date
    const pastExt = await devAgent
      .post(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/deadline-extension`)
      .send({ requestedDueDate: '2020-01-01', reason: 'Past date test' });
    expect(pastExt.status).toBe(400);
    expect(pastExt.body.error.code).toBe('INVALID_EXTENSION_DATE');

    await adminAgent
      .patch(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/move`)
      .send({ status: 'COMPLETED' });
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const completedExt = await devAgent
      .post(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/deadline-extension`)
      .send({ requestedDueDate: futureDate, reason: 'Done already' });
    expect(completedExt.status).toBe(400);
    expect(completedExt.body.error.code).toBe('TASK_ALREADY_COMPLETED');

    // Comments enforce 1-level nesting
    const c1 = await adminAgent
      .post(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/comments`)
      .send({ body: 'Root comment' });
    const c2 = await adminAgent
      .post(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/comments`)
      .send({ body: 'Reply comment', parentCommentId: c1.body.comment._id });
    expect(c2.status).toBe(201);

    const c3 = await adminAgent
      .post(`/api/workspaces/${workspaceId}/tasks/${tA.body.task._id}/comments`)
      .send({ body: 'Nested reply', parentCommentId: c2.body.comment._id });
    expect(c3.status).toBe(400);
    expect(c3.body.error.code).toBe('NESTED_REPLY_NOT_ALLOWED');

    // File magic-byte check rejects disguised binary pretending to be PNG
    expect(verifyFileSignature('.png', Buffer.from('MZfake_exe_binary_payload'))).toBe(false);
    expect(
      verifyFileSignature('.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))
    ).toBe(true);

    const badUpload = await adminAgent
      .post(`/api/workspaces/${workspaceId}/attachments`)
      .field('taskId', tA.body.task._id)
      .attach('file', Buffer.from('MZ_NOT_A_PNG_FILE'), {
        filename: 'payload.png',
        contentType: 'image/png',
      });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('INVALID_FILE_SIGNATURE');
  });

  it('removes project manager assignment on member removal, eliminates createdBy privilege escalation, and runs cron + aggregated reports cleanly', async () => {
    const { agent: adminAgent, workspace, user: adminUser } = await bootstrapAdminWorkspace(app, {
      name: 'Org Owner',
      email: 'owner@acme.test',
    });
    const workspaceId = workspace._id.toString();

    const pmUser = await createPersistedUser({ name: 'Former PM', email: 'pm@acme.test' });
    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: pmUser._id,
      role: 'EMPLOYEE',
      status: 'ACTIVE',
      isActive: true,
    });

    // Simulate a project originally created by pmUser, whose managerId was later reassigned to adminUser
    const project = await Project.create({
      workspaceId: workspace._id,
      name: 'Reassigned Project',
      key: 'REAS',
      createdBy: pmUser._id,
      managerId: adminUser._id,
    });
    await Team.create({
      workspaceId: workspace._id,
      name: 'Temp Team',
      createdBy: pmUser._id,
      leadId: adminUser._id,
    });

    const { agent: pmAgent } = await loginAsAgent(app, { email: 'pm@acme.test' });
    // Even though pmUser.createdBy matches, pmUser is no longer manager/member so access is denied
    const unauthProjRes = await pmAgent.get(`/api/workspaces/${workspaceId}/projects/${project._id}`);
    expect(unauthProjRes.status).toBe(403);

    // Reassign pmUser as managerId, create an overdue task, verify reports include projectId, then remove pmUser and check managerId cleared
    await Project.updateOne({ _id: project._id }, { $set: { managerId: pmUser._id } });
    await Task.create({
      workspaceId: workspace._id,
      projectId: project._id,
      taskNumber: 1,
      taskKey: 'REAS-1',
      title: 'Overdue Cron Task',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      assigneeId: pmUser._id,
      reporterId: adminUser._id,
      dueDate: new Date(Date.now() - 12 * 60 * 60 * 1000),
    });

    const reportRes = await adminAgent.get(`/api/workspaces/${workspaceId}/reports`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.overdueTasks[0].projectId).toBe(project._id.toString());

    const prevCron = env.CRON_SECRET;
    env.CRON_SECRET = 'cron-secret-value-for-test';
    try {
      const unauthCron = await request(app).post('/api/internal/cron/deadlines');
      expect(unauthCron.status).toBe(401);

      const okCron = await request(app)
        .post('/api/internal/cron/deadlines')
        .set('X-Cron-Secret', 'cron-secret-value-for-test');
      expect(okCron.status).toBe(200);
      expect(okCron.body.created).toBeGreaterThanOrEqual(1);
    } finally {
      env.CRON_SECRET = prevCron;
    }

    const pmMembership = await WorkspaceMember.findOne({ workspaceId: workspace._id, userId: pmUser._id }).lean();
    const delMember = await adminAgent.delete(`/api/workspaces/${workspaceId}/members/${pmMembership._id}`);
    expect(delMember.status).toBe(200);

    const updatedProject = await Project.findById(project._id).lean();
    expect(updatedProject.managerId).toBeNull();

    // Removed member can no longer access workspace APIs
    const afterRemove = await pmAgent.get(`/api/workspaces/${workspaceId}/dashboard`);
    expect(afterRemove.status).toBe(403);

    // Members API supports pagination metadata and lightweight options mode
    const pagedMembers = await adminAgent.get(`/api/workspaces/${workspaceId}/members?format=options&page=1&limit=10`);
    expect(pagedMembers.status).toBe(200);
    expect(pagedMembers.body.meta).toBeDefined();
    expect(Array.isArray(pagedMembers.body.members)).toBe(true);

    // Wildcard origin pattern helper allows explicitly configured origins cleanly
    expect(isOriginAllowed(env.corsOrigins[0])).toBe(true);
    expect(isOriginAllowed('https://malicious.evil.example')).toBe(false);
  });
});
