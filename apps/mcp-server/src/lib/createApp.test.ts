import { beforeAll, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import type { KeyLike } from "jose";
import { createApp } from "./createApp";
import { TokenValidator } from "../auth/tokenValidator";
import type { AppEnv } from "../config/env";
import { InMemoryRateLimiter } from "../security/rateLimiter";

const env: AppEnv = {
  NODE_ENV: "test",
  PORT: 3000,
  KEYCLOAK_ISSUER_URL: "http://localhost:8080/realms/mcp-local",
  KEYCLOAK_AUDIENCE: "mcp-server",
  REDIS_URL: "redis://localhost:6379",
  REQUIRED_SCOPE: "mcp:tools",
  JWKS_CACHE_TTL_SECONDS: 300,
  MAX_REQUEST_BODY_BYTES: 32768,
  MCP_RATE_LIMIT_WINDOW_SECONDS: 60,
  MCP_RATE_LIMIT_MAX_REQUESTS: 120,
  FUNNY_RATE_LIMIT_WINDOW_SECONDS: 60,
  FUNNY_RATE_LIMIT_MAX_REQUESTS: 30
};

describe("createApp", () => {
  let token: string;
  let tokenValidator: TokenValidator;
  let privateSigningKey: KeyLike;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    privateSigningKey = privateKey;
    const jwk = await exportJWK(publicKey);
    tokenValidator = new TokenValidator({
      issuer: env.KEYCLOAK_ISSUER_URL,
      audience: env.KEYCLOAK_AUDIENCE,
      jwksResolver: createLocalJWKSet({
        keys: [{ ...jwk, kid: "test-key", alg: "RS256", use: "sig" }]
      })
    });

    token = await new SignJWT({ scope: "mcp:tools" })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(env.KEYCLOAK_ISSUER_URL)
      .setAudience(env.KEYCLOAK_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  });

  const mintToken = async (payload: Record<string, unknown>, options?: { issuer?: string; audience?: string; expiration?: string }) =>
    new SignJWT(payload)
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(options?.issuer ?? env.KEYCLOAK_ISSUER_URL)
      .setAudience(options?.audience ?? env.KEYCLOAK_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(options?.expiration ?? "5m")
      .sign(privateSigningKey);

  const createTestApp = (overrides: Partial<AppEnv> = {}) =>
    createApp(
      {
        ...env,
        ...overrides
      },
      {
        tokenValidator,
        rateLimiter: new InMemoryRateLimiter()
      }
    );

  it("returns health", async () => {
    const app = createTestApp();
    const response = await app.handle(new Request("http://localhost/health"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });

  it("returns oauth protected resource metadata", async () => {
    const app = createTestApp();
    const response = await app.handle(new Request("http://localhost/.well-known/oauth-protected-resource"));
    expect(response.status).toBe(200);
  });

  it("creates app with default dependencies", async () => {
    const app = createApp(env);
    const response = await app.handle(new Request("http://localhost/ready"));
    expect(response.status).toBe(200);
  });

  it("rejects MCP without token", async () => {
    const app = createTestApp();
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );

    expect(response.status).toBe(401);
  });

  it("accepts MCP with valid OIDC access token", async () => {
    const app = createTestApp();
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );

    expect(response.status).toBe(200);
    const json = (await response.json()) as { result: { tools: unknown[] } };
    expect(json.result.tools.length).toBeGreaterThan(0);
  });

  it("rejects MCP token with missing required scope", async () => {
    const app = createTestApp();
    const missingScopeToken = await mintToken({ scope: "profile email" });
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${missingScopeToken}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(401);
  });

  it("rejects MCP token with wrong audience", async () => {
    const app = createTestApp();
    const wrongAudienceToken = await mintToken({ scope: "mcp:tools" }, { audience: "other-service" });
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${wrongAudienceToken}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(401);
  });

  it("rejects MCP token with wrong issuer", async () => {
    const app = createTestApp();
    const wrongIssuerToken = await mintToken({ scope: "mcp:tools" }, { issuer: "http://localhost:8080/realms/other" });
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${wrongIssuerToken}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(401);
  });

  it("rejects expired MCP token at endpoint boundary", async () => {
    const app = createTestApp();
    const expiredToken = await mintToken({ scope: "mcp:tools" }, { expiration: "1 second ago" });
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${expiredToken}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(401);
  });

  it("serves funny REST API", async () => {
    const app = createTestApp();
    const response = await app.handle(new Request("http://localhost/api/v1/funny/tasks"));
    expect(response.status).toBe(200);
    const json = (await response.json()) as { tasks: unknown[] };
    expect(json.tasks.length).toBeGreaterThan(0);
  });

  it("completes and handles missing funny tasks", async () => {
    const app = createTestApp();
    const completeResponse = await app.handle(new Request("http://localhost/api/v1/funny/tasks/task-1/complete", { method: "POST" }));
    expect(completeResponse.status).toBe(200);

    const missingResponse = await app.handle(
      new Request("http://localhost/api/v1/funny/tasks/nope/complete", { method: "POST" })
    );
    expect(missingResponse.status).toBe(404);
  });

  it("rejects invalid funny complete path traversal", async () => {
    const app = createTestApp();
    const response = await app.handle(
      new Request("http://localhost/api/v1/funny/tasks/../bad/complete", { method: "POST" })
    );
    expect(response.status).toBe(404);
  });

  it("rate limits public funny routes", async () => {
    const app = createTestApp({
      FUNNY_RATE_LIMIT_MAX_REQUESTS: 1,
      FUNNY_RATE_LIMIT_WINDOW_SECONDS: 60
    });

    const first = await app.handle(
      new Request("http://localhost/api/v1/funny/tasks", {
        headers: { "x-forwarded-for": "203.0.113.10" }
      })
    );
    expect(first.status).toBe(200);

    const second = await app.handle(
      new Request("http://localhost/api/v1/funny/tasks", {
        headers: { "x-forwarded-for": "203.0.113.10" }
      })
    );
    expect(second.status).toBe(429);
  });

  it("rate limits /mcp and rejects oversized body", async () => {
    const app = createTestApp({
      MCP_RATE_LIMIT_MAX_REQUESTS: 1,
      MCP_RATE_LIMIT_WINDOW_SECONDS: 60,
      MAX_REQUEST_BODY_BYTES: 100
    });

    const request = () =>
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          "x-forwarded-for": "198.51.100.9"
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      });

    const first = await app.handle(request());
    expect(first.status).toBe(200);
    const second = await app.handle(request());
    expect(second.status).toBe(429);

    const oversized = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { large: "x".repeat(250) }
        })
      })
    );
    expect(oversized.status).toBe(413);
  });
});
