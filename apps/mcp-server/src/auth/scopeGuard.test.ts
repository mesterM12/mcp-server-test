import { describe, expect, it } from "vitest";
import { requireScopes } from "./scopeGuard";
import { AuthTokenError } from "./tokenValidator";

describe("requireScopes", () => {
  it("passes when required scope exists", () => {
    expect(() => requireScopes({ scope: "mcp:tools profile" }, ["mcp:tools"])).not.toThrow();
  });

  it("fails when scope is missing", () => {
    expect(() => requireScopes({ scope: "profile email" }, ["mcp:tools"])).toThrowError(AuthTokenError);
  });

  it("handles multiple required scopes", () => {
    expect(() => requireScopes({ scope: "mcp:tools admin profile" }, ["mcp:tools", "admin"])).not.toThrow();
  });

  it("fails when scope claim is missing", () => {
    expect(() => requireScopes({}, ["mcp:tools"])).toThrowError(AuthTokenError);
  });

  it("is strict about exact case", () => {
    expect(() => requireScopes({ scope: "MCP:TOOLS" }, ["mcp:tools"])).toThrowError(AuthTokenError);
  });
});
