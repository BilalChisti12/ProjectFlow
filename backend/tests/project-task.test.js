import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
  createPersistedUser,
  loginActivatedAgent,
} from './helpers/testDb.js';

describe('Projects, Tasks, Comments, Activity & Dashboard APIs', () => {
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

  it('creates client projects with Admin role assignments, rejects duplicate keys, and generates concurrent atomic task keys', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Admin',
      email: 'admin@example.com',
      workspaceName: 'Core Engineering',
      workspaceSlug: 'core-eng',
    });
    const wsId = workspace._id.toString();

    const pmEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Meera Nair',
      email: 'pm-core@example.com',
      password: 'Password123',
    });
    const tlEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Rohan Verma',
      email: 'tl-core@example.com',
      password: 'Password123',
    });
    const devEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Arjun Dev',
      email: 'dev@example.com',
      password: 'Password123',
    });
    const outsider = await createPersistedUser({ name: 'Outsider', email: 'outsider@example.com' });

    const { agent: pmAgent } = await loginActivatedAgent(app, { email: 'pm-core@example.com' });
    const { agent: tlAgent } = await loginActivatedAgent(app, { email: 'tl-core@example.com' });
    const { agent: devAgent } = await loginActivatedAgent(app, { email: 'dev@example.com' });
    const pmUser = pmEmp.body.member.user;
    const tlUser = tlEmp.body.member.user;
    const devUser = devEmp.body.member.user;

    // MEMBER and PM (by default) cannot create projects -> 403
    expect(
      (
        await devAgent
          .post(`/api/workspaces/${wsId}/projects`)
          .send({ name: 'Unauthorized Project', key: 'UNAUTH' })
      ).status
    ).toBe(403);
    expect(
      (
        await pmAgent
          .post(`/api/workspaces/${wsId}/projects`)
          .send({ name: 'PM Intake Blocked', key: 'PMBLK' })
      ).status
    ).toBe(403);

    // ADMIN creates client project and assigns PM, Team Lead, and Team Member
    const projRes = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Platform API',
      clientName: 'ProjectFlow Cloud Health',
      key: 'pf',
      description: 'MERN core platform',
      managerId: pmUser._id,
      teamLeadIds: [tlUser._id],
      memberIds: [devUser._id],
    });
    expect(projRes.status).toBe(201);
    expect(projRes.body.project.key).toBe('PF');
    expect(projRes.body.project.clientName).toBe('ProjectFlow Cloud Health');
    expect(projRes.body.project.memberIds).toHaveLength(1);
    const projectId = projRes.body.project._id;

    // PM cannot reassign Team Leads or Team Members on project -> 403
    expect(
      (
        await pmAgent
          .patch(`/api/workspaces/${wsId}/projects/${projectId}`)
          .send({ memberIds: [] })
      ).status
    ).toBe(403);

    // PM, Team Lead, and Member all receive PROJECT_ASSIGNED notifications
    const [pmNotifs, tlNotifs, devNotifs] = await Promise.all([
      pmAgent.get(`/api/workspaces/${wsId}/notifications`),
      tlAgent.get(`/api/workspaces/${wsId}/notifications`),
      devAgent.get(`/api/workspaces/${wsId}/notifications`),
    ]);
    expect(pmNotifs.body.notifications.some((n) => n.type === 'PROJECT_ASSIGNED')).toBe(true);
    expect(tlNotifs.body.notifications.some((n) => n.type === 'PROJECT_ASSIGNED')).toBe(true);
    expect(devNotifs.body.notifications.some((n) => n.type === 'PROJECT_ASSIGNED')).toBe(true);

    // Searching projects by client name matches client project
    const clientSearch = await adminAgent
      .get(`/api/workspaces/${wsId}/projects`)
      .query({ q: 'ProjectFlow Cloud' });
    expect(clientSearch.status).toBe(200);
    expect(clientSearch.body.data).toHaveLength(1);

    // Per-project role is scoped strictly to each project:
    // pmUser is PM on PF, but Member on SEC2 (so cannot manage SEC2!)
    const secProj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Second Client Portal',
      clientName: 'ProjectFlow Ops',
      key: 'SEC2',
      managerId: tlUser._id,
      memberIds: [pmUser._id],
    });
    expect(secProj.status).toBe(201);
    const secProjId = secProj.body.project._id;

    const pmOnPf = await pmAgent.get(`/api/workspaces/${wsId}/projects/${projectId}`);
    expect(pmOnPf.body.project.myProjectRole).toBe('PROJECT_MANAGER');
    const pmOnSec2 = await pmAgent.get(`/api/workspaces/${wsId}/projects/${secProjId}`);
    expect(pmOnSec2.body.project.myProjectRole).toBe('MEMBER');

    expect(
      (
        await pmAgent
          .post(`/api/workspaces/${wsId}/projects/${secProjId}/tasks`)
          .send({ title: 'Should fail on SEC2 where pmUser is MEMBER' })
      ).status
    ).toBe(403);

    // Duplicate project key in same workspace -> 409
    const dupProj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Duplicate Key',
      key: 'PF',
    });
    expect(dupProj.status).toBe(409);
    expect(dupProj.body.error.code).toBe('PROJECT_KEY_EXISTS');

    // Assigning outsider outside workspace -> 400
    const badAssignee = await adminAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Assign to outsider',
        assigneeId: outsider._id,
      });
    expect(badAssignee.status).toBe(400);
    expect(badAssignee.body.error.code).toBe('ASSIGNEE_NOT_IN_WORKSPACE');

    // MEMBER cannot create top-level tasks -> 403
    const memberCreateTask = await devAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({ title: 'Unauthorized member task' });
    expect(memberCreateTask.status).toBe(403);

    // Concurrent task creation by Admin/PM generates unique sequential keys PF-1, PF-2, PF-3
    const [t1, t2, t3] = await Promise.all([
      adminAgent.post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`).send({
        title: 'Setup auth routes',
        assigneeId: devUser._id,
        priority: 'HIGH',
      }),
      adminAgent.post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`).send({
        title: 'Build Kanban columns',
        priority: 'MEDIUM',
      }),
      adminAgent.post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`).send({
        title: 'Verify regex .*?+ search',
        assigneeId: devUser._id,
        priority: 'URGENT',
      }),
    ]);

    expect([t1.status, t2.status, t3.status]).toEqual([201, 201, 201]);
    const keys = [t1.body.task.taskKey, t2.body.task.taskKey, t3.body.task.taskKey].sort();
    expect(keys).toEqual(['PF-1', 'PF-2', 'PF-3']);

    // Regex special chars in search query are escaped safely and do not crash
    const invalidRegexChars = await devAgent
      .get(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .query({ q: '.*?+([' });
    expect(invalidRegexChars.status).toBe(200);
    expect(invalidRegexChars.body.data).toHaveLength(0);

    const literalRegexSearch = await devAgent
      .get(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .query({ q: '.*?+' });
    expect(literalRegexSearch.status).toBe(200);
    expect(literalRegexSearch.body.data).toHaveLength(1);
    expect(literalRegexSearch.body.data[0].title).toBe('Verify regex .*?+ search');
  });

  it('tracks task move, completedAt, comments, activities, dashboard aggregations, and archived blocks', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Org Admin',
      email: 'org-admin@example.com',
      workspaceName: 'Product Delivery',
      workspaceSlug: 'product-delivery',
    });
    const wsId = workspace._id.toString();

    const pmEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Project Manager',
      email: 'pm@example.com',
      password: 'Password123',
    });
    const qaEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'QA Tester',
      email: 'qa@example.com',
      password: 'Password123',
    });
    const pmUser = pmEmp.body.member.user;
    const qaUser = qaEmp.body.member.user;
    const qaMemberId = qaEmp.body.member._id;

    const { agent: pmAgent } = await loginActivatedAgent(app, { email: 'pm@example.com' });
    const { agent: qaAgent } = await loginActivatedAgent(app, { email: 'qa@example.com' });

    const projRes = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Release v1',
      clientName: 'Client Beta',
      key: 'REL',
      managerId: pmUser._id,
      memberIds: [qaUser._id],
    });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.project._id;

    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const task1Res = await pmAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Write smoke suite',
        assigneeId: qaUser._id,
        dueDate: pastDue,
        priority: 'HIGH',
      });
    const task1Id = task1Res.body.task._id;

    const task2Res = await pmAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Deploy staging',
        assigneeId: pmUser._id,
      });
    const task2Id = task2Res.body.task._id;

    // Move task2 to COMPLETED -> sets completedAt and logs Activity
    const moveDone = await pmAgent
      .patch(`/api/workspaces/${wsId}/tasks/${task2Id}/move`)
      .send({ status: 'COMPLETED', targetIndex: 0 });
    expect(moveDone.status).toBe(200);
    expect(moveDone.body.task.status).toBe('COMPLETED');
    expect(moveDone.body.task.completedAt).toBeTruthy();

    // QA adds comment and checks task details
    const commentRes = await qaAgent
      .post(`/api/workspaces/${wsId}/tasks/${task1Id}/comments`)
      .send({ body: 'Reproduced regression on staging.' });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.comment._id;

    const detailsRes = await qaAgent.get(`/api/workspaces/${wsId}/tasks/${task1Id}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.comments).toHaveLength(1);
    expect(detailsRes.body.activities.length).toBeGreaterThanOrEqual(1);

    // PM Dashboard aggregations match real DB state
    const pmDashRes = await pmAgent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(pmDashRes.status).toBe(200);
    expect(pmDashRes.body.summary).toMatchObject({
      totalProjects: 1,
      activeProjects: 1,
      totalTasks: 2,
      overdueCount: 1,
      donePercentage: 50,
    });
    expect(pmDashRes.body.statusCounts).toEqual({
      BACKLOG: 0,
      TODO: 1,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      CHANGES_REQUESTED: 0,
      COMPLETED: 1,
      BLOCKED: 0,
    });
    expect(pmDashRes.body.overdueTasks).toHaveLength(1);

    // Member Dashboard scopes to QA's own assigned tasks
    const qaDashRes = await qaAgent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(qaDashRes.status).toBe(200);
    expect(qaDashRes.body.myTasks).toHaveLength(1);
    expect(qaDashRes.body.overdueTasks).toHaveLength(1);

    // Removing QA member by Admin unassigns task1
    const removeQa = await adminAgent.delete(`/api/workspaces/${wsId}/members/${qaMemberId}`);
    expect(removeQa.status).toBe(200);

    const task1AfterRemoval = await pmAgent.get(`/api/workspaces/${wsId}/tasks/${task1Id}`);
    expect(task1AfterRemoval.body.task.assigneeId).toBeNull();

    // Archiving project blocks further task creation/moves
    const archiveRes = await pmAgent
      .patch(`/api/workspaces/${wsId}/projects/${projectId}`)
      .send({ status: 'ARCHIVED' });
    expect(archiveRes.status).toBe(200);

    const blockedCreate = await pmAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({ title: 'Should fail' });
    expect(blockedCreate.status).toBe(409);
    expect(blockedCreate.body.error.code).toBe('PROJECT_ARCHIVED');

    // PM can delete comments on their project, but only Admin can delete the project itself
    const delComment = await pmAgent.delete(
      `/api/workspaces/${wsId}/comments/${commentId}`
    );
    expect(delComment.status).toBe(200);

    const pmDelBlocked = await pmAgent.delete(
      `/api/workspaces/${wsId}/projects/${projectId}`
    );
    expect(pmDelBlocked.status).toBe(403);

    const delProject = await adminAgent.delete(
      `/api/workspaces/${wsId}/projects/${projectId}`
    );
    expect(delProject.status).toBe(200);
  });

  it('prevents cross-workspace access to projects, tasks, comments, and dashboard (IDOR)', async () => {
    const { agent: userA, workspace: wsA } = await bootstrapAdminWorkspace(app, {
      name: 'Alice',
      email: 'alice@example.com',
      workspaceName: 'WS A',
      workspaceSlug: 'ws-a',
    });
    const { agent: userB, workspace: wsB } = await bootstrapAdminWorkspace(app, {
      name: 'Bob',
      email: 'bob@example.com',
      workspaceName: 'WS B',
      workspaceSlug: 'ws-b',
    });

    const wsAId = wsA._id.toString();
    const wsBId = wsB._id.toString();

    const projB = await userB.post(`/api/workspaces/${wsBId}/projects`).send({
      name: 'Secret Project',
      key: 'SEC',
    });
    const projBId = projB.body.project._id;

    const taskB = await userB
      .post(`/api/workspaces/${wsBId}/projects/${projBId}/tasks`)
      .send({ title: 'Confidential task' });
    const taskBId = taskB.body.task._id;

    // User A tries accessing Workspace B's resources using Workspace B ID -> 403
    expect((await userA.get(`/api/workspaces/${wsBId}/projects`)).status).toBe(403);
    expect((await userA.get(`/api/workspaces/${wsBId}/tasks/${taskBId}`)).status).toBe(403);
    expect((await userA.get(`/api/workspaces/${wsBId}/dashboard`)).status).toBe(403);

    // User A tries accessing Workspace B's project/task while passing Workspace A's ID -> 404
    expect((await userA.get(`/api/workspaces/${wsAId}/projects/${projBId}`)).status).toBe(404);
    expect((await userA.get(`/api/workspaces/${wsAId}/tasks/${taskBId}`)).status).toBe(404);
    expect(
      (
        await userA
          .patch(`/api/workspaces/${wsAId}/tasks/${taskBId}/move`)
          .send({ status: 'COMPLETED' })
      ).status
    ).toBe(404);

    // Invalid task status -> 400
    expect(
      (
        await userB
          .patch(`/api/workspaces/${wsBId}/tasks/${taskBId}/move`)
          .send({ status: 'UNKNOWN_COL' })
      ).status
    ).toBe(400);
  });

  it('enforces private-task isolation and comment RBAC between MEMBER users', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Lead',
      email: 'lead@example.com',
      workspaceName: 'RBAC WS',
      workspaceSlug: 'rbac-ws',
    });
    const wsId = workspace._id.toString();

    const dev1Emp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev One',
      email: 'dev1@example.com',
      password: 'Password123',
    });
    await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev Two',
      email: 'dev2@example.com',
      password: 'Password123',
    });
    const dev1User = dev1Emp.body.member.user;
    const { agent: dev1Agent } = await loginActivatedAgent(app, { email: 'dev1@example.com' });
    const { agent: dev2Agent } = await loginActivatedAgent(app, { email: 'dev2@example.com' });

    const proj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'RBAC Proj',
      key: 'RB',
      memberIds: [dev1User._id],
    });
    const projId = proj.body.project._id;

    const dev1Task = await adminAgent
      .post(`/api/workspaces/${wsId}/projects/${projId}/tasks`)
      .send({ title: 'Dev1 private task', assigneeId: dev1User._id });
    const taskId = dev1Task.body.task._id;

    const dev1Comment = await dev1Agent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/comments`)
      .send({ body: 'Dev1 comment' });
    const commentId = dev1Comment.body.comment._id;

    // Dev2 (another MEMBER) cannot read Dev1's private task, comment on it, or delete it -> 403
    expect(
      (await dev2Agent.get(`/api/workspaces/${wsId}/tasks/${taskId}`)).status
    ).toBe(403);
    expect(
      (await dev2Agent.delete(`/api/workspaces/${wsId}/comments/${commentId}`)).status
    ).toBe(403);
    expect(
      (await dev2Agent.delete(`/api/workspaces/${wsId}/tasks/${taskId}`)).status
    ).toBe(403);

    // Dev1 (author) CAN edit & delete their own comment -> 200
    expect(
      (
        await dev1Agent
          .patch(`/api/workspaces/${wsId}/comments/${commentId}`)
          .send({ body: 'Edited comment' })
      ).status
    ).toBe(200);
    expect(
      (await dev1Agent.delete(`/api/workspaces/${wsId}/comments/${commentId}`)).status
    ).toBe(200);
  });
});
