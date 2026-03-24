import { describe, expect, it } from "vitest";
import { mapAuthErrorToStatus } from "./authenticate";
import { AuthTokenError } from "./tokenValidator";

describe("mapAuthErrorToStatus", () => {
  it("maps auth token errors to 401", () => {
    const result = mapAuthErrorToStatus(new AuthTokenError("bad token"));
    expect(result.status).toBe(401);
    expect(result.body).toEqual({ error: "unauthorized", message: "Authentication failed" });
  });

  it("maps unknown errors to 500", () => {
    const result = mapAuthErrorToStatus(new Error("boom"));
    expect(result.status).toBe(500);
  });
});
