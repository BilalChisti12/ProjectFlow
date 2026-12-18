import mongoose from 'mongoose';
import request from 'supertest';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { User } from '../../src/models/User.js';
import { Workspace } from '../../src/models/Workspace.js';
import { WorkspaceMember } from '../../src/models/WorkspaceMember.js';
import { clearLocalCache } from '../../src/services/cache.service.js';
import { hashPassword } from '../../src/utils/password.js';

export async function connectTestDB() {
  await connectDB(env.MONGO_URI_TEST || env.MONGO_URI);
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.syncIndexes())
  );
}

export async function clearTestDB() {
  clearLocalCache();
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function closeTestDB() {
  await disconnectDB();
}

export async function createPersistedUser({
  name,
  email,
  password = 'Password123',
  jobTitle = '',
  department = '',
  mustChangePassword = false,
}) {
  const passwordHash = await hashPassword(password);
  return User.create({
    name,
    email: email.toLowerCase(),
    passwordHash,
    jobTitle,
    department,
    isActive: true,
    mustChangePassword,
  });
}

export async function loginAsAgent(app, { email, password = 'Password123' }) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Expected 200 on login for ${email}, got ${res.status}`);
  }
  return { agent, user: res.body.user, res };
}

export async function loginActivatedAgent(app, { email, password = 'Password123' }) {
  const { agent, user, res } = await loginAsAgent(app, { email, password });
  if (user?.mustChangePassword) {
    const pwRes = await agent
      .post('/api/auth/change-password')
      .send({ currentPassword: password, newPassword: password });
    if (pwRes.status !== 200) {
      throw new Error(`Expected 200 completing password change for ${email}, got ${pwRes.status}`);
    }
  }
  return { agent, user, res };
}

export async function bootstrapAdminWorkspace(
  app,
  {
    name = 'Workspace Admin',
    email,
    password = 'Password123',
    jobTitle = 'Administrator',
    workspaceName = 'Engineering Hub',
    workspaceSlug,
    settings = {},
  }
) {
  const userDoc = await createPersistedUser({ name, email, password, jobTitle });
  const slug =
    workspaceSlug ||
    `${workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString(36)}`;

  const workspace = await Workspace.create({
    name: workspaceName,
    slug,
    settings: {
      requireTeamLeadReview: true,
      ...settings,
    },
    createdBy: userDoc._id,
  });

  const membership = await WorkspaceMember.create({
    workspaceId: workspace._id,
    userId: userDoc._id,
    role: 'ADMIN',
    isActive: true,
  });

  const { agent, user } = await loginAsAgent(app, { email, password });
  return {
    agent,
    user,
    workspace: workspace.toObject(),
    membership: membership.toObject(),
  };
}
