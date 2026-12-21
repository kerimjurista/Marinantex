#!/bin/sh
set -e

if [ -z "$1" ]; then
  echo "Usage: $0 <backup.dump>"
  exit 1
fi

DUMP_FILE="$1"
DB_CONTAINER="${DB_CONTAINER:-marinantex-supabase-db}"
DB_NAME="${DB_NAME:-postgres}"
DB_USER="${DB_USER:-postgres}"

if [ ! -f "$DUMP_FILE" ]; then
  echo "Dump file not found: $DUMP_FILE"
  exit 1
fi

STAMP="$(date +%Y%m%d_%H%M%S)"
CONTAINER_DUMP="/tmp/restore_${STAMP}.dump"

docker cp "$DUMP_FILE" "${DB_CONTAINER}:${CONTAINER_DUMP}"
docker exec "$DB_CONTAINER" pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists "$CONTAINER_DUMP"
docker exec "$DB_CONTAINER" rm -f "$CONTAINER_DUMP"

echo "restore completed from $DUMP_FILE"
