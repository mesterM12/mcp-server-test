import type { JWTPayload } from "jose";
import { AuthTokenError } from "./tokenValidator";

const getScopeValues = (payload: JWTPayload): string[] => {
  const raw = payload.scope;
  if (typeof raw !== "string") {
    return [];
  }

  return raw
    .split(" ")
    .map((entry) => entry.trim())
    .filter(Boolean);
};

export const requireScopes = (payload: JWTPayload, requiredScopes: string[]): void => {
  const tokenScopes = new Set(getScopeValues(payload));
  const missing = requiredScopes.filter((scope) => !tokenScopes.has(scope));

  if (missing.length > 0) {
    throw new AuthTokenError(`Access token missing required scope(s): ${missing.join(", ")}`);
  }
};
