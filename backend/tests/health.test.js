import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';

describe('Health endpoint', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDB(env.MONGO_URI_TEST || env.MONGO_URI);
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('returns 200 and connected status when MongoDB is connected', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      db: 'connected',
    });
  });

  it('returns standardized 404 JSON for unknown routes', async () => {
    const response = await request(app).get('/api/nonexistent-route');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
