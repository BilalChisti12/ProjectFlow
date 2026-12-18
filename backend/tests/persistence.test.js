import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  bootstrapAdminWorkspace,
  clearTestDB,
  closeTestDB,
  connectTestDB,
} from './helpers/testDb.js';

describe('MongoDB Persistence Across Reconnection', () => {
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

  it('persists workspace, project, task, and comment across Mongoose disconnect and reconnect', async () => {
    const { agent, workspace } = await bootstrapAdminWorkspace(app, {
      name: 'Persistence Tester',
      email: 'persist@example.com',
      workspaceName: 'Durable Workspace',
      workspaceSlug: 'durable-ws',
    });
    const workspaceId = workspace._id.toString();

    const project = await agent.post(`/api/workspaces/${workspaceId}/projects`).send({
      name: 'Durable Project',
      clientName: 'ProjectFlow Cloud',
      key: 'DUR',
    });
    const projectId = project.body.project._id;

    const task = await agent
      .post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`)
      .send({
        title: 'Survive restart',
        priority: 'HIGH',
      });
    const taskId = task.body.task._id;

    await agent.post(`/api/workspaces/${workspaceId}/tasks/${taskId}/comments`).send({
      body: 'Stored safely in MongoDB',
    });

    // Simulate backend restart by closing and reopening Mongoose connection
    await closeTestDB();
    await connectTestDB();

    const fetched = await agent.get(`/api/workspaces/${workspaceId}/tasks/${taskId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.task.taskKey).toBe('DUR-1');
    expect(fetched.body.task.title).toBe('Survive restart');
    expect(fetched.body.comments).toHaveLength(1);
    expect(fetched.body.comments[0].body).toBe('Stored safely in MongoDB');
  });
});
