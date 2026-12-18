import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
} from './helpers/testDb.js';

describe('Shared Modules: Attachments, Notifications, Announcements, Resource Requests & Audit Logs', () => {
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

  it('handles attachment upload, authorized download, private-task download denial, and cleanup', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Admin',
      email: 'att-admin@org.dev',
      workspaceName: 'Files WS',
      workspaceSlug: 'files-ws',
    });
    const wsId = workspace._id.toString();

    const m1 = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Member 1',
      email: 'm1@org.dev',
      password: 'Password123',
    });
    await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Member 2',
      email: 'm2@org.dev',
      password: 'Password123',
    });

    const m1Agent = request.agent(app);
    await m1Agent.post('/api/auth/login').send({ email: 'm1@org.dev', password: 'Password123' });
    await m1Agent.post('/api/auth/change-password').send({ currentPassword: 'Password123', newPassword: 'Password123' });
    const m2Agent = request.agent(app);
    await m2Agent.post('/api/auth/login').send({ email: 'm2@org.dev', password: 'Password123' });
    await m2Agent.post('/api/auth/change-password').send({ currentPassword: 'Password123', newPassword: 'Password123' });

    const proj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Attachment Proj',
      key: 'ATT',
    });
    const projId = proj.body.project._id;

    const task = await adminAgent
      .post(`/api/workspaces/${wsId}/projects/${projId}/tasks`)
      .send({ title: 'Task with spec', assigneeId: m1.body.member.user._id });
    const taskId = task.body.task._id;

    // Invalid extension blocked -> 400
    const badUpload = await m1Agent
      .post(`/api/workspaces/${wsId}/attachments`)
      .field('taskId', taskId)
      .attach('file', Buffer.from('binary'), 'malware.exe');
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('INVALID_FILE_TYPE');

    // Valid upload by assigned Member 1 -> 201
    const upload = await m1Agent
      .post(`/api/workspaces/${wsId}/attachments`)
      .field('taskId', taskId)
      .attach('file', Buffer.from('ProjectFlow attachment content'), 'spec.txt');
    expect(upload.status).toBe(201);
    const attId = upload.body.attachment._id;

    // Member 1 can download -> 200
    const dl1 = await m1Agent.get(`/api/workspaces/${wsId}/attachments/${attId}/download`);
    expect(dl1.status).toBe(200);
    expect(dl1.text).toContain('ProjectFlow attachment content');

    // Member 2 (unrelated member) cannot download private task attachment -> 403
    const dl2 = await m2Agent.get(`/api/workspaces/${wsId}/attachments/${attId}/download`);
    expect(dl2.status).toBe(403);

    // Delete attachment -> 200
    const del = await m1Agent.delete(`/api/workspaces/${wsId}/attachments/${attId}`);
    expect(del.status).toBe(200);
  });

  it('syncs deadline notifications, supports announcements, resource requests, comment replies, and audit logs', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Admin',
      email: 'notif-admin@org.dev',
      workspaceName: 'Ops WS',
      workspaceSlug: 'ops-ws',
    });
    const wsId = workspace._id.toString();

    const tl = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Lead',
      email: 'lead@ops.dev',
      password: 'Password123',
    });
    const dev = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev',
      email: 'dev@ops.dev',
      password: 'Password123',
    });

    const tlAgent = request.agent(app);
    await tlAgent.post('/api/auth/login').send({ email: 'lead@ops.dev', password: 'Password123' });
    await tlAgent.post('/api/auth/change-password').send({ currentPassword: 'Password123', newPassword: 'Password123' });
    const devAgent = request.agent(app);
    await devAgent.post('/api/auth/login').send({ email: 'dev@ops.dev', password: 'Password123' });
    await devAgent.post('/api/auth/change-password').send({ currentPassword: 'Password123', newPassword: 'Password123' });

    const team = await adminAgent.post(`/api/workspaces/${wsId}/teams`).send({
      name: 'Ops Team',
      leadId: tl.body.member.user._id,
      memberIds: [dev.body.member.user._id],
    });
    const teamId = team.body.team._id;

    const proj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Ops Proj',
      key: 'OPS',
      teamIds: [teamId],
      teamLeadIds: [tl.body.member.user._id],
    });
    const projId = proj.body.project._id;

    // Task due in 6 hours triggers DEADLINE_APPROACHING notification on /notifications sync
    const dueSoon = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const taskRes = await adminAgent
      .post(`/api/workspaces/${wsId}/projects/${projId}/tasks`)
      .send({
        title: 'Urgent due soon task',
        assigneeId: dev.body.member.user._id,
        dueDate: dueSoon,
      });
    const taskId = taskRes.body.task._id;

    const notifs = await devAgent.get(`/api/workspaces/${wsId}/notifications`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.unreadCount).toBeGreaterThanOrEqual(2); // TASK_ASSIGNED + DEADLINE_APPROACHING
    const firstNotifId = notifs.body.notifications[0]._id;

    const markOne = await devAgent.patch(
      `/api/workspaces/${wsId}/notifications/${firstNotifId}/read`
    );
    expect(markOne.status).toBe(200);
    expect(markOne.body.notification.isRead).toBe(true);

    const markAll = await devAgent.post(`/api/workspaces/${wsId}/notifications/read-all`);
    expect(markAll.status).toBe(200);

    const afterReadAll = await devAgent.get(`/api/workspaces/${wsId}/notifications`);
    expect(afterReadAll.body.unreadCount).toBe(0);

    // Comment replies & edit
    const c1 = await devAgent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/comments`)
      .send({ body: 'Initial note' });
    expect(c1.status).toBe(201);

    const c2 = await tlAgent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/comments`)
      .send({ body: 'Reply from lead', parentCommentId: c1.body.comment._id });
    expect(c2.status).toBe(201);
    expect(c2.body.comment.parentCommentId).toBe(c1.body.comment._id);

    // Announcements RBAC
    expect(
      (
        await devAgent
          .post(`/api/workspaces/${wsId}/announcements`)
          .send({ scope: 'WORKSPACE', title: 'Nope', body: 'Blocked' })
      ).status
    ).toBe(403);

    const tlAnn = await tlAgent.post(`/api/workspaces/${wsId}/announcements`).send({
      scope: 'TEAM',
      teamId,
      title: 'Team Sync',
      body: 'Standup at 10 AM',
    });
    expect(tlAnn.status).toBe(201);

    // Resource requests
    const reqCreate = await tlAgent.post(`/api/workspaces/${wsId}/resource-requests`).send({
      projectId: projId,
      teamId,
      type: 'ADDITIONAL_RESOURCE',
      title: 'Need 1 more backend dev',
      description: 'Sprint backlog increased.',
    });
    expect(reqCreate.status).toBe(201);

    const reqApprove = await adminAgent
      .patch(`/api/workspaces/${wsId}/resource-requests/${reqCreate.body.request._id}`)
      .send({ status: 'APPROVED', resolutionNote: 'Approved for next sprint' });
    expect(reqApprove.status).toBe(200);
    expect(reqApprove.body.request.status).toBe('APPROVED');

    // Audit log
    const audit = await adminAgent.get(`/api/workspaces/${wsId}/activity`);
    expect(audit.status).toBe(200);
    expect(audit.body.activities.length).toBeGreaterThanOrEqual(4);
  });
});
