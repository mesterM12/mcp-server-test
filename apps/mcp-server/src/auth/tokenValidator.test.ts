import { beforeAll, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { AuthTokenError, extractBearerToken, TokenValidator } from "./tokenValidator";

const issuer = "http://localhost:8080/realms/mcp-local";
const audience = "mcp-server";

describe("TokenValidator", () => {
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  let jwksResolver: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const { publicKey, privateKey: generatedPrivateKey } = await generateKeyPair("RS256");
    privateKey = generatedPrivateKey;
    const jwk = await exportJWK(publicKey);
    jwksResolver = createLocalJWKSet({ keys: [{ ...jwk, kid: "main-key", use: "sig", alg: "RS256" }] });
  });

  const mint = async (options: { iss?: string; aud?: string; expOffset?: number }) =>
    new SignJWT({ scope: "mcp:tools" })
      .setProtectedHeader({ alg: "RS256", kid: "main-key" })
      .setIssuer(options.iss ?? issuer)
      .setAudience(options.aud ?? audience)
      .setSubject("test-user")
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + (options.expOffset ?? 300))
      .sign(privateKey);

  it("validates a correct token", async () => {
    const validator = new TokenValidator({ issuer, audience, jwksResolver });
    const token = await mint({});
    const payload = await validator.verify(token);
    expect(payload.sub).toBe("test-user");
  });

  it("rejects expired token", async () => {
    const validator = new TokenValidator({ issuer, audience, jwksResolver });
    const token = await mint({ expOffset: -30 });
    await expect(validator.verify(token)).rejects.toThrowError(AuthTokenError);
  });

  it("rejects wrong issuer", async () => {
    const validator = new TokenValidator({ issuer, audience, jwksResolver });
    const token = await mint({ iss: "http://localhost:8080/realms/other" });
    await expect(validator.verify(token)).rejects.toThrowError(AuthTokenError);
  });

  it("rejects wrong audience", async () => {
    const validator = new TokenValidator({ issuer, audience, jwksResolver });
    const token = await mint({ aud: "other-audience" });
    await expect(validator.verify(token)).rejects.toThrowError(AuthTokenError);
  });

  it("rejects malformed token", async () => {
    const validator = new TokenValidator({ issuer, audience, jwksResolver });
    await expect(validator.verify("not-a-jwt")).rejects.toThrowError(AuthTokenError);
  });

  it("requires JWKS set to include token kid (cache/refresh safety)", async () => {
    const { publicKey, privateKey: rotatedPrivate } = await generateKeyPair("RS256");
    const rotatedJwk = await exportJWK(publicKey);
    const rotatedResolver = createLocalJWKSet({
      keys: [{ ...rotatedJwk, kid: "rotated-key", use: "sig", alg: "RS256" }]
    });
    const token = await new SignJWT({ scope: "mcp:tools" })
      .setProtectedHeader({ alg: "RS256", kid: "rotated-key" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setExpirationTime("5m")
      .setIssuedAt()
      .sign(rotatedPrivate);

    await expect(new TokenValidator({ issuer, audience, jwksResolver }).verify(token)).rejects.toThrowError(
      AuthTokenError
    );
    await expect(new TokenValidator({ issuer, audience, jwksResolver: rotatedResolver }).verify(token)).resolves.toBeTruthy();
  });
});

describe("extractBearerToken", () => {
  it("extracts bearer token", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
  });

  it("fails for missing header", () => {
    expect(() => extractBearerToken(undefined)).toThrowError(AuthTokenError);
  });

  it("fails for wrong auth scheme", () => {
    expect(() => extractBearerToken("Basic foo")).toThrowError(AuthTokenError);
  });
});
