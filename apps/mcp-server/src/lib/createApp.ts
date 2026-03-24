import { Elysia } from "elysia";
import { FunnyTaskService } from "@repo/core";
import type { AppEnv } from "../config/env";
import { createFunnyRoutes } from "../rest/funnyRoutes";
import { createMcpRequestHandler } from "../mcp/handler";
import { authenticateMcpRequest, mapAuthErrorToStatus } from "../auth/authenticate";
import { TokenValidator } from "../auth/tokenValidator";
import { getClientIdentifier, RedisRateLimiter, type RateLimiter } from "../security/rateLimiter";
import { SECURITY_HEADERS } from "../security/securityHeaders";

type CreateAppDeps = {
  service?: FunnyTaskService;
  tokenValidator?: TokenValidator;
  rateLimiter?: RateLimiter;
};

export const createApp = (env: AppEnv, deps: CreateAppDeps = {}) => {
  const service = deps.service ?? new FunnyTaskService();
  const rateLimiter = deps.rateLimiter ?? new RedisRateLimiter(env.REDIS_URL);
  const mcpRateLimitWindowMs = env.MCP_RATE_LIMIT_WINDOW_SECONDS * 1000;
  const funnyRateLimitWindowMs = env.FUNNY_RATE_LIMIT_WINDOW_SECONDS * 1000;
  const tokenValidator =
    deps.tokenValidator ??
    new TokenValidator({
      issuer: env.KEYCLOAK_ISSUER_URL,
      audience: env.KEYCLOAK_AUDIENCE,
      jwksCacheTtlSeconds: env.JWKS_CACHE_TTL_SECONDS
    });
  const handleMcpRequest = createMcpRequestHandler(service);

  return new Elysia()
    .onAfterHandle(({ set }) => {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        set.headers[name] = value;
      }
    })
    .get("/health", () => ({ status: "ok" }))
    .get("/ready", () => ({ ready: true }))
    .get("/.well-known/oauth-protected-resource", () => ({
      resource: "funny-mcp-server",
      authorization_servers: [env.KEYCLOAK_ISSUER_URL],
      scopes_supported: [env.REQUIRED_SCOPE]
    }))
    .use(
      createFunnyRoutes(service, {
        rateLimiter,
        rateLimitWindowMs: funnyRateLimitWindowMs,
        rateLimitMaxRequests: env.FUNNY_RATE_LIMIT_MAX_REQUESTS
      })
    )
    .post("/mcp", async ({ request, headers, body, set }) => {
      const contentLengthHeader = request.headers.get("content-length");
      const payloadLength = contentLengthHeader ? Number(contentLengthHeader) : JSON.stringify(body).length;
      if (!Number.isFinite(payloadLength) || payloadLength > env.MAX_REQUEST_BODY_BYTES) {
        set.status = 413;
        return { error: "payload_too_large", message: "Request body exceeded size limit" };
      }

      const authHeader = request.headers.get("authorization");
      const keySuffix = authHeader ? authHeader.slice(0, 24) : "anon";
      const rateLimitKey = `mcp:${getClientIdentifier(request)}:${keySuffix}`;
      const mcpLimit = await rateLimiter.check(rateLimitKey, env.MCP_RATE_LIMIT_MAX_REQUESTS, mcpRateLimitWindowMs);
      set.headers["x-ratelimit-limit"] = String(env.MCP_RATE_LIMIT_MAX_REQUESTS);
      if (!mcpLimit.allowed) {
        set.status = 429;
        set.headers["retry-after"] = String(mcpLimit.retryAfterSeconds);
        return { error: "rate_limited", message: "Too many requests" };
      }

      try {
        await authenticateMcpRequest({
          authorizationHeader: headers.authorization,
          tokenValidator,
          requiredScope: env.REQUIRED_SCOPE
        });
      } catch (error) {
        const mapped = mapAuthErrorToStatus(error);
        set.status = mapped.status;
        return mapped.body;
      }

      return handleMcpRequest(body);
    });
};
