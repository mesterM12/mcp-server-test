# OpenAI MCP Setup (Keycloak OAuth)

## 1) Start local stack

```bash
docker compose up --build
```

## 2) Endpoints

- MCP URL: `http://localhost:3000/mcp`
- Protected-resource metadata: `http://localhost:3000/.well-known/oauth-protected-resource`
- Issuer: `http://localhost:8080/realms/mcp-local`
- OIDC discovery: `http://localhost:8080/realms/mcp-local/.well-known/openid-configuration`

## 3) OAuth client settings

- Client ID: `mcp-local-client`
- Flow: Authorization Code + PKCE (S256)
- Scope: `mcp:tools`
- Redirect URI pattern: `http://localhost:*/*`

### JSON snippet (OpenAI MCP connector style)

```json
{
  "name": "funny-keycloak-mcp",
  "transport": {
    "type": "http",
    "url": "http://localhost:3000/mcp"
  },
  "oauth": {
    "issuer": "http://localhost:8080/realms/mcp-local",
    "client_id": "mcp-local-client",
    "scopes": ["mcp:tools"]
  }
}
```

Alternative with explicit discovery endpoint:

```json
{
  "name": "funny-keycloak-mcp",
  "transport": {
    "type": "http",
    "url": "http://localhost:3000/mcp"
  },
  "oauth": {
    "discovery_url": "http://localhost:8080/realms/mcp-local/.well-known/openid-configuration",
    "client_id": "mcp-local-client",
    "scopes": ["mcp:tools"]
  }
}
```

## 4) Token validation expectations in MCP server

The Bun/Elysia server enforces:
- valid JWT signature from Keycloak JWKS
- `iss` equals `KEYCLOAK_ISSUER_URL`
- `aud` includes `KEYCLOAK_AUDIENCE` (`mcp-server` by default)
- `scope` includes `REQUIRED_SCOPE` (`mcp:tools`)

## 5) Common errors

- `401` + missing scope: request scope `mcp:tools`.
- `401` + wrong issuer: use same host/protocol for token and server env.
- `500` auth failure: Keycloak not reachable from server container.
