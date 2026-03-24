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

POLICY_ID="$("${KC[@]}" get components -r "$KEYCLOAK_REALM" \
  -q type=org.keycloak.services.clientregistration.policy.ClientRegistrationPolicy | \
  python3 -c 'import json,sys; d=json.load(sys.stdin); print(next((x["id"] for x in d if x.get("providerId")=="trusted-hosts" and x.get("subType")=="anonymous"), ""))')"

if [[ -z "$POLICY_ID" ]]; then
  echo "trusted-hosts anonymous policy not found" >&2
  exit 1
fi

"${KC[@]}" update "components/$POLICY_ID" -r "$KEYCLOAK_REALM" \
  -s 'config."host-sending-registration-request-must-match"=["false"]' \
  -s 'config."client-uris-must-match"=["true"]' \
  -s 'config."trusted-hosts"=["chat.openai.com","platform.openai.com","openai.com","*.openai.com","mcp.joojoo-lab.xyz","app.joojoo-lab.xyz"]' >/dev/null

REG_ENDPOINT="$(curl -fsS "https://${KEYCLOAK_PUBLIC_HOST}/realms/${KEYCLOAK_REALM}/.well-known/openid-configuration" | \
  python3 -c 'import json,sys; print(json.load(sys.stdin).get("registration_endpoint",""))')"

HTTP_CODE="$(curl -s -o /tmp/dcr-check.out -w "%{http_code}" -X POST "$REG_ENDPOINT" \
  -H "content-type: application/json" \
  --data '{}')"

echo "DCR_CHECK_HTTP=${HTTP_CODE}"
sed -n '1,20p' /tmp/dcr-check.out
