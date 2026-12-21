# Depo haritası

Bu dosya FAZ 1.5 kapsamında hazırlandı. Hangi klasörün canlı Lexlieu uygulamasına ait olduğunu, hangisinin yardımcı ya da eski kod olduğunu gösterir.

## Canlı uygulama (Vercel, lexlieu.vercel.app)

Vercel kök dizindeki Next.js uygulamasını derler (`vercel.json`: `prisma generate` ve ardından `next build`).

| Yol | İçerik |
| --- | --- |
| `app/` | Sayfalar (App Router) ve API yolları (`app/api/*`) |
| `app/(dashboard)/tools/hukuk-ai/` | Noblerai sayfası |
| `app/api/hukuk-ai/`, `app/api/visitor/noblerai/`, `app/api/noblerai/` | Noblerai üye, misafir ve bot doğrulama uçları |
| `components/` | Arayüz bileşenleri. Noblerai için `components/hukuk-ai/` |
| `lib/` | Sunucu ve istemci yardımcıları. Noblerai için `lib/hukuk-ai/` (sağlayıcılar, koruma kuralları, bağlam) |
| `middleware.ts` | Erişim kuralları, güvenlik başlıkları, misafir modu, Senecea için 410 yanıtı |
| `next.config.ts` | Yönlendirmeler (eski araç yolları → `/tools/hukuk-ai`) ve başlıklar |
| `public/` | Marka, yazı tipleri, tanıtım görselleri |
| `prisma/` | Prisma şeması ve tohum verisi |
| `utils/supabase/` | Supabase istemcileri |
| `tests/` | Vitest testleri (`npm run test:web`) |

## Veritabanı ve dış hizmetler

| Yol | İçerik |
| --- | --- |
| `supabase/migrations/` | Noblerai tabloları için zaman damgalı migration dosyaları (git'te takip ediliyor) |
| `supabase/*.sql` | Eski elle uygulanan şema dosyaları (RAG, portal, finans vb.) |
| `workers/noblerai/` | Cloudflare Workers AI yedek model Worker'ı |
| `workers/tour/` | Tanıtım görsellerini Cloudflare'a dağıtan betik |
| `infra/supabase-selfhost/` | Kendi sunucunda Supabase kurulumu (canlıda kullanılmıyor) |

## Yardımcı ve ayrı uygulamalar (canlı derlemeye girmez)

| Yol | İçerik |
| --- | --- |
| `apps/web/` | `@marinantex/web` belge editörü iskeleti |
| `apps/api/` | `@marinantex/api` NestJS API (DOCX dışa aktarma vb.) |
| `backend/` | Python FastAPI RAG servisi. Senecea yolları kapalı |
| `lexoffice-ai/` | Ayrı pnpm monorepo, eski deneme |
| `scripts/` | Duman testleri, içe aktarma ve doğrulama betikleri |
| `docs/` | Mimari, kurulum ve lansman belgeleri |
| `db/`, `evals/`, `infra/` | Veri, değerlendirme ve altyapı yardımcıları |

## Kökteki eski dosyalar

Kökteki `App.tsx`, `Button.*`, `Card.*`, `Sidebar.*`, `SettingsPage.*`, `index.html` ve benzerleri eski bir Vite denemesinden kalmıştır. Next.js derlemesinde kullanılmazlar. FAZ 1.5 kuralı gereği silinmedi.

## Kapatılan sistem: Senecea

- `/tools/senecea`, `/tools/senecea1`, `/tools/hukuk-ai-gecici` kalıcı olarak (308) `/tools/hukuk-ai` adresine yönlenir.
- `/api/senecea/*` yolları ara katmanda 410 döndürür.
- `components/tools/senecea-chat.tsx` ve `components/tools/hukuk-ai-temporary-chat.tsx` artık hiçbir sayfadan kullanılmıyor.
- Noblerai, Senecea koduna veya `/api/senecea/*` yollarına bağlı değildir.

## Yerel çıktı ve geçici dosyalar

`*.log`, `*.pid`, `*.tsbuildinfo`, `.DS_Store`, `tmp/`, `.codex-artifacts/` `.gitignore` ile takip dışıdır.
