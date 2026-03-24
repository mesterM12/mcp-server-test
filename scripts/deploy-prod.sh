#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${ENV_FILE:-.env.prod}"
SKIP_VERIFY="${SKIP_VERIFY:-0}"
NO_BUILD="${NO_BUILD:-0}"
REALM_NAME="${KEYCLOAK_REALM:-mcp-local}"

usage() {
  cat <<'EOF'
Usage: scripts/deploy-prod.sh [options]

Options:
  --env-file <path>   Path to production env file (default: .env.prod)
  --skip-verify       Skip pre-deploy verify-all gates
  --no-build          Skip image build during compose up
  -h, --help          Show this help

Examples:
  bun run deploy:prod
  ENV_FILE=.env.prod scripts/deploy-prod.sh
  scripts/deploy-prod.sh --env-file .env.prod --no-build
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:-}"
      shift 2
      ;;
    --skip-verify)
      SKIP_VERIFY=1
      shift
      ;;
    --no-build)
      NO_BUILD=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE. Copy .env.prod.example and set strong secrets." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "curl is required for post-deploy checks." >&2
  exit 1
fi

if ! command -v awk >/dev/null 2>&1; then
  echo "awk is required." >&2
  exit 1
fi

read_env_value() {
  local key="$1"
  local default_value="${2:-}"
  local from_file
  from_file="$(awk -F= -v k="$key" '$1==k {print substr($0, index($0, "=")+1)}' "$ENV_FILE" | tail -n 1)"
  if [[ -n "$from_file" ]]; then
    echo "$from_file"
  else
    echo "$default_value"
  fi
}

wait_for_url() {
  local url="$1"
  local label="$2"
  local max_attempts="${3:-60}"
  local sleep_seconds="${4:-2}"

  for ((i=1; i<=max_attempts; i+=1)); do
    if curl -kfsS "$url" >/dev/null; then
      echo "[deploy] $label is healthy: $url"
      return 0
    fi
    echo "[deploy] waiting for $label ($i/$max_attempts)..."
    sleep "$sleep_seconds"
  done

  echo "[deploy] timed out waiting for $label: $url" >&2
  return 1
}

MCP_PUBLIC_HOST="$(read_env_value MCP_PUBLIC_HOST mcp.localhost)"
KEYCLOAK_PUBLIC_HOST="$(read_env_value KEYCLOAK_PUBLIC_HOST auth.localhost)"
APP_PUBLIC_HOST="$(read_env_value APP_PUBLIC_HOST app.localhost)"
KEYCLOAK_ISSUER_URL="$(read_env_value KEYCLOAK_ISSUER_URL)"

if [[ -z "$KEYCLOAK_ISSUER_URL" ]]; then
  echo "KEYCLOAK_ISSUER_URL must be set in $ENV_FILE" >&2
  exit 1
fi

echo "[deploy] validating compose/env configuration"
docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml config >/dev/null

if [[ "$SKIP_VERIFY" -ne 1 ]]; then
  echo "[deploy] running pre-deploy verification gates"
  bash scripts/verify-all.sh
else
  echo "[deploy] skipping pre-deploy verification gates"
fi

echo "[deploy] starting production stack with Caddy reverse proxy"
if [[ "$NO_BUILD" -eq 1 ]]; then
  docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml up -d --remove-orphans
else
  docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml up --build -d --remove-orphans
fi

echo "[deploy] post-deploy smoke checks"
wait_for_url "https://${APP_PUBLIC_HOST}" "Web app"
wait_for_url "https://${MCP_PUBLIC_HOST}/health" "MCP API health"
wait_for_url "https://${MCP_PUBLIC_HOST}/.well-known/oauth-protected-resource" "MCP OAuth protected-resource metadata"
wait_for_url "https://${KEYCLOAK_PUBLIC_HOST}/realms/${REALM_NAME}/.well-known/openid-configuration" "Keycloak OIDC metadata"

OIDC_JSON="$(curl -kfsS "https://${KEYCLOAK_PUBLIC_HOST}/realms/${REALM_NAME}/.well-known/openid-configuration")"
if [[ "$OIDC_JSON" != *"\"issuer\":\"$KEYCLOAK_ISSUER_URL\""* ]]; then
  echo "[deploy] warning: OIDC issuer does not exactly match KEYCLOAK_ISSUER_URL"
  echo "[deploy] configured issuer: $KEYCLOAK_ISSUER_URL"
fi

echo "[deploy] deployment successful"
echo "[deploy] endpoints:"
echo "  - https://${APP_PUBLIC_HOST}"
echo "  - https://${MCP_PUBLIC_HOST}/health"
echo "  - https://${MCP_PUBLIC_HOST}/.well-known/oauth-protected-resource"
echo "  - https://${KEYCLOAK_PUBLIC_HOST}/realms/${REALM_NAME}/.well-known/openid-configuration"
echo "[deploy] rollback: docker compose --env-file $ENV_FILE -f docker-compose.prod.yml down"
