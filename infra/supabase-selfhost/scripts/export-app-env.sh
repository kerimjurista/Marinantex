#!/bin/sh
set -e

if [ ! -f .env ]; then
  echo "Missing .env in $(pwd)"
  exit 1
fi

set -a
. ./.env
set +a

if [ -z "$SUPABASE_PUBLIC_URL" ] || [ -z "$ANON_KEY" ] || [ -z "$SERVICE_ROLE_KEY" ]; then
  echo "SUPABASE_PUBLIC_URL, ANON_KEY, SERVICE_ROLE_KEY must be set in .env"
  exit 1
fi

cat <<VARS
NEXT_PUBLIC_SUPABASE_URL=${SUPABASE_PUBLIC_URL}
NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}
SUPABASE_SERVICE_ROLE_KEY=${SERVICE_ROLE_KEY}
SUPABASE_SERVICE_KEY=${SERVICE_ROLE_KEY}
SUPABASE_URL=${SUPABASE_PUBLIC_URL}
VARS
