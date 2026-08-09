import { Router, Request, Response } from 'express';
import { registry } from '../core/registry';
import { createExecutionContext, runCapability } from '../core/router';
import { bearerAuth } from '../auth/bearer-auth';
import { config } from '../config';
import { InMemoryRateLimiter, RateLimitDecision } from '../core/rate-limiter';
import { estimateToolCallCost } from '../core/rate-limit-cost';

const router = Router();
const mcpToolCallRateLimiter = new InMemoryRateLimiter(config.mcpRateLimit);

router.use(bearerAuth);

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message, data } };
}

function jsonRpcSuccess(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function setRateLimitHeaders(res: Response, decision: RateLimitDecision): void {
  res.setHeader('X-RateLimit-Limit', decision.limit.toString());
  res.setHeader('X-RateLimit-Remaining', decision.remaining.toString());
  res.setHeader('X-RateLimit-Reset', Math.ceil(decision.resetAt.getTime() / 1000).toString());
  res.setHeader('X-RateLimit-Cost', decision.cost.toString());

  if (!decision.allowed) {
    res.setHeader('Retry-After', decision.retryAfterSeconds.toString());
  }
}

function logMcpRateLimitBlocked(
  toolName: string,
  callerId: string,
  decision: RateLimitDecision,
): void {
  console.warn(
    JSON.stringify({
      level: 'warn',
      event: 'mcp_rate_limit_blocked',
      capability: toolName,
      caller_type: 'mcp',
      caller_id: callerId,
      limit: decision.limit,
      remaining: decision.remaining,
      cost: decision.cost,
      reset_at: decision.resetAt.toISOString(),
      retry_after_seconds: decision.retryAfterSeconds,
      timestamp: new Date().toISOString(),
    }),
  );
}

export function resetMcpRateLimiter(): void {
  mcpToolCallRateLimiter.reset();
}

async function handleRpcRequest(
  req: Request,
  res: Response,
  body: JsonRpcRequest,
): Promise<JsonRpcResponse> {
  const { id, method, params } = body;
  const rpcId = id ?? null;

  switch (method) {
    case 'initialize':
      return jsonRpcSuccess(rpcId, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'capability-gateway',
          version: '1.0.0',
        },
      });

    case 'tools/list': {
      const tools = registry.getMcpTools();
      return jsonRpcSuccess(rpcId, { tools });
    }

    case 'tools/call': {
      const toolName = params?.name as string;
      const toolArgs = (params?.arguments as Record<string, unknown>) || {};

      if (!toolName) {
        return jsonRpcError(rpcId, -32602, 'Missing "name" in params');
      }

      if (!req.user?.id) {
        return jsonRpcError(rpcId, -32000, 'Authenticated user id is required');
      }

      const cost = estimateToolCallCost(toolName, toolArgs);
      const rateLimit = mcpToolCallRateLimiter.consume(req.user.id, cost.totalCost);
      setRateLimitHeaders(res, rateLimit);

      if (!rateLimit.allowed) {
        logMcpRateLimitBlocked(toolName, req.user.id, rateLimit);
        res.status(429);
        return jsonRpcError(rpcId, -32000, 'Rate limit exceeded', {
          limit: rateLimit.limit,
          remaining: rateLimit.remaining,
          resetAt: rateLimit.resetAt.toISOString(),
          retryAfterSeconds: rateLimit.retryAfterSeconds,
          cost: rateLimit.cost,
        });
      }

      const context = createExecutionContext('mcp', {
        caller_id: req.user.id,
        caller_name: req.user?.name,
        permissions: req.user?.roles,
      });

      const result = await runCapability(toolName, toolArgs, context);

      if (!result.success) {
        return jsonRpcSuccess(rpcId, {
          content: [{ type: 'text', text: JSON.stringify(result.error) }],
          isError: true,
        });
      }

      return jsonRpcSuccess(rpcId, {
        content: [{ type: 'text', text: JSON.stringify(result.data) }],
      });
    }

    case 'ping':
      return jsonRpcSuccess(rpcId, {});

    default:
      return jsonRpcError(rpcId, -32601, `Method "${method}" not found`);
  }
}

router.post('/', async (req: Request, res: Response) => {
  const body = req.body as JsonRpcRequest;

  if (!body.jsonrpc || body.jsonrpc !== '2.0' || !body.method) {
    res.json(jsonRpcError(null, -32600, 'Invalid JSON-RPC 2.0 request'));
    return;
  }

  const response = await handleRpcRequest(req, res, body);
  res.json(response);
});

router.get('/', (_req: Request, res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const pingInterval = setInterval(() => {
    res.write('event: ping\ndata: {}\n\n');
  }, 30000);

  res.write('event: open\ndata: {}\n\n');

  _req.on('close', () => {
    clearInterval(pingInterval);
    res.end();
  });
});

export { router as mcpAdapter };
