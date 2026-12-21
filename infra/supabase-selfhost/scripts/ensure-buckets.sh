#!/bin/sh
set -e

if [ ! -f .env ]; then
  echo "Missing .env in $(pwd)"
  exit 1
fi

set -a
. ./.env
set +a

if [ -z "$API_DOMAIN" ] || [ -z "$SERVICE_ROLE_KEY" ]; then
  echo "API_DOMAIN and SERVICE_ROLE_KEY must be set in .env"
  exit 1
fi

BASE_URL="https://${API_DOMAIN}"

create_bucket() {
  id="$1"
  public_flag="$2"

  body="{\"id\":\"${id}\",\"name\":\"${id}\",\"public\":${public_flag}}"

  status=$(curl -sS -o /tmp/sb-bucket.out -w "%{http_code}" \
    -X POST "${BASE_URL}/storage/v1/bucket" \
    -H "apikey: ${SERVICE_ROLE_KEY}" \
    -H "Authorization: Bearer ${SERVICE_ROLE_KEY}" \
    -H "Content-Type: application/json" \
    -d "$body")

  if [ "$status" = "200" ] || [ "$status" = "201" ]; then
    echo "bucket ok: ${id}"
    return
  fi

  if grep -qi "already exists" /tmp/sb-bucket.out; then
    echo "bucket exists: ${id}"
    return
  fi

  echo "bucket create failed: ${id} (status ${status})"
  cat /tmp/sb-bucket.out
  exit 1
}

create_bucket "post-attachments" "true"
create_bucket "chat-files" "false"
create_bucket "rag-v3-raw" "false"

echo "All required buckets are ready"
