# Claude MCP Setup (Keycloak OAuth)

## 1) Start local stack

```bash
docker compose up --build
```

This starts:
- Keycloak at `http://localhost:8080`
- MCP server at `http://localhost:3000/mcp`

## 2) Keycloak realm/client defaults

- Realm: `mcp-local`
- Test user: `mcpuser` / `mcppass`
- Public client: `mcp-local-client`
- Required MCP scope: `mcp:tools`

## 3) OAuth metadata URLs

- Issuer: `http://localhost:8080/realms/mcp-local`
- OIDC discovery: `http://localhost:8080/realms/mcp-local/.well-known/openid-configuration`
- MCP resource metadata: `http://localhost:3000/.well-known/oauth-protected-resource`

## 4) Configure Claude MCP server

Use:
- MCP endpoint: `http://localhost:3000/mcp`
- OAuth issuer/discovery above
- Client ID: `mcp-local-client`
- Scope: `mcp:tools`

For local loopback callback, allow `http://localhost:*/*` in Keycloak client redirect URIs (already preconfigured in realm import).

### JSON snippet (Claude Desktop style)

```json
{
  "mcpServers": {
    "funny-keycloak-mcp": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "oauth": {
        "issuer": "http://localhost:8080/realms/mcp-local",
        "clientId": "mcp-local-client",
        "scopes": ["mcp:tools"]
      }
    }
  }
}
```

If your Claude build expects discovery instead of issuer, use:

```json
{
  "mcpServers": {
    "funny-keycloak-mcp": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "oauth": {
        "discoveryUrl": "http://localhost:8080/realms/mcp-local/.well-known/openid-configuration",
        "clientId": "mcp-local-client",
        "scopes": ["mcp:tools"]
      }
    }
  }
}
```

## 5) Troubleshooting

- `401 unauthorized`: token missing or wrong audience/scope.
- `Invalid access token`: check issuer/audience mismatch in `.env`.
- Missing tools: call `initialize` then `tools/list`.
