#!/bin/sh
set -e

# Usage:
# VPS_SSH=user@host \
# API_DOMAIN=api.example.com \
# APP_DOMAIN=app.example.com \
# ACME_EMAIL=devops@example.com \
# ./scripts/deploy-vps.sh

if [ -z "$VPS_SSH" ] || [ -z "$API_DOMAIN" ] || [ -z "$APP_DOMAIN" ] || [ -z "$ACME_EMAIL" ]; then
  echo "VPS_SSH, API_DOMAIN, APP_DOMAIN, ACME_EMAIL are required"
  exit 1
fi

TARGET_DIR="${TARGET_DIR:-/opt/marinantex-supabase}"
SELF_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "[1/5] Upload files to ${VPS_SSH}:${TARGET_DIR}"
ssh "$VPS_SSH" "mkdir -p ${TARGET_DIR}"
rsync -az --delete "$SELF_DIR/" "${VPS_SSH}:${TARGET_DIR}/"

echo "[2/5] Prepare .env"
ssh "$VPS_SSH" "cd ${TARGET_DIR} && cp -n .env.example .env"
ssh "$VPS_SSH" "cd ${TARGET_DIR} && sed -i.bak 's|^API_DOMAIN=.*$|API_DOMAIN=${API_DOMAIN}|; s|^SUPABASE_PUBLIC_URL=.*$|SUPABASE_PUBLIC_URL=https://${API_DOMAIN}|; s|^SITE_URL=.*$|SITE_URL=https://${APP_DOMAIN}|; s|^ACME_EMAIL=.*$|ACME_EMAIL=${ACME_EMAIL}|' .env"

echo "[3/5] Generate secrets"
ssh "$VPS_SSH" "cd ${TARGET_DIR} && ./scripts/generate-keys.sh"

echo "[4/5] Start stack"
ssh "$VPS_SSH" "cd ${TARGET_DIR} && docker compose pull && docker compose up -d"

echo "[5/5] Health checks"
ssh "$VPS_SSH" "cd ${TARGET_DIR} && ./scripts/healthcheck.sh"

echo "Remote deploy finished"
