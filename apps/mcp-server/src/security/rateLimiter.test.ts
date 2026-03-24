import { describe, expect, it } from "vitest";
import type { RedisClientType } from "redis";
import { RedisRateLimiter } from "./rateLimiter";

type FakeBucket = {
  count: number;
  resetAt: number;
};

class FakeRedisClient {
  private readonly buckets = new Map<string, FakeBucket>();
  private nowMs = 0;
  isOpen = true;

  advance(ms: number) {
    this.nowMs += ms;
  }

  async connect() {
    this.isOpen = true;
    return this;
  }

  async eval(_: string, options: { keys: string[]; arguments: string[] }) {
    const key = options.keys[0];
    const windowMs = Number(options.arguments[0] ?? "0");
    const existing = this.buckets.get(key);
    if (!existing || this.nowMs >= existing.resetAt) {
      const resetAt = this.nowMs + windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return [1, windowMs];
    }

    existing.count += 1;
    return [existing.count, Math.max(0, existing.resetAt - this.nowMs)];
  }
}

describe("RedisRateLimiter", () => {
  it("allows first request within a new window", async () => {
    const fake = new FakeRedisClient();
    const limiter = new RedisRateLimiter("redis://localhost:6379", fake as unknown as RedisClientType);

    const decision = await limiter.check("mcp:client-a", 2, 1000);
    expect(decision).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  it("blocks requests above max and returns retry-after from TTL", async () => {
    const fake = new FakeRedisClient();
    const limiter = new RedisRateLimiter("redis://localhost:6379", fake as unknown as RedisClientType);

    await limiter.check("funny:client-a", 1, 1500);
    const blocked = await limiter.check("funny:client-a", 1, 1500);

    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(2);
  });

  it("allows requests again after window expires", async () => {
    const fake = new FakeRedisClient();
    const limiter = new RedisRateLimiter("redis://localhost:6379", fake as unknown as RedisClientType);

    await limiter.check("mcp:client-b", 1, 1000);
    const blocked = await limiter.check("mcp:client-b", 1, 1000);
    expect(blocked.allowed).toBe(false);

    fake.advance(1001);

    const afterReset = await limiter.check("mcp:client-b", 1, 1000);
    expect(afterReset).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});
