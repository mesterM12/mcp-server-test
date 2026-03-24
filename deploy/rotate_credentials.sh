#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${1:-.env.prod}"
NEW_ADMIN_PASSWORD="${2:?new admin password required}"
NEW_CLIENT_SECRET="${3:?new client secret required}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
. "$ENV_FILE"
set +a

KC=(docker compose --env-file "$ENV_FILE" -f docker-compose.shipyard.yml exec -T keycloak /opt/keycloak/bin/kcadm.sh)

"${KC[@]}" config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user "$KEYCLOAK_ADMIN_USER" \
  --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

# Rotate Keycloak admin password in master realm.
"${KC[@]}" set-password -r master --username "$KEYCLOAK_ADMIN_USER" --new-password "$NEW_ADMIN_PASSWORD" >/dev/null

WEB_ID="$("${KC[@]}" get clients -r "$KEYCLOAK_REALM" -q "clientId=$KEYCLOAK_CLIENT_ID" | \
  python3 -c "import json,sys; d=json.load(sys.stdin); print(d[0]['id'] if d else '')")"
if [[ -z "$WEB_ID" ]]; then
  echo "Unable to find client ID: $KEYCLOAK_CLIENT_ID in realm $KEYCLOAK_REALM" >&2
  exit 1
fi

# Rotate web client secret used by NextAuth.
"${KC[@]}" create "clients/$WEB_ID/client-secret" -r "$KEYCLOAK_REALM" -s "value=$NEW_CLIENT_SECRET" >/dev/null

tmp="$(mktemp)"
awk -F= -v admin="$NEW_ADMIN_PASSWORD" -v client="$NEW_CLIENT_SECRET" '
BEGIN { OFS="=" }
/^KEYCLOAK_ADMIN_PASSWORD=/ { print "KEYCLOAK_ADMIN_PASSWORD", admin; next }
/^KEYCLOAK_CLIENT_SECRET=/ { print "KEYCLOAK_CLIENT_SECRET", client; next }
{ print }
' "$ENV_FILE" > "$tmp"
mv "$tmp" "$ENV_FILE"
chmod 600 "$ENV_FILE"

# Restart web to pick up rotated client secret from env.
docker compose --env-file "$ENV_FILE" -f docker-compose.shipyard.yml up -d web >/dev/null

echo "ROTATE_OK"
