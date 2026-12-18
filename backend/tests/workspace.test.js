import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Workspace } from '../src/models/Workspace.js';
import { WorkspaceMember } from '../src/models/WorkspaceMember.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
  createPersistedUser,
  loginAsAgent,
} from './helpers/testDb.js';

describe('Workspace Admin Provisioning, Email Credentials, RBAC & Cross-Tenant Isolation', () => {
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

  it('generates temporary password when Admin adds an employee, while disabling invite-code self-join', async () => {
    const { agent: adminAgent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Admin User',
      email: 'admin@example.com',
      workspaceName: 'ProjectFlow',
      workspaceSlug: 'projectflow',
    });
    const workspaceId = workspace._id.toString();

    // Workspace invite codes and self-join endpoints are removed
    expect(workspace.inviteCode).toBeUndefined();
    const joinAttempt = await adminAgent.post('/api/workspaces/join').send({
      inviteCode: 'anything1234',
    });
    expect(joinAttempt.status).toBe(404);

    // Admin adds an employee without permanent project role tag
    const addEmp = await adminAgent.post(`/api/workspaces/${workspaceId}/employees`).send({
      name: 'Maya Lin',
      email: 'maya@example.com',
      department: 'Engineering',
      jobTitle: 'Backend Developer',
    });
    expect(addEmp.status).toBe(201);
    expect(addEmp.body.member.role).toBe('EMPLOYEE');
    expect(addEmp.body.temporaryPassword).toBeTruthy();
    expect(addEmp.body.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(addEmp.body.emailDelivery).toBeUndefined();

    // Employee signs in with the temporary password and sees mustChangePassword: true
    const { agent: empAgent, user: empUser } = await loginAsAgent(app, {
      email: 'maya@example.com',
      password: addEmp.body.temporaryPassword,
    });
    expect(empUser.mustChangePassword).toBe(true);

    // Non-admin employee CANNOT create a new workspace
    const memberCreateWs = await empAgent.post('/api/workspaces').send({
      name: 'Shadow Workspace',
      slug: 'shadow-ws',
    });
    expect(memberCreateWs.status).toBe(403);

    // Existing Admin CAN create an additional workspace
    const adminSecondWs = await adminAgent.post('/api/workspaces').send({
      name: 'ProjectFlow Labs',
      slug: 'projectflow-labs',
    });
    expect(adminSecondWs.status).toBe(201);
    expect(adminSecondWs.body.workspace.slug).toBe('projectflow-labs');
  });

  it('enforces Admin-only member management, last-ADMIN guard, and self-leave', async () => {
    const { agent: adminAgent, workspace, membership } = await bootstrapAdminWorkspace(app, {
      name: 'Admin',
      email: 'owner@example.com',
      workspaceName: 'Alpha Workspace',
      workspaceSlug: 'alpha-ws',
    });
    const workspaceId = workspace._id.toString();
    const adminMemberId = membership._id.toString();

    const emp1 = await adminAgent.post(`/api/workspaces/${workspaceId}/employees`).send({
      name: 'Alex One',
      email: 'alex@example.com',
    });
    const emp2 = await adminAgent.post(`/api/workspaces/${workspaceId}/employees`).send({
      name: 'Dev Two',
      email: 'member@example.com',
    });
    await createPersistedUser({ name: 'QA', email: 'qa@example.com' });

    const { agent: emp1Agent } = await loginAsAgent(app, {
      email: 'alex@example.com',
      password: emp1.body.temporaryPassword,
    });
    const { agent: emp2Agent } = await loginAsAgent(app, {
      email: 'member@example.com',
      password: emp2.body.temporaryPassword,
    });
    const emp2MemberId = emp2.body.member._id;

    // Temp-password accounts must update their password before calling workspace APIs
    const blockedBeforePwChange = await emp1Agent.get(`/api/workspaces/${workspaceId}/projects`);
    expect(blockedBeforePwChange.status).toBe(403);
    expect(blockedBeforePwChange.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    expect(
      (
        await emp1Agent.post('/api/auth/change-password').send({
          currentPassword: emp1.body.temporaryPassword,
          newPassword: 'Password123',
        })
      ).status
    ).toBe(200);
    expect(
      (
        await emp2Agent.post('/api/auth/change-password').send({
          currentPassword: emp2.body.temporaryPassword,
          newPassword: 'Password123',
        })
      ).status
    ).toBe(200);

    // Non-admin employees cannot update workspace, add members, or change roles
    expect(
      (await emp2Agent.patch(`/api/workspaces/${workspaceId}`).send({ name: 'Hacked' })).status
    ).toBe(403);
    expect(
      (
        await emp2Agent
          .post(`/api/workspaces/${workspaceId}/members`)
          .send({ email: 'qa@example.com', role: 'EMPLOYEE' })
      ).status
    ).toBe(403);
    expect(
      (
        await emp2Agent
          .patch(`/api/workspaces/${workspaceId}/members/${emp2MemberId}`)
          .send({ role: 'ADMIN' })
      ).status
    ).toBe(403);
    expect(
      (
        await emp1Agent
          .post(`/api/workspaces/${workspaceId}/employees`)
          .send({ name: 'Shadow', email: 'shadow@example.com' })
      ).status
    ).toBe(403);

    // Admin CAN add an existing employee by email
    const adminAddExisting = await adminAgent
      .post(`/api/workspaces/${workspaceId}/members`)
      .send({ email: 'qa@example.com', role: 'EMPLOYEE' });
    expect(adminAddExisting.status).toBe(201);

    // Last ADMIN cannot be demoted or removed
    const demoteLastAdmin = await adminAgent
      .patch(`/api/workspaces/${workspaceId}/members/${adminMemberId}`)
      .send({ role: 'EMPLOYEE' });
    expect(demoteLastAdmin.status).toBe(400);
    expect(demoteLastAdmin.body.error.code).toBe('LAST_ADMIN_REQUIRED');

    const removeLastAdmin = await adminAgent.delete(
      `/api/workspaces/${workspaceId}/members/${adminMemberId}`
    );
    expect(removeLastAdmin.status).toBe(400);
    expect(removeLastAdmin.body.error.code).toBe('LAST_ADMIN_REQUIRED');

    // Non-admin employees cannot reset temporary passwords; Admin can generate a replacement temp password
    expect(
      (await emp1Agent.post(`/api/workspaces/${workspaceId}/members/${emp2MemberId}/reset-password`)).status
    ).toBe(403);
    const resetRes = await adminAgent.post(
      `/api/workspaces/${workspaceId}/members/${emp1.body.member._id}/reset-password`
    );
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.temporaryPassword).toBeTruthy();
    expect(resetRes.body.temporaryPassword).not.toBe(emp1.body.temporaryPassword);
    const { agent: rotatedAgent } = await loginAsAgent(app, {
      email: 'alex@example.com',
      password: resetRes.body.temporaryPassword,
    });
    const meAfterReset = await rotatedAgent.get('/api/auth/me');
    expect(meAfterReset.status).toBe(200);
    expect(meAfterReset.body.user.mustChangePassword).toBe(true);

    // Employee can remove self
    const selfLeave = await emp2Agent.delete(
      `/api/workspaces/${workspaceId}/members/${emp2MemberId}`
    );
    expect(selfLeave.status).toBe(200);
    expect(selfLeave.body.removed).toBe(true);
  });

  it('enforces cross-workspace isolation and rejects malformed ObjectIds with 400', async () => {
    const { agent: userA, workspace: wsA } = await bootstrapAdminWorkspace(app, {
      name: 'User A',
      email: 'a@example.com',
      workspaceName: 'Tenant A',
      workspaceSlug: 'tenant-a',
    });
    const { workspace: wsB } = await bootstrapAdminWorkspace(app, {
      name: 'User B',
      email: 'b@example.com',
      workspaceName: 'Tenant B',
      workspaceSlug: 'tenant-b',
    });

    const wsAId = wsA._id.toString();
    const wsBId = wsB._id.toString();

    expect((await userA.get('/api/workspaces/by-slug/tenant-b')).status).toBe(404);
    expect((await userA.get(`/api/workspaces/${wsBId}/members`)).status).toBe(403);
    expect(
      (await userA.patch(`/api/workspaces/${wsBId}`).send({ name: 'Hijacked' })).status
    ).toBe(403);
    expect(
      (await userA.delete(`/api/workspaces/${wsBId}`).send({ confirmSlug: 'tenant-b' })).status
    ).toBe(403);

    const badId = await userA.get('/api/workspaces/not-a-valid-objectid/members');
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('INVALID_ID');

    const okMembers = await userA.get(`/api/workspaces/${wsAId}/members`);
    expect(okMembers.status).toBe(200);
    expect(okMembers.body.members).toHaveLength(1);
  });

  it('makes existing and new employees available to the admin across newly created and existing workspaces without bypassing explicit removals or tenant isolation', async () => {
    const { agent: adminAgent, user: adminUser, workspace: ws1 } = await bootstrapAdminWorkspace(app, {
      name: 'Bilal Admin',
      email: 'bilal@org.dev',
      workspaceName: 'ProjectFlow',
      workspaceSlug: 'projectflow',
    });
    const ws1Id = ws1._id.toString();

    // Unrelated tenant must stay strictly isolated
    const { workspace: otherTenant } = await bootstrapAdminWorkspace(app, {
      name: 'Other Admin',
      email: 'other@tenant.dev',
      workspaceName: 'Other Org',
      workspaceSlug: 'other-org',
    });
    const otherEmpRes = await createPersistedUser({
      name: 'Other Tenant Emp',
      email: 'other-emp@tenant.dev',
    });
    await WorkspaceMember.create({
      workspaceId: otherTenant._id,
      userId: otherEmpRes._id,
      role: 'EMPLOYEE',
      isActive: true,
    });

    // Admin adds PM & Dev in WS1
    const pmRes = await adminAgent.post(`/api/workspaces/${ws1Id}/employees`).send({
      name: 'Meera Nair',
      email: 'meera@org.dev',
      department: 'Product',
      password: 'Password123',
    });
    const devRes = await adminAgent.post(`/api/workspaces/${ws1Id}/employees`).send({
      name: 'Arjun Patel',
      email: 'arjun@org.dev',
      department: 'Engineering',
      password: 'Password123',
    });
    expect(pmRes.status).toBe(201);
    expect(devRes.status).toBe(201);
    const pmUser = pmRes.body.member.user;
    const devUser = devRes.body.member.user;

    // 1. Admin creates a brand-new workspace WS2 -> existing employees are immediately available & assignable
    const ws2Create = await adminAgent.post('/api/workspaces').send({
      name: 'Client Portal',
      slug: 'client-portal',
    });
    expect(ws2Create.status).toBe(201);
    const ws2Id = ws2Create.body.workspace._id;

    const ws2Members = await adminAgent.get(`/api/workspaces/${ws2Id}/members`);
    expect(ws2Members.status).toBe(200);
    const ws2Emails = ws2Members.body.members.map((m) => m.user.email);
    expect(ws2Emails).toEqual(
      expect.arrayContaining(['bilal@org.dev', 'meera@org.dev', 'arjun@org.dev'])
    );
    expect(ws2Emails).not.toContain('other-emp@tenant.dev');

    // Admin can immediately assign Meera (PM) and Arjun (Member) to a new project in WS2
    const ws2Project = await adminAgent.post(`/api/workspaces/${ws2Id}/projects`).send({
      name: 'Client Rollout',
      key: 'CL',
      managerId: pmUser._id,
      memberIds: [devUser._id],
    });
    expect(ws2Project.status).toBe(201);
    expect(ws2Project.body.project.managerId._id).toBe(pmUser._id);

    // 2. Admin adds a new employee (Sara) in WS1 -> automatically available in WS2 too
    const saraRes = await adminAgent.post(`/api/workspaces/${ws1Id}/employees`).send({
      name: 'Sara Khan',
      email: 'sara@org.dev',
      department: 'QA',
      password: 'Password123',
    });
    expect(saraRes.status).toBe(201);
    const saraUser = saraRes.body.member.user;

    const ws2MembersAfterSara = await adminAgent.get(`/api/workspaces/${ws2Id}/members`);
    expect(ws2MembersAfterSara.body.members.map((m) => m.user.email)).toContain('sara@org.dev');

    const ws2ProjectWithSara = await adminAgent
      .patch(`/api/workspaces/${ws2Id}/projects/${ws2Project.body.project._id}`)
      .send({ teamLeadIds: [saraUser._id] });
    expect(ws2ProjectWithSara.status).toBe(200);

    // 3. Explicit removal from WS2 is respected (not silently re-added on subsequent syncs)
    const saraWs2Member = ws2MembersAfterSara.body.members.find(
      (m) => m.user.email === 'sara@org.dev'
    );
    const removeSaraWs2 = await adminAgent.delete(
      `/api/workspaces/${ws2Id}/members/${saraWs2Member._id}`
    );
    expect(removeSaraWs2.status).toBe(200);

    const ws2AfterRemoval = await adminAgent.get(`/api/workspaces/${ws2Id}/members`);
    expect(ws2AfterRemoval.body.members.map((m) => m.user.email)).not.toContain('sara@org.dev');

    // 4. Pre-existing legacy workspace with only Admin syncs missing employees when Admin loads it by slug
    const legacyWs = await Workspace.create({
      name: 'Legacy Second WS',
      slug: 'legacy-ws',
      createdBy: adminUser._id,
    });
    await WorkspaceMember.create({
      workspaceId: legacyWs._id,
      userId: adminUser._id,
      role: 'ADMIN',
      isActive: true,
    });

    const bySlugRes = await adminAgent.get('/api/workspaces/by-slug/legacy-ws');
    expect(bySlugRes.status).toBe(200);

    const legacyMembers = await adminAgent.get(`/api/workspaces/${legacyWs._id}/members`);
    expect(legacyMembers.status).toBe(200);
    expect(legacyMembers.body.members.map((m) => m.user.email)).toEqual(
      expect.arrayContaining(['bilal@org.dev', 'meera@org.dev', 'arjun@org.dev', 'sara@org.dev'])
    );
  });
});
