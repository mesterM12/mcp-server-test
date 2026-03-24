import { SignJWT, exportJWK, generateKeyPair, type KeyLike } from "jose";

export const createJwtTestContext = async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  return { publicKey, privateKey, jwk };
};

export const mintAccessToken = async (options: {
  privateKey: KeyLike;
  issuer: string;
  audience: string;
  scope?: string;
  subject?: string;
  expiresInSeconds?: number;
}) => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ scope: options.scope ?? "mcp:tools" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(options.issuer)
    .setAudience(options.audience)
    .setSubject(options.subject ?? "local-dev-user")
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresInSeconds ?? 300))
    .sign(options.privateKey);
};
