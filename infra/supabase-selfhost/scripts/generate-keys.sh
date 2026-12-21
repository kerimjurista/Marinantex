#!/bin/sh
# Generates secrets for self-hosted Supabase .env file.
# Source logic: Supabase official docker/utils/generate-keys.sh

set -e

if [ ! -f .env ]; then
  echo "Missing .env in current directory."
  echo "Run: cp .env.example .env"
  exit 1
fi

gen_hex() {
  openssl rand -hex "$1"
}

gen_base64() {
  openssl rand -base64 "$1"
}

base64_url_encode() {
  openssl enc -base64 -A | tr '+/' '-_' | tr -d '='
}

gen_token() {
  payload=$1
  payload_base64=$(printf %s "$payload" | base64_url_encode)
  header_base64=$(printf %s "$header" | base64_url_encode)
  signed_content="${header_base64}.${payload_base64}"
  signature=$(printf %s "$signed_content" | openssl dgst -binary -sha256 -hmac "$jwt_secret" | base64_url_encode)
  printf '%s' "${signed_content}.${signature}"
}

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl bulunamadı."
  exit 1
fi

jwt_secret="$(gen_base64 30)"
header='{"alg":"HS256","typ":"JWT"}'
iat=$(date +%s)
exp=$((iat + 5 * 3600 * 24 * 365))

anon_payload="{\"role\":\"anon\",\"iss\":\"supabase\",\"iat\":$iat,\"exp\":$exp}"
service_role_payload="{\"role\":\"service_role\",\"iss\":\"supabase\",\"iat\":$iat,\"exp\":$exp}"

anon_key=$(gen_token "$anon_payload")
service_role_key=$(gen_token "$service_role_payload")

secret_key_base=$(gen_base64 48)
realtime_db_enc_key=$(gen_hex 16)
pg_meta_crypto_key=$(gen_base64 24)
s3_protocol_access_key_id=$(gen_hex 16)
s3_protocol_access_key_secret=$(gen_hex 32)
postgres_password=$(gen_hex 24)
dashboard_password=$(gen_hex 24)

update_kv() {
  key="$1"
  value="$2"
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*$|${key}=${value}|" .env
  else
    printf '\n%s=%s\n' "$key" "$value" >> .env
  fi
}

update_kv "JWT_SECRET" "$jwt_secret"
update_kv "ANON_KEY" "$anon_key"
update_kv "SERVICE_ROLE_KEY" "$service_role_key"
update_kv "SECRET_KEY_BASE" "$secret_key_base"
update_kv "REALTIME_DB_ENC_KEY" "$realtime_db_enc_key"
update_kv "PG_META_CRYPTO_KEY" "$pg_meta_crypto_key"
update_kv "S3_PROTOCOL_ACCESS_KEY_ID" "$s3_protocol_access_key_id"
update_kv "S3_PROTOCOL_ACCESS_KEY_SECRET" "$s3_protocol_access_key_secret"
update_kv "POSTGRES_PASSWORD" "$postgres_password"
update_kv "DASHBOARD_PASSWORD" "$dashboard_password"

echo "Keys generated and written to .env"
echo "ANON_KEY and SERVICE_ROLE_KEY are now ready for Vercel envs."
