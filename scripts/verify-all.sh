#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "$1 is required." >&2
    exit 1
  fi
}

HAS_BUN=0
if command -v bun >/dev/null 2>&1; then
  HAS_BUN=1
fi

VERIFY_IMAGE="${VERIFY_IMAGE:-mcp-verify:local}"

ensure_verify_image() {
  if ! docker image inspect "$VERIFY_IMAGE" >/dev/null 2>&1; then
    echo "[verify] building $VERIFY_IMAGE for Linux-native checks"
    docker build -f Dockerfile.dev -t "$VERIFY_IMAGE" .
  fi
}

if [[ "$HAS_BUN" -eq 0 ]]; then
  echo "[verify] bun not found; using Docker fallback"
  require_cmd docker
  ensure_verify_image
fi

run_bun() {
  if [[ "$HAS_BUN" -eq 1 ]]; then
    bun "$@"
  else
    docker run --rm "$VERIFY_IMAGE" bun "$@"
  fi
}

echo "[verify] typecheck"
run_bun run typecheck

echo "[verify] lint"
run_bun run lint

echo "[verify] unit/integration test suite"
run_bun run test

echo "[verify] coverage"
run_bun run test:coverage

echo "[verify] keycloak integration tests (client credentials + PKCE)"
if [[ "$HAS_BUN" -eq 1 ]]; then
  RUN_KEYCLOAK_INTEGRATION=1 bun run --cwd apps/mcp-server test -- src/integration/keycloak.integration.test.ts
else
  ensure_verify_image
  docker compose up -d keycloak
  trap 'docker compose down -v' EXIT
  docker run --rm \
    --add-host host.docker.internal:host-gateway \
    -e RUN_KEYCLOAK_INTEGRATION=1 \
    -e INTEGRATION_MANAGED_KEYCLOAK=1 \
    -e KEYCLOAK_TEST_ISSUER_URL=http://host.docker.internal:8080/realms/mcp-local \
    "$VERIFY_IMAGE" \
    bun run --cwd apps/mcp-server test -- src/integration/keycloak.integration.test.ts
  docker compose down -v
  trap - EXIT
fi

echo "[verify] security scans"
bash scripts/security-scan.sh

echo "[verify] all checks passed"
