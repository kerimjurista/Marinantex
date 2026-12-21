# Self-Hosted Supabase + Vercel Migration Runbook

Bu runbook, `Marinantex` uygulamasını managed Supabase'den self-hosted Supabase'e geçirmek için hazırlanmıştır.

## 1) Aktif Kullanım Tespiti (bu repo)

- Auth: kullanılıyor (`supabase.auth.*`, callback, magic link, OAuth, reset password)
- Database (PostgREST/RPC): kullanılıyor
- Storage: kullanılıyor
  - `post-attachments` (public)
  - `chat-files` (private, signed URL)
  - backend raw bucket: `rag-v3-raw` (private)
- Realtime: kullanılıyor (`postgres_changes` kanalları)
- Edge Functions: kullanılmıyor (kodda `supabase.functions` çağrısı yok)

Sonuç: Bu proje için self-host stack'te **auth + rest + realtime + storage + studio + gateway + db** açık olmalı.

## 2) Mimari

- Frontend: Vercel (mevcut)
- Supabase API/Gateway: `https://api.<ana-domain>`
- Studio: aynı domain üzerinde Kong dashboard route (basic auth)
- TLS: Caddy (Let's Encrypt)
- DB: container network içinde, public port yok

## 3) Sunucu Kurulumu

Sunucuda:

```bash
# örnek
sudo mkdir -p /opt/marinantex-supabase
sudo chown -R $USER:$USER /opt/marinantex-supabase
cd /opt/marinantex-supabase
```

Dosyaları bu klasöre taşıdıktan sonra:

```bash
cp .env.example .env
./scripts/generate-keys.sh
```

`.env` içinde mutlaka düzelt:

- `API_DOMAIN`
- `SUPABASE_PUBLIC_URL`
- `SITE_URL`
- `ACME_EMAIL`
- `ADDITIONAL_REDIRECT_URLS` (localhost + Vercel preview wildcard)
- SMTP değişkenleri (production)

Stack başlat:

```bash
docker compose pull
docker compose up -d
./scripts/healthcheck.sh
```

Schema uygula:

```bash
./scripts/apply-schema.sh
./scripts/ensure-buckets.sh
./scripts/backup-db.sh
```

## 4) Managed → Self-Hosted Veri Taşıma

DB restore (resmi pg_dump/pg_restore yaklaşımı):

```bash
SRC_DATABASE_URL='postgresql://...managed...' \
TARGET_DATABASE_URL='postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:5432/postgres' \
./scripts/migrate-managed-data.sh
```

Notlar:

- Bu yöntem DB verisini + auth metadata'yı taşır.
- Storage bucket içindeki binary dosyalar (`objects`) **ayrı** taşınmalıdır.

## 5) Vercel Env Ayarları

### Browser/Public

- `NEXT_PUBLIC_SUPABASE_URL=https://api.<ana-domain>`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY=<self-host ANON_KEY>`

### Server-only

- `SUPABASE_SERVICE_ROLE_KEY=<self-host SERVICE_ROLE_KEY>`
- `SUPABASE_SERVICE_KEY=<self-host SERVICE_ROLE_KEY>` (legacy fallback kullanan scriptler için)
- `SUPABASE_URL=https://api.<ana-domain>` (backend/script tarafı)

## 6) Auth Redirect/OAuth

Self-host auth için `.env`:

- `SITE_URL=https://<vercel-production-domain>`
- `ADDITIONAL_REDIRECT_URLS=`
  - `https://<vercel-production-domain>`
  - `http://localhost:3000`
  - `http://127.0.0.1:3000`
  - `https://*.vercel.app/**`

Google OAuth kullanıyorsan provider callback:

- `https://api.<ana-domain>/auth/v1/callback`

## 7) DNS

En az gereken kayıtlar:

- `api.<ana-domain>` -> VPS public IP (A kaydı)
- (opsiyonel) `studio.<ana-domain>` ayrı istenirse Caddy route eklenebilir

Firewall:

- Açık: `80/tcp`, `443/tcp`, `22/tcp`
- Kapalı: `5432` (public açma)

## 8) Endpoint Kontrol Listesi

- `https://api.<ana-domain>/auth/v1/settings`
- `https://api.<ana-domain>/rest/v1/`
- `https://api.<ana-domain>/storage/v1/status`
- `https://api.<ana-domain>/realtime/v1/api/tenants/realtime-dev/health`
- `https://api.<ana-domain>/api/platform/profile` (basic auth)
