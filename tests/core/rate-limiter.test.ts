import { InMemoryRateLimiter } from '../../src/core/rate-limiter';

describe('InMemoryRateLimiter', () => {
  const windowMs = 60_000;
  const start = new Date('2026-06-07T12:00:00.000Z');

  it('allows requests while the user remains within the cost-unit budget', () => {
    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });

    const first = limiter.consume('user-1', 3, start);
    const second = limiter.consume('user-1', 4, start);

    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(7);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(3);
  });

  it('blocks a request when its cost would exceed the user budget', () => {
    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });

    limiter.consume('user-1', 6, start);
    const decision = limiter.consume('user-1', 5, new Date(start.getTime() + 1000));

    expect(decision.allowed).toBe(false);
    expect(decision.limit).toBe(10);
    expect(decision.cost).toBe(5);
    expect(decision.remaining).toBe(4);
    expect(decision.retryAfterSeconds).toBe(59);
  });

  it('keeps budgets isolated per user', () => {
    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });

    limiter.consume('user-1', 10, start);
    const blockedUser = limiter.consume('user-1', 1, start);
    const allowedUser = limiter.consume('user-2', 1, start);

    expect(blockedUser.allowed).toBe(false);
    expect(allowedUser.allowed).toBe(true);
    expect(allowedUser.remaining).toBe(9);
  });

  it('resets a user budget after the fixed window expires', () => {
    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });

    limiter.consume('user-1', 10, start);
    const blocked = limiter.consume('user-1', 1, new Date(start.getTime() + windowMs - 1));
    const allowed = limiter.consume('user-1', 1, new Date(start.getTime() + windowMs));

    expect(blocked.allowed).toBe(false);
    expect(allowed.allowed).toBe(true);
    expect(allowed.remaining).toBe(9);
  });

  it('blocks a single request whose cost is larger than the full budget', () => {
    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });

    const decision = limiter.consume('user-1', 11, start);

    expect(decision.allowed).toBe(false);
    expect(decision.remaining).toBe(10);
  });

  it('validates limiter configuration and request costs', () => {
    expect(() => new InMemoryRateLimiter({ limit: 0, windowMs })).toThrow(
      'Rate limit must be at least 1',
    );
    expect(() => new InMemoryRateLimiter({ limit: 10, windowMs: 0 })).toThrow(
      'Rate limit window must be at least 1 ms',
    );

    const limiter = new InMemoryRateLimiter({ limit: 10, windowMs });
    expect(() => limiter.consume('user-1', 0, start)).toThrow('Rate limit cost must be at least 1');
  });
});
