# Implementation Notes

## Dependency Audit After `npm install`

After installing dependencies, `npm audit` reported:

```text
6 vulnerabilities (5 moderate, 1 high)
```

I did not address these vulnerabilities as part of the rate-limiting feature because dependency upgrades would expand the scope of the assignment and could introduce unrelated review noise. Still, they are worth documenting because this would matter before production deployment.

| Package | Direct? | Installed version | Vulnerable range | Latest published version | Severity | Advisory | Why it appears |
| --- | --- | ---: | --- | ---: | --- | --- | --- |
| `express` | Yes | `4.22.1` | `4.21.0 - 4.22.1 \|\| 5.0.0-alpha.1 - 5.0.1` | `5.2.1` | Moderate | [`GHSA-q8mj-m7cp-5q26`](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | Direct dependency affected through vulnerable `qs`; latest Express 4 is `4.22.2`. |
| `body-parser` | No | `1.20.4` | `1.20.3 - 1.20.4 \|\| 2.0.0-beta.1 - 2.0.2` | `2.2.2` | Moderate | [`GHSA-q8mj-m7cp-5q26`](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | Transitive dependency under `express`; affected through vulnerable `qs`; latest body-parser 1.x is `1.20.5`. |
| `qs` | No | `6.14.2` | `6.11.1 - 6.15.1` | `6.15.2` | Moderate | [`GHSA-q8mj-m7cp-5q26`](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | Transitive dependency under `express`, `body-parser`, and `superagent`; advisory reports remotely triggerable DoS in `qs.stringify`. |
| `fast-uri` | No | `3.1.0` | `<=3.1.1` | `3.1.2` | High | [`GHSA-q3j6-qgpj-74h6`](https://github.com/advisories/GHSA-q3j6-qgpj-74h6), [`GHSA-v39h-62p7-jpjc`](https://github.com/advisories/GHSA-v39h-62p7-jpjc) | Transitive dependency under `ajv`; advisories report path traversal and host confusion issues via percent-encoded URI segments/delimiters. |
| `follow-redirects` | No | `1.15.11` | `<=1.15.11` | `1.16.0` | Moderate | [`GHSA-r4q5-vmmm-2653`](https://github.com/advisories/GHSA-r4q5-vmmm-2653) | Transitive dependency under `mongodb-memory-server-core`; advisory reports leaking custom authentication headers to cross-domain redirect targets. |
| `uuid` | Yes | `10.0.0` | `<11.1.1` | `14.0.0` | Moderate | [`GHSA-w5hq-g745-h8pq`](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | Direct dependency; advisory reports missing buffer bounds check in v3/v5/v6 when a caller provides `buf`. |

### Audit Notes

- `ajv` itself is not listed as vulnerable by `npm audit`, but it brings in vulnerable `fast-uri@3.1.0`. The installed `ajv` is `8.18.0`; latest is `8.20.0`.
- `express@4.22.2` looks like the smallest compatible upgrade path for the Express / `qs` / `body-parser` findings while staying on Express 4.
- `uuid` requires a semver-major upgrade according to `npm audit`; the suggested fixed version is `uuid@14.0.0`.
- I would handle these in a separate dependency-maintenance PR with its own test pass and changelog review.

---

## Rate-Limit Design Rationale

The easiest implementation would have been a simple per-user request counter:

```text
user A -> 10 MCP tool calls per minute
user B -> 10 MCP tool calls per minute
```

That approach is straightforward, but it treats every `tools/call` as equal. In practice, that is not always fair or efficient:

- A tiny `bookmarks_get` request is cheap.
- A `bookmarks_search` can be more expensive because it uses text search and score sorting.
- A large payload should cost more than a small payload.
- Write operations such as `bookmarks_create` and `bookmarks_delete` carry more backend impact than a single indexed read.

For that reason, I implemented **cost-based rate limiting** instead of pure call-count limiting.

### Why Not Real Token Usage?

The ideal version would rate-limit by **real token usage**, because that would reflect the actual cost of LLM-driven activity. However, this gateway does not call an LLM provider directly. It exposes tools through REST and MCP; the model interaction happens outside this service, in clients such as Claude Code, Cursor, or Windsurf.

Because the gateway does not see the full prompt, model response, or provider usage metadata, it cannot reliably know real token counts.

To support true token-based limiting in production, the gateway would need one of these designs:

| Option | Reliability | Notes |
| --- | --- | --- |
| Client-reported token usage | Low for enforcement | Useful for telemetry, but clients can be wrong or untrusted. |
| Gateway as LLM proxy | High | Gateway would call the provider and receive real `usage` metadata. |
| Provider/internal usage telemetry | Medium to high | Good for quotas and billing, but may be delayed. |
| Local tokenizer estimate | Medium | Better than bytes, but model-specific and still approximate. |

Given this repository's current architecture, I used a deterministic **cost-unit estimate** based on:

```text
estimated cost = base tool cost + payload size cost
```

### Base Tool Costs

The base costs are intentionally simple heuristics based on the operation type, expected response size, and query complexity:

| Capability | Base cost | Rationale |
| --- | ---: | --- |
| `bookmarks_get` | `1` | Single-record lookup by ID; expected to be the cheapest operation. |
| `bookmarks_list` | `2` | Can return multiple records and sorts by `createdAt`. |
| `bookmarks_create` | `3` | Write operation; changes persisted state. |
| `bookmarks_delete` | `3` | Delete operation; changes persisted state. |
| `bookmarks_search` | `5` | Text search with score projection and score sorting; expected to be the most expensive current read path. |
| Unknown tool | `2` | Conservative default for future capabilities not explicitly weighted yet. |

Payload size is also included:

```text
payload cost = ceil(payload bytes / 1024)
```

with a minimum payload cost of `1`.

This keeps the approach cheap to compute, deterministic in tests, and easy to explain in review.

### Rate-Limit Block Logging

When an MCP `tools/call` request exceeds the configured cost-unit budget, the gateway now emits a structured warning log before returning the JSON-RPC error response.

The event is intentionally logged at the MCP adapter boundary, immediately after the rate-limit decision is made and before the `429` response is sent. This keeps the log close to the enforcement point and avoids logging blocked requests as successful capability executions.

Example event shape:

```json
{
  "level": "warn",
  "event": "mcp_rate_limit_blocked",
  "capability": "bookmarks_search",
  "caller_type": "mcp",
  "caller_id": "mcp-user",
  "limit": 100,
  "remaining": 4,
  "cost": 6,
  "reset_at": "2026-06-07T19:29:00.000Z",
  "retry_after_seconds": 60,
  "timestamp": "2026-06-07T19:28:59.000Z"
}
```

These fields are meant to make blocked traffic observable without changing client behavior:

| Field | Purpose |
| --- | --- |
| `event` | Stable identifier for dashboards and alerts. |
| `capability` | MCP capability that was blocked. |
| `caller_type` / `caller_id` | Caller context used to understand who exhausted the budget. |
| `limit`, `remaining`, `cost` | Cost-unit budget state at the time of the blocked request. |
| `reset_at`, `retry_after_seconds` | Timing data for support/debugging and alignment with response headers. |
| `timestamp` | Time when the block was logged. |

The adapter tests cover both the `429` response behavior and the warning log payload.

---

## Production Considerations

The current implementation uses an **in-memory fixed-window limiter**. This is appropriate for the exercise because it is small, easy to reason about, has no new dependencies, and demonstrates the behavior clearly.

However, it is not the right final design for a horizontally scaled production deployment.

### Limitation

Each Node.js process has its own memory:

```text
server A -> user budget map A
server B -> user budget map B
server C -> user budget map C
```

If requests for the same user are distributed across multiple servers, each server would enforce only its local view of that user's usage. The effective global limit would be higher than intended and inconsistent.

### Production Path

For production, I would move the limiter state to a shared store, most likely Redis:

```text
all servers -> Redis-backed rate-limit counters
```

Redis would allow:

- Shared per-user budgets across all app instances.
- Atomic increments.
- TTL-backed fixed windows or token buckets.
- Easier operational visibility.
- Consistent enforcement behind a load balancer.

The current in-memory implementation is therefore a good first step for the assignment, but I would document Redis-backed storage as the next production hardening step.

### Follow-up Checklist

To make this production-ready, the next work should focus on replacing local process memory with shared Redis-backed state and validating the operational behavior end to end:

- [ ] Define the Redis rate-limit key format, including user identity, MCP method, capability name, and time window.
- [ ] Decide whether production should keep a fixed-window algorithm or move to token bucket / sliding window for smoother traffic handling.
- [ ] Implement a Redis-backed limiter interface that matches the current `InMemoryRateLimiter` contract.
- [ ] Use atomic Redis operations or Lua scripts so concurrent requests cannot bypass the limit.
- [ ] Add TTLs to Redis keys so expired rate-limit windows are cleaned up automatically.
- [ ] Make the limiter implementation injectable so tests can use in-memory storage while production uses Redis.
- [ ] Add integration tests for the Redis-backed limiter, including concurrent requests and window expiration.
- [ ] Add configuration for Redis URL, connection timeout, retry policy, and failover behavior.
- [ ] Decide the failure mode if Redis is unavailable: fail closed for strict protection or fail open for service availability.
- [ ] Add metrics for allowed requests, blocked requests, consumed cost units, remaining budget, and Redis errors.
- [x] Add logs for blocked requests with user ID, capability name, cost, remaining budget, and reset time.
- [ ] Load test representative MCP traffic to validate the selected limits and cost weights.
- [ ] Document client behavior for `429`, `Retry-After`, and `X-RateLimit-*` headers.
- [ ] Review whether different users, roles, or API tiers should receive different cost-unit budgets.
- [ ] Revisit the cost model after collecting real production telemetry.

---

## AI Usage

I used Codex as an AI development assistant to inspect the repository, reason about the assignment requirements, design the rate-limiting approach, implement the changes, and validate the result with lint/build/test commands.

The following skills were used to guide the implementation. The install counts come from `npx skills find` and reflect the public `skills.sh` index at the time of writing.

| Skill | Repository reference | `skills.sh` reference | Skill stats | How it helped |
| --- | --- | --- | --- | --- |
| `api-rate-limiting` | [`secondsky/claude-skills`](https://github.com/secondsky/claude-skills/blob/main/plugins/api-rate-limiting/skills/api-rate-limiting/SKILL.md) | [`skills.sh`](https://skills.sh/secondsky/claude-skills/api-rate-limiting) | `259` installs | Guided the rate-limiting design choices, including per-user limits, cost-aware quotas, response headers, and the Redis recommendation for production. |
| `express-typescript` | [`mindrally/skills`](https://github.com/mindrally/skills/blob/main/express-typescript/SKILL.md) | [`skills.sh`](https://skills.sh/mindrally/skills/express-typescript) | `759` installs | Helped keep the implementation aligned with Express and TypeScript middleware/adapter patterns already present in the repository. |
| `typescript-mcp` | [`secondsky/claude-skills`](https://github.com/secondsky/claude-skills/blob/main/plugins/typescript-mcp/skills/typescript-mcp/SKILL.md) | [`skills.sh`](https://skills.sh/secondsky/claude-skills/typescript-mcp) | `86` installs | Helped reason about MCP tool execution boundaries and where MCP-specific rate limiting should live. |
| `javascript-typescript-jest` | [`github/awesome-copilot`](https://github.com/github/awesome-copilot/blob/main/skills/javascript-typescript-jest/SKILL.md) | [`skills.sh`](https://skills.sh/github/awesome-copilot/javascript-typescript-jest) | `10.9K` installs | Guided the Jest test structure for unit tests and adapter-level behavioral coverage. |
| `vitest` | [`jezweb/claude-skills`](https://github.com/jezweb/claude-skills/blob/main/plugins/dev-tools/skills/vitest/SKILL.md) | [`skills.sh`](https://skills.sh/jezweb/claude-skills/vitest) | `1K` installs | Used during test-tooling evaluation; the repository already used Jest, so the implementation kept the existing Jest setup instead of introducing Vitest. |
| `api-security-testing` | [`sickn33/antigravity-awesome-skills`](https://github.com/sickn33/antigravity-awesome-skills/blob/main/skills/api-security-testing/SKILL.md) | [`skills.sh`](https://skills.sh/sickn33/antigravity-awesome-skills/api-security-testing) | `503` installs | Helped validate the security-sensitive behavior around authenticated users, limit enforcement, and client-facing rate-limit responses. |

No additional AI-generated dependencies or external runtime services were added for the implementation. Before use, the skills listed above were also reviewed and approved by me, a human reviewer, to validate that they did not contain malicious code.
