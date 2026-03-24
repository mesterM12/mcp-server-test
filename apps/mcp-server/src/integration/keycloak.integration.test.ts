import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createApp } from "../lib/createApp";
import type { AppEnv } from "../config/env";

const shouldRun = process.env.RUN_KEYCLOAK_INTEGRATION === "1";
const managedExternally = process.env.INTEGRATION_MANAGED_KEYCLOAK === "1";
const repoRoot = new URL("../../../../", import.meta.url);
const rootPath = decodeURIComponent(repoRoot.pathname);
const testIssuerUrl = process.env.KEYCLOAK_TEST_ISSUER_URL ?? "http://localhost:8080/realms/mcp-local";
const testRedisUrl = process.env.REDIS_TEST_URL ?? "redis://localhost:6379";

const env: AppEnv = {
  NODE_ENV: "test",
  PORT: 3000,
  KEYCLOAK_ISSUER_URL: testIssuerUrl,
  KEYCLOAK_AUDIENCE: "mcp-server",
  REDIS_URL: testRedisUrl,
  REQUIRED_SCOPE: "mcp:tools",
  JWKS_CACHE_TTL_SECONDS: 300,
  MAX_REQUEST_BODY_BYTES: 32768,
  MCP_RATE_LIMIT_WINDOW_SECONDS: 60,
  MCP_RATE_LIMIT_MAX_REQUESTS: 120,
  FUNNY_RATE_LIMIT_WINDOW_SECONDS: 60,
  FUNNY_RATE_LIMIT_MAX_REQUESTS: 30
};

const waitForKeycloak = async () => {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`${env.KEYCLOAK_ISSUER_URL}/.well-known/openid-configuration`);
      if (response.ok) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Keycloak did not become ready in time");
};

class CookieJar {
  private readonly values = new Map<string, string>();

  addFromResponse(response: Response) {
    const headerBag = response.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = headerBag.getSetCookie?.() ?? [];
    if (setCookies.length === 0) {
      const single = response.headers.get("set-cookie");
      if (single) {
        setCookies.push(single);
      }
    }

    for (const cookie of setCookies) {
      const [nameValue] = cookie.split(";");
      if (!nameValue) {
        continue;
      }
      const separator = nameValue.indexOf("=");
      if (separator === -1) {
        continue;
      }
      const name = nameValue.slice(0, separator).trim();
      const value = nameValue.slice(separator + 1).trim();
      if (name.length > 0) {
        this.values.set(name, value);
      }
    }
  }

  toHeader() {
    return [...this.values.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

const parseLoginAction = (html: string) => {
  const match = html.match(/<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/i);
  if (!match?.[1]) {
    throw new Error("Unable to locate Keycloak login form action");
  }
  return match[1].replaceAll("&amp;", "&");
};

const createPkcePair = () => {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
};

const parseFirstFormAction = (html: string) => {
  const match = html.match(/<form[^>]*action="([^"]+)"/i);
  return match?.[1]?.replaceAll("&amp;", "&") ?? null;
};

const extractHiddenInputs = (html: string) => {
  const params = new URLSearchParams();
  const inputRegex = /<input[^>]*type="hidden"[^>]*>/gi;
  const nameRegex = /name="([^"]+)"/i;
  const valueRegex = /value="([^"]*)"/i;

  for (const inputTag of html.match(inputRegex) ?? []) {
    const name = inputTag.match(nameRegex)?.[1];
    if (!name) {
      continue;
    }
    const value = inputTag.match(valueRegex)?.[1] ?? "";
    params.set(name, value);
  }

  return params;
};

const resolveAuthorizationCode = async (initialRedirect: string, cookieJar: CookieJar, redirectUri: string, state: string) => {
  let currentRedirect = initialRedirect;

  for (let i = 0; i < 5; i += 1) {
    const parsed = new URL(currentRedirect, env.KEYCLOAK_ISSUER_URL);
    const code = parsed.searchParams.get("code");
    if (code) {
      const returnedState = parsed.searchParams.get("state");
      if (returnedState) {
        expect(returnedState).toBe(state);
      }
      return code;
    }

    if (parsed.origin + parsed.pathname === redirectUri) {
      throw new Error("Authorization redirect reached callback without code");
    }

    const followResponse = await fetch(parsed, {
      redirect: "manual",
      headers: {
        cookie: cookieJar.toHeader()
      }
    });
    cookieJar.addFromResponse(followResponse);
    const nextRedirect = followResponse.headers.get("location");

    if (nextRedirect) {
      currentRedirect = nextRedirect;
      continue;
    }

    if (followResponse.status === 200) {
      const html = await followResponse.text();
      const formAction = parseFirstFormAction(html);
      if (!formAction) {
        break;
      }

      const formData = extractHiddenInputs(html);
      if (parsed.searchParams.get("execution") === "VERIFY_PROFILE") {
        if (!formData.has("firstName")) {
          formData.set("firstName", "Mcp");
        }
        if (!formData.has("lastName")) {
          formData.set("lastName", "User");
        }
        if (!formData.has("email")) {
          formData.set("email", "mcpuser@example.com");
        }
      }

      const submitResponse = await fetch(new URL(formAction, parsed).toString(), {
        method: "POST",
        redirect: "manual",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          cookie: cookieJar.toHeader()
        },
        body: formData
      });
      cookieJar.addFromResponse(submitResponse);
      const submitRedirect = submitResponse.headers.get("location");
      if (!submitRedirect) {
        break;
      }
      currentRedirect = submitRedirect;
      continue;
    }

    break;
  }

  throw new Error("Unable to resolve authorization code redirect");
};

describe.runIf(shouldRun)("Keycloak integration", () => {
  beforeAll(async () => {
    if (!managedExternally) {
      execSync("docker compose up -d keycloak redis", { cwd: rootPath, stdio: "inherit" });
    }
    await waitForKeycloak();
  }, 120000);

  afterAll(() => {
    if (!managedExternally) {
      execSync("docker compose down -v", { cwd: rootPath, stdio: "inherit" });
    }
  });

  it("accepts a keycloak-issued token on MCP endpoint", async () => {
    const tokenResponse = await fetch(`${env.KEYCLOAK_ISSUER_URL}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: "mcp-service-client",
        client_secret: "mcp-secret",
        scope: "mcp:tools"
      })
    });

    expect(tokenResponse.status).toBe(200);
    const tokenJson = (await tokenResponse.json()) as { access_token: string };
    const app = createApp(env);
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${tokenJson.access_token}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(200);
  }, 120000);

  it("completes authorization-code PKCE flow and can call MCP", async () => {
    const jar = new CookieJar();
    const state = randomBytes(16).toString("hex");
    const nonce = randomBytes(16).toString("hex");
    const redirectUri = "http://localhost:3333/callback";
    const { verifier, challenge } = createPkcePair();

    const authorizeUrl = new URL(`${env.KEYCLOAK_ISSUER_URL}/protocol/openid-connect/auth`);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", "mcp-local-client");
    authorizeUrl.searchParams.set("scope", "mcp:tools");
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("nonce", nonce);
    authorizeUrl.searchParams.set("code_challenge", challenge);
    authorizeUrl.searchParams.set("code_challenge_method", "S256");

    const authResponse = await fetch(authorizeUrl, { redirect: "manual" });
    jar.addFromResponse(authResponse);
    expect(authResponse.status).toBe(200);
    const authHtml = await authResponse.text();
    const formAction = parseLoginAction(authHtml);
    const loginAction = new URL(formAction, env.KEYCLOAK_ISSUER_URL).toString();

    const loginResponse = await fetch(loginAction, {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: jar.toHeader()
      },
      body: new URLSearchParams({
        username: "mcpuser",
        password: "mcppass"
      })
    });

    jar.addFromResponse(loginResponse);
    expect(loginResponse.status).toBeGreaterThanOrEqual(300);
    expect(loginResponse.status).toBeLessThan(400);

    const loginRedirect = loginResponse.headers.get("location");
    expect(loginRedirect).toBeTruthy();

    const code = await resolveAuthorizationCode(loginRedirect ?? "", jar, redirectUri, state);

    const tokenResponse = await fetch(`${env.KEYCLOAK_ISSUER_URL}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: "mcp-local-client",
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier
      })
    });

    expect(tokenResponse.status).toBe(200);
    const tokenJson = (await tokenResponse.json()) as { access_token: string };
    const app = createApp(env);
    const response = await app.handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${tokenJson.access_token}`
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    );
    expect(response.status).toBe(200);
  }, 120000);
});

describe.skipIf(shouldRun)("Keycloak integration skipped by default", () => {
  it("set RUN_KEYCLOAK_INTEGRATION=1 to run containerized auth tests", () => {
    expect(true).toBe(true);
  });
});
