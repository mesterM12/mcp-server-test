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

ensure_verify_image() {
  if ! docker image inspect "$VERIFY_IMAGE" >/dev/null 2>&1; then
    echo "[security] building $VERIFY_IMAGE for Linux-native checks"
    docker build -f Dockerfile.dev -t "$VERIFY_IMAGE" .
  fi
}

echo "[security] Running dependency audit"
if command -v bun >/dev/null 2>&1; then
  bun audit
else
  VERIFY_IMAGE="${VERIFY_IMAGE:-mcp-verify:local}"
  require_cmd docker
  ensure_verify_image
  docker run --rm "$VERIFY_IMAGE" bun audit
fi

echo "[security] Scanning for likely leaked secrets"
# Local test fixtures intentionally contain sample credentials. Exclude them from secret scanning.
SECRET_EXCLUDE_GLOBS=(
  '!infra/keycloak/realm-export.json'
  '!apps/mcp-server/src/integration/**'
  '!docs/claude-setup.md'
)
SECRET_PATTERN='(AKIA[0-9A-Z]{16}|-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----|api[_-]?key\s*[:=]\s*["'\''][^"'\'']{8,}|client[_-]?secret\s*[:=]\s*["'\''][^"'\'']{8,}|secret\s*[:=]\s*["'\''][^"'\'']{8,}|password\s*[:=]\s*["'\''][^"'\'']{8,})'
if command -v rg >/dev/null 2>&1; then
  if rg -n --hidden \
    --glob '!.git/**' \
    --glob '!node_modules/**' \
    --glob '!.env*' \
    --glob "${SECRET_EXCLUDE_GLOBS[0]}" \
    --glob "${SECRET_EXCLUDE_GLOBS[1]}" \
    --glob "${SECRET_EXCLUDE_GLOBS[2]}" \
    "$SECRET_PATTERN" \
    .; then
    echo "Potential secrets detected. Resolve findings before deployment." >&2
    exit 1
  fi
elif command -v grep >/dev/null 2>&1; then
  echo "[security] grep fallback does not support the full exclusion list; prefer rg for accurate results."
  if grep -RInE \
    --exclude-dir=.git \
    --exclude-dir=node_modules \
    --exclude=.env \
    --exclude=.env.* \
    "$SECRET_PATTERN" \
    .; then
    echo "Potential secrets detected. Resolve findings before deployment." >&2
    exit 1
  fi
else
  echo "rg or grep is required." >&2
  exit 1
fi

echo "[security] Optional container scan (Trivy)"
if command -v trivy >/dev/null 2>&1; then
  IMAGE_NAME="${TRIVY_IMAGE_NAME:-}"
  if [[ -z "$IMAGE_NAME" ]]; then
    if command -v docker >/dev/null 2>&1; then
      IMAGE_NAME="$(docker images --format '{{.Repository}}:{{.Tag}}' | awk '/mcp-server:latest$/ {print; exit}')"
    fi
  fi
  if [[ -n "$IMAGE_NAME" ]]; then
    trivy image --quiet --severity HIGH,CRITICAL --exit-code 1 "$IMAGE_NAME"
  else
    echo "No local mcp-server image found; skipping Trivy image scan."
  fi
else
  echo "trivy not installed; skipping image vulnerability scan."
fi

echo "[security] Scan completed"
