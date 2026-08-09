# Capability Gateway

A capability gateway that exposes tools to AI assistants via REST and MCP protocols. Tools are registered as **capabilities** with JSON Schema validation, visibility controls, and a unified execution pipeline regardless of how they are invoked.

## Architecture

```
                    ┌──────────────┐
                    │  Capability  │
                    │   Registry   │
                    └──────┬───────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
       ┌──────┴──────┐    │    ┌───────┴──────┐
       │ REST Adapter │    │    │ MCP Adapter  │
       │  /api/*      │    │    │  /mcp        │
       └──────┬──────┘    │    └───────┬──────┘
              │            │            │
              └────────────┼────────────┘
                           │
                    ┌──────┴───────┐
                    │    Router    │
                    │  (validate,  │
                    │   execute)   │
                    └──────┬───────┘
                           │
                    ┌──────┴───────┐
                    │   Services   │
                    │  (MongoDB)   │
                    └──────────────┘
```

Each capability defines a name, description, JSON Schema for input validation, a handler function, and a visibility setting (`rest`, `mcp`, or `all`). The router validates inputs against the schema (via ajv) before executing the handler within an `ExecutionContext` that carries caller identity and metadata.

## Setup

```bash
# Install dependencies
npm install

# Copy environment config (works as-is for local dev)
cp .env.example .env

# Start MongoDB (e.g., via Docker)
docker run -d -p 27017:27017 mongo:7

# Seed sample data + generate a dev auth token
npm run seed

# 57 tests should pass
npm test

# Start development server
npm run dev
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with auto-reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled server |
| `npm test` | Run test suite |
| `npm run lint` | Check code with ESLint |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run format` | Format code with Prettier |
| `npm run seed` | Seed sample bookmarks into MongoDB |

## API

### REST

All REST endpoints require a `Bearer` token in the `Authorization` header.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/capabilities` | List capabilities visible to REST callers |
| `GET` | `/api/capabilities/:name` | Get detail for a single capability |
| `POST` | `/api/execute` | Execute a capability |

**Execute request body:**
```json
{
  "capability": "bookmarks_create",
  "payload": {
    "url": "https://example.com",
    "title": "Example Site",
    "tags": ["demo"]
  }
}
```

### MCP (Model Context Protocol)

JSON-RPC 2.0 over HTTP. All requests go to `POST /mcp` with a Bearer token.

| Method | Description |
|--------|-------------|
| `initialize` | Handshake, returns server info |
| `tools/list` | List available tools |
| `tools/call` | Execute a tool by name |
| `ping` | Health check |

**Example tools/call:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "bookmarks_search",
    "arguments": { "query": "typescript" }
  }
}
```

#### MCP Rate Limits

MCP `tools/call` requests are rate-limited per authenticated user using cost units. More expensive tools and larger payloads consume more budget than cheap reads.

Rate-limit responses include:

- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`
- `X-RateLimit-Cost`
- `Retry-After` on blocked requests

When the budget is exceeded, the gateway returns HTTP `429` with a JSON-RPC error:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "error": {
    "code": -32000,
    "message": "Rate limit exceeded"
  }
}
```

### Health

`GET /health` returns `{ "status": "ok" }` (no auth required).

## Capability Pattern

To add a new capability, register it with the global registry:

```typescript
import { registry } from './core/registry';

registry.register({
  name: 'my_capability',
  description: 'Does something useful',
  visibility: 'all',
  inputSchema: {
    type: 'object',
    properties: {
      input: { type: 'string' }
    },
    required: ['input']
  },
  handler: async (payload, context) => {
    // payload is already validated against inputSchema
    // context has caller_type, caller_id, request_id, etc.
    return { success: true, data: { result: 'done' } };
  }
});
```

The capability is then automatically available through both the REST and MCP adapters (based on its visibility setting).

## Authentication

All endpoints (except `/health`) require a Bearer token. The seed script generates a dev token automatically:

```bash
npm run seed
# Outputs a token valid for 30 days + a curl example
```

Use it in requests:
```bash
curl -H "Authorization: Bearer <token>" http://localhost:3000/api/capabilities
```

## Domain: Bookmark Manager

The included capabilities demonstrate the pattern with a bookmark management domain:

- `bookmarks_create` -- Create a bookmark (url, title, tags, folder)
- `bookmarks_list` -- List bookmarks with optional folder/tag filters
- `bookmarks_get` -- Get a bookmark by ID
- `bookmarks_delete` -- Delete a bookmark by ID
- `bookmarks_search` -- Full-text search across titles, URLs, and tags
