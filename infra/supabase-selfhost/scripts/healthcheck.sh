#!/bin/sh
set -e

if [ ! -f .env ]; then
  echo "Missing .env in $(pwd)"
  exit 1
fi

set -a
. ./.env
set +a

if [ -z "$API_DOMAIN" ] || [ -z "$ANON_KEY" ] || [ -z "$SERVICE_ROLE_KEY" ]; then
  echo "API_DOMAIN, ANON_KEY, SERVICE_ROLE_KEY must be set in .env"
  exit 1
fi

BASE_URL="https://${API_DOMAIN}"

echo "[1/6] auth settings"
curl -fsS "${BASE_URL}/auth/v1/settings" >/dev/null

echo "[2/6] rest"
curl -fsS "${BASE_URL}/rest/v1/" \
  -H "apikey: ${ANON_KEY}" \
  -H "Authorization: Bearer ${ANON_KEY}" >/dev/null

echo "[3/6] storage status"
curl -fsS "${BASE_URL}/storage/v1/status" >/dev/null

echo "[4/6] realtime health"
curl -fsS "${BASE_URL}/realtime/v1/api/tenants/realtime-dev/health" \
  -H "apikey: ${ANON_KEY}" \
  -H "Authorization: Bearer ${ANON_KEY}" >/dev/null

echo "[5/6] studio profile (basic auth)"
curl -fsS "${BASE_URL}/api/platform/profile" \
  -u "${DASHBOARD_USERNAME}:${DASHBOARD_PASSWORD}" >/dev/null

echo "[6/6] key sanity"
if printf '%s' "$ANON_KEY" | grep -q "$SERVICE_ROLE_KEY"; then
  echo "ANON_KEY and SERVICE_ROLE_KEY cannot be equal"
  exit 1
fi

echo "Supabase self-host health checks passed"
