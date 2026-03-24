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

realm_exists="$("${KC[@]}" get "realms/$KEYCLOAK_REALM" >/dev/null 2>&1 && echo yes || echo no)"
if [[ "$realm_exists" != "yes" ]]; then
  "${KC[@]}" create realms -s "realm=$KEYCLOAK_REALM" -s enabled=true >/dev/null
fi

get_id_for_query() {
  local endpoint="$1"
  local query_key="$2"
  local query_val="$3"
  "${KC[@]}" get "$endpoint" -r "$KEYCLOAK_REALM" -q "${query_key}=${query_val}" | \
    python3 -c "import json,sys;d=json.load(sys.stdin);print(d[0]['id'] if d else '')"
}

WEB_ID="$(get_id_for_query clients clientId "$KEYCLOAK_CLIENT_ID")"
if [[ -z "$WEB_ID" ]]; then
  "${KC[@]}" create clients -r "$KEYCLOAK_REALM" \
    -s "clientId=$KEYCLOAK_CLIENT_ID" \
    -s "name=MCP Web" \
    -s protocol=openid-connect \
    -s publicClient=false \
    -s serviceAccountsEnabled=false \
    -s standardFlowEnabled=true \
    -s directAccessGrantsEnabled=false \
    -s "rootUrl=$NEXTAUTH_URL" \
    -s "redirectUris=[\"$NEXTAUTH_URL/api/auth/callback/keycloak\"]" \
    -s "webOrigins=[\"$NEXTAUTH_URL\"]" >/dev/null
  WEB_ID="$(get_id_for_query clients clientId "$KEYCLOAK_CLIENT_ID")"
fi

"${KC[@]}" create "clients/$WEB_ID/client-secret" -r "$KEYCLOAK_REALM" -s "value=$KEYCLOAK_CLIENT_SECRET" >/dev/null

API_ID="$(get_id_for_query clients clientId "$KEYCLOAK_AUDIENCE")"
if [[ -z "$API_ID" ]]; then
  "${KC[@]}" create clients -r "$KEYCLOAK_REALM" \
    -s "clientId=$KEYCLOAK_AUDIENCE" \
    -s "name=MCP API" \
    -s protocol=openid-connect \
    -s publicClient=false \
    -s serviceAccountsEnabled=true \
    -s standardFlowEnabled=false \
    -s directAccessGrantsEnabled=false >/dev/null
  API_ID="$(get_id_for_query clients clientId "$KEYCLOAK_AUDIENCE")"
fi

get_scope_id() {
  local scope_name="$1"
  "${KC[@]}" get client-scopes -r "$KEYCLOAK_REALM" | \
    python3 -c "import json,sys;d=json.load(sys.stdin);print(next((x['id'] for x in d if x.get('name')=='$scope_name'), ''))"
}

SCOPE_ID="$(get_scope_id "$REQUIRED_SCOPE")"
if [[ -z "$SCOPE_ID" ]]; then
  "${KC[@]}" create client-scopes -r "$KEYCLOAK_REALM" -s "name=$REQUIRED_SCOPE" -s protocol=openid-connect >/dev/null
  SCOPE_ID="$(get_scope_id "$REQUIRED_SCOPE")"
fi

# Attach required custom scope to web client (safe to retry).
"${KC[@]}" update "clients/$WEB_ID/default-client-scopes/$SCOPE_ID" -r "$KEYCLOAK_REALM" >/dev/null || true

# Add audience mapper directly on the web client to include KEYCLOAK_AUDIENCE in access tokens.
CLIENT_MAPPER_EXISTS="$("${KC[@]}" get "clients/$WEB_ID/protocol-mappers/models" -r "$KEYCLOAK_REALM" | \
  python3 -c "import json,sys;d=json.load(sys.stdin);print('yes' if any(x.get('name')=='mcp-audience' for x in d) else 'no')")"
if [[ "$CLIENT_MAPPER_EXISTS" != "yes" ]]; then
  "${KC[@]}" create "clients/$WEB_ID/protocol-mappers/models" -r "$KEYCLOAK_REALM" \
    -s name=mcp-audience \
    -s protocol=openid-connect \
    -s protocolMapper=oidc-audience-mapper \
    -s 'config."included.client.audience"='"$KEYCLOAK_AUDIENCE" \
    -s 'config."id.token.claim"'=false \
    -s 'config."access.token.claim"'=true >/dev/null
fi

echo "BOOTSTRAP_OK realm=$KEYCLOAK_REALM web_client=$KEYCLOAK_CLIENT_ID api_client=$KEYCLOAK_AUDIENCE scope=$REQUIRED_SCOPE mapper=client:mcp-audience"
