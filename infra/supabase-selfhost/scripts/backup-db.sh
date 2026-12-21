#!/bin/sh
set -e

DB_CONTAINER="${DB_CONTAINER:-marinantex-supabase-db}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_NAME="${DB_NAME:-postgres}"
DB_USER="${DB_USER:-postgres}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/supabase_${DB_NAME}_${STAMP}.dump"

docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -F c -f "/tmp/${STAMP}.dump"
docker cp "${DB_CONTAINER}:/tmp/${STAMP}.dump" "$OUT_FILE"
docker exec "$DB_CONTAINER" rm -f "/tmp/${STAMP}.dump"

echo "backup created: $OUT_FILE"
