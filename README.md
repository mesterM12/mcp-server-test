# Bun + Elysia MCP Wrapper (Keycloak OAuth)

A complete monorepo that wraps a tiny fake/funny REST API with an MCP JSON-RPC endpoint protected by Keycloak-issued OAuth/OIDC access tokens.

## Stack

- Bun + TypeScript
- Elysia backend
- Next.js frontend sample (`apps/web`)
- Turborepo monorepo
- Keycloak (self-hosted OAuth/OIDC provider)
- Vitest with coverage

## Monorepo Layout

- `apps/mcp-server`: Elysia REST + MCP server
- `apps/web`: Next.js sample frontend (Keycloak PKCE + MCP tool console)
- `packages/core`: shared domain logic and schemas
- `packages/test-utils`: reusable test token helpers
- `infra/keycloak`: realm/client bootstrap
- `docs`: Claude/OpenAI integration guides

## Quick Start (Local)

```bash
bun install
bun run dev
```

Or full Docker stack:

```bash
docker compose up --build
```

## Scripts

- `bun run dev`
- `bun run build`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run test:watch`
- `bun run test:coverage`
- `bun run docker:up`
- `bun run docker:down`
- `bun run docker:prod`
- `bun run security:scan`
- `bun run verify:all`
- `bun run deploy:prod`

## Environment

Copy `.env.example` to `.env` and adjust values as needed.

For production-style compose, copy `.env.prod.example` to `.env.prod` and set strong secrets.

Frontend-specific vars for `apps/web` are also included in `.env.example`:

- `MCP_SERVER_URL` (defaults to `http://localhost:3000`)
- `KEYCLOAK_ISSUER` (defaults to `http://localhost:8080/realms/mcp-local`)
- `KEYCLOAK_CLIENT_ID` (defaults to `mcp-local-client`)
- `KEYCLOAK_CLIENT_SECRET` (leave empty for public PKCE client)
- `NEXTAUTH_URL` (defaults to `http://localhost:3333`)
- `NEXTAUTH_SECRET` (set a long random value)

## Next.js PKCE frontend sample (`apps/web`)

The sample frontend demonstrates:
- user sign-in with Keycloak Authorization Code + PKCE
- server-side proxy calls from Next.js route handlers to `POST /mcp`
- interactive MCP tool calls for:
  - `tools/list`
  - `get_random_funny_task`
  - `list_funny_tasks`
  - `complete_funny_task`

Run just the frontend:

```bash
bun run --cwd apps/web dev
```

Then open:
- `http://localhost:3333`

Default local credentials from `infra/keycloak/realm-export.json`:
- username: `mcpuser`
- password: `mcppass`

## Testing

Run all tests:

```bash
bun run test
```

Run coverage:

```bash
bun run test:coverage
```

Run containerized Keycloak integration test:

```bash
RUN_KEYCLOAK_INTEGRATION=1 bun run --cwd apps/mcp-server test -- src/integration/keycloak.integration.test.ts
```

The integration suite now validates both:
- service-to-service `client_credentials` token flow
- full authorization-code + PKCE user flow

## One-command production deployment

1. Create and configure your production env file:
   ```bash
   cp .env.prod.example .env.prod
   ```
2. Deploy with gated verification and post-deploy smoke checks:
   ```bash
   bun run deploy:prod
   ```

Useful deployment flags:

```bash
scripts/deploy-prod.sh --env-file .env.prod --no-build
scripts/deploy-prod.sh --env-file .env.prod --skip-verify
```

This uses:
- `docker-compose.prod.yml` for Postgres + Keycloak + MCP server + Caddy
- `Caddyfile` for reverse-proxy entrypoints
- `scripts/verify-all.sh` for typecheck/lint/tests/coverage/integration/security scans
- `scripts/security-scan.sh` for dependency + secret-pattern checks (plus optional Trivy image scan)

Default local hostnames:
- MCP API: `https://mcp.localhost`
- Keycloak: `https://auth.localhost`

## Operations notes

See `docs/operations-prod.md` for certificate behavior, required env vars, smoke checks, and rollback.
