import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import {
  clearTestDB,
  closeTestDB,
  connectTestDB,
  createPersistedUser,
  loginAsAgent,
} from './helpers/testDb.js';

describe('Authentication, Admin-Only Provisioning & CSRF Security', () => {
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

  it('disables public registration endpoint so only Admins can provision accounts', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Self Register',
      email: 'self@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(404);
    const exists = await User.exists({ email: 'self@example.com' });
    expect(exists).toBeNull();
  });

  it('logs in with valid credentials, sets HttpOnly SameSite=Lax cookie, and rejects wrong password with 401', async () => {
    await createPersistedUser({
      name: 'Grace Hopper',
      email: 'grace@example.com',
      password: 'Password123',
      jobTitle: 'Principal Engineer',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'grace@example.com',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');

    const goodLogin = await request(app).post('/api/auth/login').send({
      email: 'grace@example.com',
      password: 'Password123',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.user).toMatchObject({
      name: 'Grace Hopper',
      email: 'grace@example.com',
      jobTitle: 'Principal Engineer',
      mustChangePassword: false,
    });
    expect(goodLogin.body.user.passwordHash).toBeUndefined();

    const setCookie = goodLogin.headers['set-cookie']?.[0] || '';
    expect(setCookie).toContain('pf_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/api');
  });

  it('clears mustChangePassword and invalidates old tokens when changing temporary password', async () => {
    const unauth = await request(app).get('/api/workspaces');
    expect(unauth.status).toBe(401);

    await createPersistedUser({
      name: 'Linus Torvalds',
      email: 'linus@example.com',
      password: 'Password123',
      mustChangePassword: true,
    });

    const { agent: agentOld, res: loginRes } = await loginAsAgent(app, {
      email: 'linus@example.com',
      password: 'Password123',
    });
    expect(loginRes.body.user.mustChangePassword).toBe(true);
    const oldCookie = loginRes.headers['set-cookie'][0];

    const changeRes = await agentOld.post('/api/auth/change-password').send({
      currentPassword: 'Password123',
      newPassword: 'NewPassword456',
    });
    expect(changeRes.status).toBe(200);

    // New cookie in agentOld works and mustChangePassword is now false
    const meAfterNewCookie = await agentOld.get('/api/auth/me');
    expect(meAfterNewCookie.status).toBe(200);
    expect(meAfterNewCookie.body.user.mustChangePassword).toBe(false);

    // Old JWT cookie (tokenVersion 1) must now be rejected with 401
    const staleTokenCheck = await request(app)
      .get('/api/auth/me')
      .set('Cookie', oldCookie);
    expect(staleTokenCheck.status).toBe(401);
  });

  it('blocks cross-origin mutations and non-JSON mutation payloads via CSRF protection', async () => {
    await createPersistedUser({
      name: 'Sec Tester',
      email: 'sec@example.com',
      password: 'Password123',
    });
    const { agent } = await loginAsAgent(app, { email: 'sec@example.com' });

    const badOrigin = await agent
      .post('/api/workspaces')
      .set('Origin', 'https://evil-site.example')
      .send({ name: 'Evil Workspace' });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error.code).toBe('CORS_FORBIDDEN');

    const badReferer = await agent
      .post('/api/workspaces')
      .set('Referer', 'https://evil-site.example/phish')
      .send({ name: 'Evil Workspace' });
    expect(badReferer.status).toBe(403);
    expect(badReferer.body.error.code).toBe('CSRF_FORBIDDEN');

    const formContentType = await agent
      .post('/api/workspaces')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('name=FormCSRF');
    expect(formContentType.status).toBe(415);
  });

  it('updates user profile and clears session cookie on logout', async () => {
    await createPersistedUser({
      name: 'Profile User',
      email: 'profile@example.com',
      password: 'Password123',
    });
    const { agent } = await loginAsAgent(app, { email: 'profile@example.com' });

    const patchRes = await agent.patch('/api/auth/me').send({
      name: 'Updated Name',
      jobTitle: 'Staff Engineer',
      avatarColor: '#10B981',
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user).toMatchObject({
      name: 'Updated Name',
      jobTitle: 'Staff Engineer',
      avatarColor: '#10B981',
    });

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.ok).toBe(true);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });
});
