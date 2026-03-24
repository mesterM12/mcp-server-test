import { createClient, type RedisClientType } from "redis";

type RateLimitBucket = {
  count: number;
  resetAt: number;
};

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export interface RateLimiter {
  check(key: string, maxRequests: number, windowMs: number, now?: number): Promise<RateLimitResult>;
}

const WINDOW_COUNTER_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return { current, ttl }
`;

type RedisEvalResult = [number | string, number | string];

export class RedisRateLimiter implements RateLimiter {
  private readonly client: RedisClientType;

  constructor(redisUrl: string, client?: RedisClientType) {
    if (client) {
      this.client = client;
      return;
    }

    this.client = createClient({ url: redisUrl });
  }

  async check(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult> {
    if (!this.client.isOpen) {
      await this.client.connect();
    }

    const result = (await this.client.eval(WINDOW_COUNTER_SCRIPT, {
      keys: [key],
      arguments: [String(windowMs)]
    })) as RedisEvalResult;

    const count = Number(result[0] ?? 0);
    const ttlMs = Number(result[1] ?? 0);
    const remainingSeconds = Math.max(1, Math.ceil(Math.max(0, ttlMs) / 1000));

    return {
      allowed: count <= maxRequests,
      retryAfterSeconds: count <= maxRequests ? 0 : remainingSeconds
    };
  }
}

export class InMemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  async check(key: string, maxRequests: number, windowMs: number, now = Date.now()): Promise<RateLimitResult> {
    const existing = this.buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      this.buckets.set(key, {
        count: 1,
        resetAt: now + windowMs
      });
      this.cleanupExpired(now);
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
      };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private cleanupExpired(now: number) {
    if (this.buckets.size < 500) {
      return;
    }

    for (const [key, bucket] of this.buckets.entries()) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(key);
      }
    }
  }
}

const getForwardedIp = (forwardedFor: string | null) => {
  if (!forwardedFor) {
    return null;
  }

  // In proxy chains, the rightmost entry is typically the closest trusted proxy hop.
  // Using the leftmost value lets clients spoof X-Forwarded-For and evade per-IP limits.
  const parts = forwardedFor.split(",");
  const last = parts[parts.length - 1];
  const trimmed = last?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
};

export const getClientIdentifier = (request: Request): string => {
  const realIp = request.headers.get("x-real-ip");
  const forwardedIp = getForwardedIp(request.headers.get("x-forwarded-for"));
  const cfIp = request.headers.get("cf-connecting-ip");

  return cfIp ?? realIp ?? forwardedIp ?? "unknown";
};
