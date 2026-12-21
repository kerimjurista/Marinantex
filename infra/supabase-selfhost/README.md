# Marinantex Self-Hosted Supabase

## Quick Start (VPS)

```bash
cp .env.example .env
# .env dosyasinda API_DOMAIN / SITE_URL / ACME_EMAIL duzelt
./scripts/generate-keys.sh

docker compose pull
docker compose up -d

./scripts/healthcheck.sh
./scripts/apply-schema.sh
./scripts/ensure-buckets.sh
```

## Backup / Restore

```bash
./scripts/backup-db.sh
./scripts/restore-db.sh ./backups/<file>.dump
```

## Optional: Managed Supabase DB Migration

```bash
SRC_DATABASE_URL='postgresql://...managed...' \
TARGET_DATABASE_URL='postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:5432/postgres' \
./scripts/migrate-managed-data.sh
```

## Export App/Vercel Env Values

```bash
./scripts/export-app-env.sh
```
