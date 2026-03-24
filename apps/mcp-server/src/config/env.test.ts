import { describe, expect, it } from "vitest";
import { loadEnv } from "./env";

describe("loadEnv", () => {
  it("loads valid env with defaults", () => {
    const env = loadEnv({
      KEYCLOAK_ISSUER_URL: "http://localhost:8080/realms/mcp-local",
      KEYCLOAK_AUDIENCE: "mcp-server",
      REDIS_URL: "redis://localhost:6379"
    });

    expect(env.PORT).toBe(3000);
    expect(env.REQUIRED_SCOPE).toBe("mcp:tools");
    expect(env.NODE_ENV).toBe("development");
    expect(env.MAX_REQUEST_BODY_BYTES).toBe(32768);
    expect(env.MCP_RATE_LIMIT_MAX_REQUESTS).toBe(120);
    expect(env.FUNNY_RATE_LIMIT_MAX_REQUESTS).toBe(30);
  });

  it("throws for missing required values", () => {
    expect(() => loadEnv({})).toThrowError(/Invalid environment configuration/);
  });

  it("throws for invalid URL", () => {
    expect(() =>
      loadEnv({
        KEYCLOAK_ISSUER_URL: "not-a-url",
        KEYCLOAK_AUDIENCE: "mcp-server",
        REDIS_URL: "redis://localhost:6379"
      })
    ).toThrowError(/KEYCLOAK_ISSUER_URL/);
  });

  it("throws for invalid request size limit", () => {
    expect(() =>
      loadEnv({
        KEYCLOAK_ISSUER_URL: "http://localhost:8080/realms/mcp-local",
        KEYCLOAK_AUDIENCE: "mcp-server",
        REDIS_URL: "redis://localhost:6379",
        MAX_REQUEST_BODY_BYTES: "12"
      })
    ).toThrowError(/MAX_REQUEST_BODY_BYTES/);
  });

  it("throws for invalid redis URL scheme", () => {
    expect(() =>
      loadEnv({
        KEYCLOAK_ISSUER_URL: "http://localhost:8080/realms/mcp-local",
        KEYCLOAK_AUDIENCE: "mcp-server",
        REDIS_URL: "http://localhost:6379"
      })
    ).toThrowError(/REDIS_URL/);
  });
});
