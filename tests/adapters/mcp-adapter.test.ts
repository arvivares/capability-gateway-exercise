import express from 'express';
import request from 'supertest';
import { registry } from '../../src/core/registry';
import { registerBookmarkCapabilities } from '../../src/capabilities/bookmarks';
import { mcpAdapter, resetMcpRateLimiter } from '../../src/adapters/mcp-adapter';
import { generateToken } from '../../src/auth/bearer-auth';
import { setupTestDb, teardownTestDb, clearCollections } from '../helpers/setup';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/mcp', mcpAdapter);
  return app;
}

describe('MCP Adapter', () => {
  let app: express.Express;
  let token: string;

  beforeAll(async () => {
    await setupTestDb();
    registry.clear();
    registerBookmarkCapabilities();
    app = createApp();
    token = generateToken({ id: 'mcp-user', name: 'Bot', roles: ['assistant'] });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
    resetMcpRateLimiter();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  function rpc(method: string, params?: Record<string, unknown>, id: number | string = 1) {
    return { jsonrpc: '2.0' as const, id, method, params };
  }

  describe('initialize', () => {
    it('returns server info and protocol version', async () => {
      const res = await request(app).post('/mcp').set(auth()).send(rpc('initialize'));
      expect(res.status).toBe(200);
      expect(res.body.result.protocolVersion).toBe('2024-11-05');
      expect(res.body.result.serverInfo.name).toBe('capability-gateway');
    });
  });

  describe('tools/list', () => {
    it('returns available tools', async () => {
      const res = await request(app).post('/mcp').set(auth()).send(rpc('tools/list'));
      expect(res.status).toBe(200);
      expect(res.body.result.tools).toBeInstanceOf(Array);
      expect(res.body.result.tools.length).toBeGreaterThan(0);
      expect(res.body.result.tools[0]).toHaveProperty('name');
      expect(res.body.result.tools[0]).toHaveProperty('inputSchema');
    });
  });

  describe('tools/call', () => {
    it('executes a tool and returns content', async () => {
      const res = await request(app)
        .post('/mcp')
        .set(auth())
        .send(
          rpc('tools/call', {
            name: 'bookmarks_create',
            arguments: { url: 'https://mcp-test.com', title: 'MCP Test' },
          }),
        );
      expect(res.status).toBe(200);
      expect(res.body.result.content).toBeInstanceOf(Array);
      expect(res.body.result.content[0].type).toBe('text');

      const data = JSON.parse(res.body.result.content[0].text);
      expect(data.url).toBe('https://mcp-test.com');
    });

    it('returns rate limit headers for successful tool calls', async () => {
      const res = await request(app)
        .post('/mcp')
        .set(auth())
        .send(
          rpc('tools/call', {
            name: 'bookmarks_create',
            arguments: { url: 'https://mcp-test.com', title: 'MCP Test' },
          }),
        );

      expect(res.status).toBe(200);
      expect(res.headers['x-ratelimit-limit']).toBe('100');
      expect(res.headers['x-ratelimit-cost']).toBe('4');
      expect(res.headers['x-ratelimit-remaining']).toBe('96');
      expect(res.headers['x-ratelimit-reset']).toBeDefined();
    });

    it('returns 429 when a user exceeds the cost-unit budget', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();

      try {
        for (let i = 0; i < 16; i += 1) {
          const res = await request(app)
            .post('/mcp')
            .set(auth())
            .send(
              rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }),
            );
          expect(res.status).toBe(200);
        }

        const blocked = await request(app)
          .post('/mcp')
          .set(auth())
          .send(
            rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }),
          );

        expect(blocked.status).toBe(429);
        expect(blocked.body.error.code).toBe(-32000);
        expect(blocked.body.error.message).toBe('Rate limit exceeded');
        expect(blocked.body.error.data.limit).toBe(100);
        expect(blocked.body.error.data.remaining).toBe(4);
        expect(blocked.body.error.data.cost).toBe(6);
        expect(blocked.headers['retry-after']).toBeDefined();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('logs rate limit blocks with caller and cost details', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();

      try {
        for (let i = 0; i < 16; i += 1) {
          await request(app)
            .post('/mcp')
            .set(auth())
            .send(
              rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }),
            );
        }

        await request(app)
          .post('/mcp')
          .set(auth())
          .send(
            rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }),
          );

        expect(warnSpy).toHaveBeenCalledTimes(1);
        const event = JSON.parse(warnSpy.mock.calls[0][0] as string);
        expect(event).toMatchObject({
          level: 'warn',
          event: 'mcp_rate_limit_blocked',
          capability: 'bookmarks_search',
          caller_type: 'mcp',
          caller_id: 'mcp-user',
          limit: 100,
          remaining: 4,
          cost: 6,
        });
        expect(event.reset_at).toBeDefined();
        expect(event.retry_after_seconds).toBeGreaterThan(0);
        expect(event.timestamp).toBeDefined();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('keeps MCP rate limits isolated by authenticated user', async () => {
      for (let i = 0; i < 16; i += 1) {
        await request(app)
          .post('/mcp')
          .set(auth())
          .send(
            rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }),
          );
      }

      const secondUserToken = generateToken({
        id: 'mcp-user-2',
        name: 'Second Bot',
        roles: ['assistant'],
      });
      const secondUser = await request(app)
        .post('/mcp')
        .set({ Authorization: `Bearer ${secondUserToken}` })
        .send(rpc('tools/call', { name: 'bookmarks_search', arguments: { query: 'typescript' } }));

      expect(secondUser.status).toBe(200);
      expect(secondUser.headers['x-ratelimit-remaining']).toBe('94');
    });

    it('returns error content for validation failures', async () => {
      const res = await request(app)
        .post('/mcp')
        .set(auth())
        .send(
          rpc('tools/call', {
            name: 'bookmarks_create',
            arguments: { url: 'https://test.com' },
          }),
        );
      expect(res.body.result.isError).toBe(true);
    });

    it('returns error for missing tool name', async () => {
      const res = await request(app)
        .post('/mcp')
        .set(auth())
        .send(rpc('tools/call', { arguments: {} }));
      expect(res.body.error.code).toBe(-32602);
    });
  });

  describe('ping', () => {
    it('responds to ping', async () => {
      const res = await request(app).post('/mcp').set(auth()).send(rpc('ping'));
      expect(res.status).toBe(200);
      expect(res.body.result).toEqual({});
    });
  });

  describe('error handling', () => {
    it('rejects invalid JSON-RPC request', async () => {
      const res = await request(app).post('/mcp').set(auth()).send({ not: 'jsonrpc' });
      expect(res.body.error.code).toBe(-32600);
    });

    it('returns method not found for unknown methods', async () => {
      const res = await request(app).post('/mcp').set(auth()).send(rpc('unknown/method'));
      expect(res.body.error.code).toBe(-32601);
    });

    it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/mcp').send(rpc('ping'));
      expect(res.status).toBe(401);
    });
  });
});
