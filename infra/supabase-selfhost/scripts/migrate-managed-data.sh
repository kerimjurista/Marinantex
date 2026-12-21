#!/bin/sh
set -e

# Usage:
# SRC_DATABASE_URL=postgresql://... TARGET_DATABASE_URL=postgresql://... ./scripts/migrate-managed-data.sh

if [ -z "$SRC_DATABASE_URL" ] || [ -z "$TARGET_DATABASE_URL" ]; then
  echo "SRC_DATABASE_URL and TARGET_DATABASE_URL are required"
  exit 1
fi

STAMP="$(date +%Y%m%d_%H%M%S)"
DUMP_FILE="managed_supabase_${STAMP}.dump"

echo "[1/3] pg_dump from managed Supabase"
pg_dump \
  --format=custom \
  --no-owner \
  --no-privileges \
  --dbname "$SRC_DATABASE_URL" \
  --file "$DUMP_FILE"

echo "[2/3] restore into self-hosted Postgres"
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname "$TARGET_DATABASE_URL" \
  "$DUMP_FILE"

echo "[3/3] done"
echo "Database/auth metadata migrated with dump: $DUMP_FILE"
echo "Storage object binary files are NOT migrated by pg_dump; copy them separately if needed."
