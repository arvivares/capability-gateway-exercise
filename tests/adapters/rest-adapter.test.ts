import express from 'express';
import request from 'supertest';
import { registry } from '../../src/core/registry';
import { registerBookmarkCapabilities } from '../../src/capabilities/bookmarks';
import { restAdapter } from '../../src/adapters/rest-adapter';
import { generateToken } from '../../src/auth/bearer-auth';
import { setupTestDb, teardownTestDb, clearCollections } from '../helpers/setup';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', restAdapter);
  return app;
}

describe('REST Adapter', () => {
  let app: express.Express;
  let token: string;

  beforeAll(async () => {
    await setupTestDb();
    registry.clear();
    registerBookmarkCapabilities();
    app = createApp();
    token = generateToken({ id: 'user-1', name: 'Alice', roles: ['user'] });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  describe('GET /api/capabilities', () => {
    it('returns list of capabilities', async () => {
      const res = await request(app).get('/api/capabilities').set(auth());
      expect(res.status).toBe(200);
      expect(res.body.capabilities).toBeInstanceOf(Array);
      expect(res.body.capabilities.length).toBeGreaterThan(0);
    });

    it('rejects unauthenticated requests', async () => {
      const res = await request(app).get('/api/capabilities');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/capabilities/:name', () => {
    it('returns capability detail', async () => {
      const res = await request(app).get('/api/capabilities/bookmarks_create').set(auth());
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('bookmarks_create');
      expect(res.body.inputSchema).toBeDefined();
    });

    it('returns 404 for unknown capability', async () => {
      const res = await request(app).get('/api/capabilities/nonexistent').set(auth());
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/execute', () => {
    it('executes a capability successfully', async () => {
      const res = await request(app)
        .post('/api/execute')
        .set(auth())
        .send({
          capability: 'bookmarks_create',
          payload: { url: 'https://test.com', title: 'Test' },
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.url).toBe('https://test.com');
    });

    it('returns 400 when capability field is missing', async () => {
      const res = await request(app).post('/api/execute').set(auth()).send({ payload: {} });
      expect(res.status).toBe(400);
    });

    it('returns 404 for unknown capability', async () => {
      const res = await request(app).post('/api/execute').set(auth()).send({
        capability: 'nonexistent',
        payload: {},
      });
      expect(res.status).toBe(404);
    });

    it('returns validation error for invalid payload', async () => {
      const res = await request(app)
        .post('/api/execute')
        .set(auth())
        .send({
          capability: 'bookmarks_create',
          payload: { url: 'https://test.com' },
        });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('sets caller_id from JWT', async () => {
      const res = await request(app)
        .post('/api/execute')
        .set(auth())
        .send({
          capability: 'bookmarks_create',
          payload: { url: 'https://test.com', title: 'Test' },
        });
      expect(res.body.data.createdBy).toBe('user-1');
    });
  });
});
