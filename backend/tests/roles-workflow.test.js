import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
  loginActivatedAgent,
} from './helpers/testDb.js';

describe('4-Role Hierarchy, Lifecycle Workflow, Isolation & Governance', () => {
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

  it('executes complete Admin -> PM -> Team Lead -> Member -> Review -> Approval workflow', async () => {
    // 1. Admin workspace exists and Admin provisions PM, Team Lead, Member 1, Member 2
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Boss Admin',
      email: 'boss@org.dev',
      workspaceName: 'ProjectFlow Core',
      workspaceSlug: 'pf-core',
    });
    const wsId = workspace._id.toString();

    const pmCreate = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'PM One',
      email: 'pm1@org.dev',
      password: 'Password123',
      department: 'Product',
    });
    expect(pmCreate.status).toBe(201);
    expect(pmCreate.body.member.role).toBe('EMPLOYEE');
    const pmUser = pmCreate.body.member.user;

    const pm2Create = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'PM Two',
      email: 'pm2@org.dev',
      password: 'Password123',
      department: 'Product',
    });
    expect(pm2Create.status).toBe(201);

    const tlCreate = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Team Lead One',
      email: 'tl1@org.dev',
      password: 'Password123',
      department: 'Engineering',
    });
    expect(tlCreate.status).toBe(201);
    const tlUser = tlCreate.body.member.user;

    const tl2Create = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Unrelated Lead',
      email: 'tl2@org.dev',
      password: 'Password123',
      department: 'QA',
    });
    expect(tl2Create.status).toBe(201);

    const m1Create = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev Member 1',
      email: 'dev1@org.dev',
      password: 'Password123',
      department: 'Engineering',
    });
    const m1User = m1Create.body.member.user;

    const m2Create = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev Member 2',
      email: 'dev2@org.dev',
      password: 'Password123',
      department: 'Engineering',
    });
    const m2User = m2Create.body.member.user;

    const { agent: pm1Agent } = await loginActivatedAgent(app, { email: 'pm1@org.dev' });
    const { agent: pm2Agent } = await loginActivatedAgent(app, { email: 'pm2@org.dev' });
    const { agent: tl1Agent } = await loginActivatedAgent(app, { email: 'tl1@org.dev' });
    const { agent: tl2Agent } = await loginActivatedAgent(app, { email: 'tl2@org.dev' });
    const { agent: m1Agent } = await loginActivatedAgent(app, { email: 'dev1@org.dev' });
    const { agent: m2Agent } = await loginActivatedAgent(app, { email: 'dev2@org.dev' });

    // 2. Admin creates Team A (lead: tl1, members: m1) & Team B (lead: tl2, members: m2)
    const teamA = await adminAgent.post(`/api/workspaces/${wsId}/teams`).send({
      name: 'Backend Team',
      department: 'Engineering',
      leadId: tlUser._id,
      memberIds: [m1User._id],
    });
    expect(teamA.status).toBe(201);
    const teamAId = teamA.body.team._id;

    const teamB = await adminAgent.post(`/api/workspaces/${wsId}/teams`).send({
      name: 'QA Team',
      department: 'QA',
      leadId: tl2Create.body.member.user._id,
      memberIds: [m2User._id],
    });
    expect(teamB.status).toBe(201);
    const teamBId = teamB.body.team._id;

    // 3. Admin creates project and assigns PM1, Team A, Team Lead 1
    const projRes = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Core Platform',
      key: 'CORE',
      managerId: pmUser._id,
      teamIds: [teamAId],
      teamLeadIds: [tlUser._id],
      priority: 'HIGH',
    });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.project._id;

    // PM2 (unrelated PM) cannot access or modify Project CORE -> 403
    expect(
      (await pm2Agent.get(`/api/workspaces/${wsId}/projects/${projectId}`)).status
    ).toBe(403);
    expect(
      (
        await pm2Agent
          .patch(`/api/workspaces/${wsId}/projects/${projectId}`)
          .send({ name: 'Hijacked' })
      ).status
    ).toBe(403);

    // TL2 (unrelated Team Lead) cannot access Team A or Project CORE -> 403
    expect(
      (await tl2Agent.get(`/api/workspaces/${wsId}/teams/${teamAId}`)).status
    ).toBe(403);
    expect(
      (await tl2Agent.get(`/api/workspaces/${wsId}/projects/${projectId}`)).status
    ).toBe(403);
    // TL1 cannot access Team B -> 403
    expect(
      (await tl1Agent.get(`/api/workspaces/${wsId}/teams/${teamBId}`)).status
    ).toBe(403);

    // 4. PM1 creates Milestone & Major Task assigned to TL1
    const msRes = await pm1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/milestones`)
      .send({
        title: 'Sprint 1 Gate',
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
      });
    expect(msRes.status).toBe(201);

    const majorTaskRes = await pm1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Deliver Role Auth Engine',
        teamId: teamAId,
        assigneeId: tlUser._id,
        priority: 'HIGH',
      });
    expect(majorTaskRes.status).toBe(201);
    const majorTaskId = majorTaskRes.body.task._id;

    // Team Lead CANNOT create top-level major task without parentTaskId -> 403
    const tlTopLevelAttempt = await tl1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({ title: 'Unauthorized top-level task' });
    expect(tlTopLevelAttempt.status).toBe(403);

    // Team Lead CAN create subtask under majorTaskId & assign to Team Member m1 (not unrelated m2!)
    const tlAssignOutsideTeam = await tl1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Outside team subtask',
        parentTaskId: majorTaskId,
        assigneeId: m2User._id,
      });
    expect(tlAssignOutsideTeam.status).toBe(403);

    const subTaskRes = await tl1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Implement middleware checks',
        parentTaskId: majorTaskId,
        teamId: teamAId,
        assigneeId: m1User._id,
      });
    expect(subTaskRes.status).toBe(201);
    const subTaskId = subTaskRes.body.task._id;

    // Dependent task created by PM1 depending on subTaskId
    const depTaskRes = await pm1Agent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Run final audit after middleware',
        dependencies: [subTaskId],
        assigneeId: tlUser._id,
      });
    expect(depTaskRes.status).toBe(201);
    const depTaskId = depTaskRes.body.task._id;

    // Dependency blocks moving depTask to IN_PROGRESS while subTaskId is incomplete -> 409
    const depBlocked = await tl1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${depTaskId}/move`)
      .send({ status: 'IN_PROGRESS' });
    expect(depBlocked.status).toBe(409);
    expect(depBlocked.body.error.code).toBe('DEPENDENCY_INCOMPLETE');

    // 5. Member 2 (unrelated) cannot read Member 1's private subtask -> 403
    expect(
      (await m2Agent.get(`/api/workspaces/${wsId}/tasks/${subTaskId}`)).status
    ).toBe(403);

    // Member 1 cannot assign tasks -> 403
    expect(
      (
        await m1Agent
          .patch(`/api/workspaces/${wsId}/tasks/${subTaskId}`)
          .send({ assigneeId: m2User._id })
      ).status
    ).toBe(403);

    // Member 1 starts subtask, tries direct COMPLETED -> 403 REVIEW_REQUIRED
    const startRes = await m1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${subTaskId}/move`)
      .send({ status: 'IN_PROGRESS' });
    expect(startRes.status).toBe(200);

    const directComplete = await m1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${subTaskId}/move`)
      .send({ status: 'COMPLETED' });
    expect(directComplete.status).toBe(403);
    expect(directComplete.body.error.code).toBe('REVIEW_REQUIRED');

    // Member 1 submits for review -> IN_REVIEW
    const submitReview = await m1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${subTaskId}/move`)
      .send({ status: 'IN_REVIEW' });
    expect(submitReview.status).toBe(200);

    // Member 1 cannot approve their own review -> 403
    expect(
      (
        await m1Agent
          .post(`/api/workspaces/${wsId}/tasks/${subTaskId}/review`)
          .send({ decision: 'APPROVE' })
      ).status
    ).toBe(403);

    // 6. Team Lead requests changes -> CHANGES_REQUESTED
    const reqChanges = await tl1Agent
      .post(`/api/workspaces/${wsId}/tasks/${subTaskId}/review`)
      .send({ decision: 'REQUEST_CHANGES', notes: 'Add negative 403 test' });
    expect(reqChanges.status).toBe(200);
    expect(reqChanges.body.task.status).toBe('CHANGES_REQUESTED');

    // Member 1 resubmits -> IN_REVIEW -> Team Lead approves -> COMPLETED
    await m1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${subTaskId}/move`)
      .send({ status: 'IN_REVIEW' });

    const approveRes = await tl1Agent
      .post(`/api/workspaces/${wsId}/tasks/${subTaskId}/review`)
      .send({ decision: 'APPROVE', notes: 'Looks clean' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.task.status).toBe('COMPLETED');
    expect(approveRes.body.task.progress).toBe(100);

    // Now dependent task CAN start -> 200
    const depNowOk = await tl1Agent
      .patch(`/api/workspaces/${wsId}/tasks/${depTaskId}/move`)
      .send({ status: 'IN_PROGRESS' });
    expect(depNowOk.status).toBe(200);

    // 7. Verify project-derived dashboards, projectAssignments on directory, and reports RBAC
    const membersDir = await adminAgent.get(`/api/workspaces/${wsId}/members`);
    expect(membersDir.status).toBe(200);
    const pmDirRow = membersDir.body.members.find((m) => m.user.email === 'pm1@org.dev');
    expect(pmDirRow.role).toBe('EMPLOYEE');
    expect(pmDirRow.projectAssignments).toEqual([
      expect.objectContaining({ key: 'CORE', projectRole: 'PROJECT_MANAGER' }),
    ]);

    const adminDash = await adminAgent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.employeeStats.totalEmployees).toBe(7);
    expect(adminDash.body.teamProductivity).toHaveLength(2);

    const pmDash = await pm1Agent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(pmDash.status).toBe(200);
    expect(pmDash.body.milestoneSummary.total).toBe(1);

    const tlDash = await tl1Agent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(tlDash.status).toBe(200);
    expect(tlDash.body.assignedTeams).toHaveLength(1);

    const m1Dash = await m1Agent.get(`/api/workspaces/${wsId}/dashboard`);
    expect(m1Dash.status).toBe(200);
    expect(m1Dash.body.personalStats.completedCount).toBe(1);

    // Reports: Admin/PM/TL allowed; Member blocked -> 403
    expect((await adminAgent.get(`/api/workspaces/${wsId}/reports`)).status).toBe(200);
    expect((await pm1Agent.get(`/api/workspaces/${wsId}/reports`)).status).toBe(200);
    expect((await tl1Agent.get(`/api/workspaces/${wsId}/reports`)).status).toBe(200);
    expect((await m1Agent.get(`/api/workspaces/${wsId}/reports`)).status).toBe(403);
  });

  it('enforces deadline extension requests, blocker escalations, workspace governance, and deactivation', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Admin',
      email: 'admin@gov.dev',
      workspaceName: 'Governance WS',
      workspaceSlug: 'gov-ws',
    });
    const wsId = workspace._id.toString();

    const pmEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'PM Gov',
      email: 'pm@gov.dev',
      password: 'Password123',
    });
    expect(pmEmp.status).toBe(201);
    const devEmp = await adminAgent.post(`/api/workspaces/${wsId}/employees`).send({
      name: 'Dev Gov',
      email: 'dev@gov.dev',
      password: 'Password123',
    });

    const { agent: pmAgent } = await loginActivatedAgent(app, { email: 'pm@gov.dev' });
    const { agent: devAgent } = await loginActivatedAgent(app, { email: 'dev@gov.dev' });

    // Only Admin can create client projects -> PM/Employee blocked 403
    expect(
      (await pmAgent.post(`/api/workspaces/${wsId}/projects`).send({ name: 'Blocked', key: 'BLK1' })).status
    ).toBe(403);

    // Admin creates client project and assigns pmEmp as PM and devEmp as Team Member
    const proj = await adminAgent.post(`/api/workspaces/${wsId}/projects`).send({
      name: 'Gov Project',
      clientName: 'Gov Client',
      key: 'GOV',
      managerId: pmEmp.body.member.user._id,
      memberIds: [devEmp.body.member.user._id],
    });
    expect(proj.status).toBe(201);
    const projectId = proj.body.project._id;

    const task = await pmAgent
      .post(`/api/workspaces/${wsId}/projects/${projectId}/tasks`)
      .send({
        title: 'Task needing extension',
        assigneeId: devEmp.body.member.user._id,
        dueDate: new Date(Date.now() + 86400000).toISOString(),
      });
    const taskId = task.body.task._id;

    // Member requests deadline extension, PM approves
    const newDue = new Date(Date.now() + 5 * 86400000).toISOString();
    const reqExt = await devAgent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/deadline-extension`)
      .send({ requestedDueDate: newDue, reason: 'Waiting on API spec' });
    expect(reqExt.status).toBe(200);
    expect(reqExt.body.task.deadlineExtensionRequest.status).toBe('PENDING');

    const approveExt = await pmAgent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/deadline-extension/decision`)
      .send({ decision: 'APPROVE' });
    expect(approveExt.status).toBe(200);
    expect(approveExt.body.task.deadlineExtensionRequest.status).toBe('APPROVED');

    // Member escalates blocked task
    const esc = await devAgent
      .post(`/api/workspaces/${wsId}/tasks/${taskId}/escalate`)
      .send({ reason: 'Missing staging DB access' });
    expect(esc.status).toBe(200);
    expect(esc.body.task.status).toBe('BLOCKED');

    // Admin toggles requireTeamLeadReview governance setting
    const toggleGov = await adminAgent.patch(`/api/workspaces/${wsId}`).send({
      settings: { requireTeamLeadReview: false },
    });
    expect(toggleGov.status).toBe(200);

    // Admin deactivates devEmp -> devAgent immediately blocked 403
    const deact = await adminAgent
      .patch(`/api/workspaces/${wsId}/members/${devEmp.body.member._id}/details`)
      .send({ isActive: false });
    expect(deact.status).toBe(200);

    const devBlocked = await devAgent.get(`/api/workspaces/${wsId}/tasks`);
    expect(devBlocked.status).toBe(403);
    expect(devBlocked.body.error.code).toBe('MEMBERSHIP_DEACTIVATED');
  });
});
