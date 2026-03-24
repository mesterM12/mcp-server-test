import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";

export class AuthTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthTokenError";
  }
}

export type TokenValidatorConfig = {
  issuer: string;
  audience: string;
  jwksUri?: string;
  jwksCacheTtlSeconds?: number;
  jwksResolver?: JWTVerifyGetKey;
};

export class TokenValidator {
  #issuer: string;
  #audience: string;
  #resolver: JWTVerifyGetKey;

  constructor(config: TokenValidatorConfig) {
    this.#issuer = config.issuer;
    this.#audience = config.audience;
    this.#resolver =
      config.jwksResolver ??
      createRemoteJWKSet(
        new URL(config.jwksUri ?? `${config.issuer.replace(/\/$/, "")}/protocol/openid-connect/certs`),
        {
          cacheMaxAge: (config.jwksCacheTtlSeconds ?? 300) * 1000
        }
      );
  }

  async verify(accessToken: string): Promise<JWTPayload> {
    try {
      const { payload } = await jwtVerify(accessToken, this.#resolver, {
        issuer: this.#issuer,
        audience: this.#audience
      });
      return payload;
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown JWT verification error";
      throw new AuthTokenError(`Invalid access token: ${message}`);
    }
  }
}

export const extractBearerToken = (authorizationHeader?: string | null): string => {
  if (!authorizationHeader) {
    throw new AuthTokenError("Missing Authorization header");
  }

  const [scheme, token] = authorizationHeader.trim().split(/\s+/);
  if (scheme !== "Bearer" || !token) {
    throw new AuthTokenError("Authorization header must use Bearer token");
  }

  return token;
};
