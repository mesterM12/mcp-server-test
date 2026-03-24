import { describe, expect, it } from "vitest";
import { createJwtTestContext, mintAccessToken } from "./index";

describe("test-utils jwt helpers", () => {
  it("creates signing context and mints token", async () => {
    const ctx = await createJwtTestContext();
    const token = await mintAccessToken({
      privateKey: ctx.privateKey,
      issuer: "http://localhost/issuer",
      audience: "test-audience"
    });

    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(3);
  });
});
