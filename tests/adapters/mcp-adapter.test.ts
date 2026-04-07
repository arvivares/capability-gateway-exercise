import express from 'express';
import request from 'supertest';
import { registry } from '../../src/core/registry';
import { registerBookmarkCapabilities } from '../../src/capabilities/bookmarks';
import { mcpAdapter } from '../../src/adapters/mcp-adapter';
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
