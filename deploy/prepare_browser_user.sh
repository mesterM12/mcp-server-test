#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

USERNAME="${1:-browser-test}"
PASSWORD="${2:-BrowserTest!2026}"
EMAIL="${3:-${USERNAME}@joojoo-lab.xyz}"
FIRST_NAME="${4:-Browser}"
LAST_NAME="${5:-Test}"

set -a
. ./.env.prod
set +a

KC=(docker compose --env-file .env.prod -f docker-compose.shipyard.yml exec -T keycloak /opt/keycloak/bin/kcadm.sh)

"${KC[@]}" config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user "$KEYCLOAK_ADMIN_USER" \
  --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

USER_ID="$("${KC[@]}" get users -r "$KEYCLOAK_REALM" -q "username=$USERNAME" | \
  python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[0]["id"] if d else "")')"

if [[ -z "$USER_ID" ]]; then
  "${KC[@]}" create users -r "$KEYCLOAK_REALM" \
    -s "username=$USERNAME" \
    -s "email=$EMAIL" \
    -s "firstName=$FIRST_NAME" \
    -s "lastName=$LAST_NAME" \
    -s enabled=true \
    -s emailVerified=true \
    -s requiredActions=[] >/dev/null
  USER_ID="$("${KC[@]}" get users -r "$KEYCLOAK_REALM" -q "username=$USERNAME" | \
    python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[0]["id"] if d else "")')"
fi

"${KC[@]}" set-password -r "$KEYCLOAK_REALM" --userid "$USER_ID" --new-password "$PASSWORD" >/dev/null
"${KC[@]}" update "users/$USER_ID" -r "$KEYCLOAK_REALM" \
  -s "email=$EMAIL" \
  -s "firstName=$FIRST_NAME" \
  -s "lastName=$LAST_NAME" \
  -s enabled=true \
  -s emailVerified=true \
  -s requiredActions=[] >/dev/null

echo "READY username=$USERNAME password=$PASSWORD email=$EMAIL"
