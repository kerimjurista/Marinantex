# Lexlieu

Türk hukuk büroları için çalışma alanı: dosya, müvekkil, takvim, görev ve belge yönetimi; **Noblerai** yapay zekâ hukuk asistanı; Dilekçe Sihirbazı; Kaynak / İçtihat Arama.

Canlı: <https://lexlieu.vercel.app>

> Noblerai hukuki danışmanlık vermez. Yapay zekâ hata yapabilir; mevzuat ve karar atıflarını resmî kaynaktan doğrulayın.

## Modüller

| Modül | Yol |
| --- | --- |
| Genel bakış, Dosyalar, Takvim, Görevler, Müvekkiller | `/dashboard/*` |
| Zaman ve Tahsilat, Ofisim, Davetler, Ayarlar | `/dashboard/*`, `/office` |
| Noblerai (yapay zekâ hukuk asistanı) | `/tools/hukuk-ai` |
| Dilekçe hazırlama (UDF Editörü) | `/tools/udf` |
| Kaynak / İçtihat Arama | `/tools/kaynak-ictihat-arama` |

Misafirler örnek verilerle gezebilir ve Noblerai'ye 3 deneme sorusu sorabilir. Ücretsiz üyelikle günde 10 soru sorulur.

## Teknolojiler

- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS
- Supabase (kimlik doğrulama, veritabanı, depolama), Prisma
- Google Gemini (Noblerai); isteğe bağlı Cloudflare Workers AI yedek modeli
- Upstash Redis (kısa süreli istek sınırları; yoksa bellek içi yedek sınır kullanılır)
- Cloudflare Turnstile (bot doğrulama)
- Vitest (testler), ESLint, Prettier
- Vercel (yayın)

## Depo yapısı

Canlıya giden uygulama kök dizindeki Next.js uygulamasıdır (`app/`, `components/`, `lib/`, `middleware.ts`). Ayrıntılı klasör haritası [DEPO-HARITASI.md](DEPO-HARITASI.md) dosyasındadır. `apps/web/`, `backend/` ve kökteki Vite dosyaları yayına girmeyen eski ya da yardımcı koddur. Sürüm notları [CHANGELOG-2026-12.md](CHANGELOG-2026-12.md) dosyasındadır.

## Çalıştırma

Gereksinim: Node.js 20 veya üstü, npm.

```bash
npm install
cp .env.local.example .env.local   # değerleri kendiniz doldurun
npm run dev:web                    # http://localhost:3000
```

`npm run dev` ayrıca Docker ile yerel Postgres, Redis ve MinIO servislerini, API'yi ve e-posta çalışma alanını başlatır; yalnız web arayüzü için `npm run dev:web` yeterlidir.

| Komut | Açıklama |
| --- | --- |
| `npm run build` | Prisma istemcisini üretir, Next.js uygulamasını ve API paketini derler |
| `npm test` | Vitest testlerini çalıştırır |
| `npm run lint` | ESLint denetimi |
| `npm run typecheck` | TypeScript denetimi |

Not: Yerel `.env.local` canlı bir Supabase projesine bağlıysa uçtan uca testler o veritabanına kayıt yazar.

## Ortam değişkenleri

Değerler depoda tutulmaz. Şablon için `.env.local.example` ve `.env.production.example` dosyalarına bakın. Başlıca değişkenler:

**Supabase**

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DATABASE_URL` (Prisma veritabanı komutları için; `npm run build` bu değişken olmadan da çalışır)

**Noblerai ve yapay zekâ**

- `GEMINI_API_KEY` veya `GOOGLE_GENERATIVE_AI_API_KEY`
- `GEMINI_MODEL`, `HUKUK_AI_TIER1_MODEL` (isteğe bağlı model seçimi)
- `NOBLERAI_ENABLED`, `NOBLERAI_RPM`, `NOBLERAI_RPD`
- `HUKUK_AI_ADMIN_IDS`
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_MODEL` (isteğe bağlı yedek model)

**İstek sınırları ve bot doğrulama**

- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- `TURNSTILE_ENABLED`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`

**Diğer**

- `SIGNUP_MODE`
- `SENTRY_DSN` (isteğe bağlı hata izleme)

## Bilinen açık konular

Güncel liste [CHANGELOG-2026-12.md](CHANGELOG-2026-12.md) dosyasının "Bilinen açık konular" bölümündedir.
