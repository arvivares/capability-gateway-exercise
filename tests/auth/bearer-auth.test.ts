import express from 'express';
import request from 'supertest';
import { bearerAuth, generateToken } from '../../src/auth/bearer-auth';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(bearerAuth);
  app.get('/test', (req, res) => {
    res.json({ user: req.user });
  });
  return app;
}

describe('bearerAuth middleware', () => {
  const app = createApp();

  it('rejects requests without Authorization header', async () => {
    const res = await request(app).get('/test');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Missing/);
  });

  it('rejects requests with non-Bearer auth', async () => {
    const res = await request(app).get('/test').set('Authorization', 'Basic abc123');
    expect(res.status).toBe(401);
  });

  it('rejects requests with invalid token', async () => {
    const res = await request(app).get('/test').set('Authorization', 'Bearer invalid.token.here');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Invalid/);
  });

  it('accepts valid token and populates req.user', async () => {
    const token = generateToken({ id: 'user-1', name: 'Alice', roles: ['admin'] });
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'user-1', name: 'Alice', roles: ['admin'] });
  });

  it('handles expired tokens', async () => {
    const token = generateToken({ id: 'user-1', name: 'Alice', roles: [] }, '0s');
    // Small delay to ensure expiration
    await new Promise((r) => setTimeout(r, 50));
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

describe('generateToken', () => {
  it('generates a valid JWT string', () => {
    const token = generateToken({ id: 'u1', name: 'Test', roles: [] });
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);
  });
});
