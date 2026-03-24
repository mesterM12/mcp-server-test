import { requireScopes } from "./scopeGuard";
import { AuthTokenError, extractBearerToken, TokenValidator } from "./tokenValidator";

export const authenticateMcpRequest = async (options: {
  authorizationHeader?: string | null;
  tokenValidator: TokenValidator;
  requiredScope: string;
}) => {
  const token = extractBearerToken(options.authorizationHeader);
  const payload = await options.tokenValidator.verify(token);
  requireScopes(payload, [options.requiredScope]);
  return payload;
};

export const mapAuthErrorToStatus = (error: unknown): { status: number; body: unknown } => {
  if (error instanceof AuthTokenError) {
    return {
      status: 401,
      body: { error: "unauthorized", message: "Authentication failed" }
    };
  }

  return {
    status: 500,
    body: { error: "internal_server_error", message: "Unexpected authentication failure" }
  };
};
