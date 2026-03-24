#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

set -a
. ./.env.prod
set +a

KC=(docker compose --env-file .env.prod -f docker-compose.shipyard.yml exec -T keycloak /opt/keycloak/bin/kcadm.sh)

"${KC[@]}" config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user "$KEYCLOAK_ADMIN_USER" \
  --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

WEB_ID="$("${KC[@]}" get clients -r "$KEYCLOAK_REALM" -q "clientId=$KEYCLOAK_CLIENT_ID" | \
  python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[0]["id"] if d else "")')"

# Enable password grant for smoke testing a user token path.
"${KC[@]}" update "clients/$WEB_ID" -r "$KEYCLOAK_REALM" -s directAccessGrantsEnabled=true >/dev/null
"${KC[@]}" create "clients/$WEB_ID/client-secret" -r "$KEYCLOAK_REALM" -s "value=$KEYCLOAK_CLIENT_SECRET" >/dev/null

"${KC[@]}" create users -r "$KEYCLOAK_REALM" -s username=mcp-smoke -s enabled=true >/dev/null || true

USER_ID="$("${KC[@]}" get users -r "$KEYCLOAK_REALM" -q username=mcp-smoke | \
  python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[0]["id"] if d else "")')"

"${KC[@]}" set-password -r "$KEYCLOAK_REALM" --userid "$USER_ID" --new-password "SmokePass!2026" >/dev/null

TOKEN_JSON="$(curl -fsS -X POST "https://${KEYCLOAK_PUBLIC_HOST}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token" \
  -H "content-type: application/x-www-form-urlencoded" \
  --data "grant_type=password&client_id=${KEYCLOAK_CLIENT_ID}&client_secret=${KEYCLOAK_CLIENT_SECRET}&username=mcp-smoke&password=SmokePass!2026&scope=openid%20profile%20email%20${REQUIRED_SCOPE}")"

ACCESS_TOKEN="$(printf "%s" "$TOKEN_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("access_token",""))')"

CODE="$(curl -s -o /tmp/mcp_e2e.out -w "%{http_code}" -X POST "https://${MCP_PUBLIC_HOST}/mcp" \
  -H "content-type: application/json" \
  -H "authorization: Bearer ${ACCESS_TOKEN}" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')"

echo "MCP_HTTP=${CODE}"
python3 - <<'PY'
from pathlib import Path
p = Path("/tmp/mcp_e2e.out")
print(p.read_text()[:1200] if p.exists() else "NO_RESPONSE")
PY
