export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  cost: number;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

interface RateLimitEntry {
  used: number;
  windowStart: number;
}

export class InMemoryRateLimiter {
  private readonly entries = new Map<string, RateLimitEntry>();

  constructor(private readonly options: RateLimiterOptions) {
    if (options.limit < 1) {
      throw new Error('Rate limit must be at least 1');
    }
    if (options.windowMs < 1) {
      throw new Error('Rate limit window must be at least 1 ms');
    }
  }

  consume(key: string, cost: number, now: Date = new Date()): RateLimitDecision {
    if (cost < 1) {
      throw new Error('Rate limit cost must be at least 1');
    }

    const nowMs = now.getTime();
    const entry = this.getCurrentEntry(key, nowMs);
    const resetAtMs = entry.windowStart + this.options.windowMs;
    const nextUsed = entry.used + cost;

    if (nextUsed > this.options.limit) {
      return {
        allowed: false,
        limit: this.options.limit,
        cost,
        remaining: Math.max(0, this.options.limit - entry.used),
        resetAt: new Date(resetAtMs),
        retryAfterSeconds: this.getRetryAfterSeconds(resetAtMs, nowMs),
      };
    }

    entry.used = nextUsed;
    this.entries.set(key, entry);

    return {
      allowed: true,
      limit: this.options.limit,
      cost,
      remaining: this.options.limit - entry.used,
      resetAt: new Date(resetAtMs),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.entries.clear();
  }

  private getCurrentEntry(key: string, nowMs: number): RateLimitEntry {
    const entry = this.entries.get(key);

    if (!entry || nowMs >= entry.windowStart + this.options.windowMs) {
      return { used: 0, windowStart: nowMs };
    }

    return entry;
  }

  private getRetryAfterSeconds(resetAtMs: number, nowMs: number): number {
    return Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
  }
}
