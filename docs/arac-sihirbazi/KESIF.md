# Araç Sihirbazı: Aşama 0 keşif raporu

Tarih: 21 Aralık 2026 · Dal: `feat/arac-sihirbazi` (`codex/noblerai-launch` @ `f4251e0` üzerinden açıldı)

Bu aşamada özellik kodu yazılmadı. Bu belge mevcut kod tabanının durumunu kaydeder. Sonraki aşamalar buradaki yollara uyar.

Kurallar: [KURALLAR.md](./KURALLAR.md) (PDF'teki Bölüm A, B, C, D ve bu projeye uyarlamalar).

---

## 0. Başlangıç doğrulaması (dalda, hiçbir değişiklik yapılmadan)

| Kontrol | Komut | Sonuç |
| --- | --- | --- |
| Build | `npm run build` | ✅ Çıkış 0. `next build` + `nest build` geçti |
| Tip kontrolü | `npx tsc --noEmit -p tsconfig.json` | ✅ Çıkış 0, 0 hata |
| Testler | `npx vitest run` | ✅ 75 dosya geçti (1 atlandı), 367 test geçti (2 atlandı) |
| Lint | `npm run lint` | ⚠️ Çıkış 1: `✖ 217 problems (130 errors, 87 warnings)` |

Lint kırmızısı yeni değil. CLAUDE.md'de bilinen durum olarak kayıtlı (130 hata / 87 uyarı), ayrı bir fazda ele alınacak. Araç Sihirbazı aşamaları için ölçüt: **yeni lint hatası eklememek**. Yeni dosyalar `eslint app components lib` kapsamına girecek ve tek başına temiz olmalı.

Not: `next.config.ts` içinde `eslint.ignoreDuringBuilds: true` ve `typescript.ignoreBuildErrors: true` var. Yani `npm run build` tip hatalarını **yakalamaz**. Her aşamada `npx tsc --noEmit` ayrıca çalıştırılmalı.

---

## 1. Next.js sürümü, router, TypeScript

- **Next.js 15.5.9**, **React 19.1.1**, **TypeScript 5.9.3**. Kök `package.json` bunları doğrudan listelemiyor. Hepsi `apps/web` workspace'inden yukarı taşınıyor (`apps/web/package.json`: `"next": "^15.5.9"`, `"react": "19.1.1"`).
- **App Router.** Sayfalar kök `app/` altında. `pages/` yalnızca boş `_app` üretiyor.
- `next.config.ts` içinde `typedRoutes: true` açık. `href` değerleri `Route` tipine uymalı (sidebar `href={item.href as Route}` kullanıyor).
- `tsconfig.json` `include` listesi: `app/`, `components/`, `hooks/`, `lib/`, `middleware.ts`, `shims/`, `types/`, `utils/` … **`features/` yok**, `tests/**` hariç tutulmuş.

## 2. Paket yöneticisi ve komutlar

- **npm** (workspaces: `apps/*`, `packages/*`). Lockfile: `package-lock.json`.
- `build`: `npx prisma generate --schema prisma/schema.prisma && next build && npm run build -w @marinantex/api`
- `lint`: `npm run lint -w @marinantex/web && npm run lint -w @marinantex/api && npm run lint:lexlieu`
- `lint:lexlieu`: `eslint app components lib`
- `test:web`: `vitest run`
- Tip kontrolü için ayrı script yok (kök `typecheck`, `apps/web`'i kontrol ediyor). Kök uygulama için `npx tsc --noEmit -p tsconfig.json`.

## 3. Tailwind

- **Tailwind 3.4.19**, `tailwind.config.ts` (JS tabanlı, v4 değil), `darkMode: ['class']`.
- `content` yolları:
  ```ts
  './app/**/*.{js,jsx,ts,tsx,mdx}',
  './components/**/*.{js,jsx,ts,tsx,mdx}',
  './lib/**/*.{js,jsx,ts,tsx,mdx}',
  './store/**/*.{js,jsx,ts,tsx,mdx}',
  './apps/web/{app,components,lib}/**/*.{js,jsx,ts,tsx,mdx}',
  ```
  `features/` kapsanmıyor. Yeni ağaç `lib/` veya `components/` altında olursa Tailwind'e dokunmak gerekmez.
- Renkler CSS değişkenleriyle tanımlı (`var(--primary)`, `var(--surface)`, `legal-*` tokenları).

## 4. UI bileşenleri

shadcn/Radix yok. Projeye ait hafif bileşenler `components/ui/` altında:

| İhtiyaç | Yol | Not |
| --- | --- | --- |
| Button | `components/ui/button.tsx` | `Button` (forwardRef, `ButtonProps`) |
| Card | `components/ui/card.tsx` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` |
| Dialog | `components/ui/dialog.tsx` | `Dialog`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogClose` |
| Onay penceresi | `components/ui/workspace-dialog.tsx` | `WorkspaceDialog({ label, close, busy, children })`, Noblerai'de kullanılıyor |
| Tabs | `components/ui/tabs.tsx` | `Tabs({ items, animate })` |
| Badge | `components/ui/badge.tsx` | `Badge` varyantları: `blue`, `orange`, `muted`, `outline`, `success`, `warning`, `critical` … |
| Durumlar | `components/ui/loading-state.tsx`, `error-state.tsx`, `empty-state.tsx`, `skeleton.tsx` | `LoadingState`, `ErrorState`, `EmptyState` |
| Progress | **yok** | Yeni ağaçta yazılacak (`<progress>` + `aria-live`) |
| Toast | **gerçek yok**, bkz. madde 11 | |

İkonlar: `lucide-react` (^0.577.0). Sınıf birleştirme: `cn` from `@/lib/utils`.

## 5. Auth ve middleware

- `middleware.ts` var. **Matcher her şeyi yakalıyor**:
  ```ts
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
  ```
  Matcher'a ekleme **gerekmez**.
- **Asıl kapı `knownPage()` (`lib/page-routes.ts`).** Listede olmayan her sayfa yolu middleware'de `/sayfa-bulunamadi`'ya 404 ile yeniden yazılıyor:
  ```ts
  if (!/^\/(api|auth|assets|mail-workspace|mail|_next)(\/|$)/.test(pathname) &&
      !knownPage(pathname.replace(/%20/g, ' '))) { … rewrite(target, { status: 404 }) }
  ```
  Yeni rota `lib/page-routes.ts` içindeki `pages` kümesine (ve `[tool]` için regex'e) **eklenmeden çalışmaz**. Bu dosya Bölüm A'daki altı dosyadan biri değil. Aşama 1'den önce onay gerekiyor (bkz. Sorular).
- Giriş yoksa: `localView` listesindekiler (ör. `/dashboard`, `/tools/hukuk-ai`, `/tools/dilekce-sihirbazi`) anonim "yerel görünüm" moduna düşüyor. Diğer her sayfa `/login?next=…`'e yönleniyor. **Yeni rota `localView`'a eklenmezse giriş zorunlu olur.** İstenen de bu.
- Profili olmayan "kişisel üye" (`personalMember`) yalnızca `localView` sayfalarını görür, diğerleri `/dashboard`'a yönlenir. Yani bireysel üyeler Araç Sihirbazı'nı ancak `localView`'a eklenirse görebilir. **Karar gerekiyor.**
- `client` rolü (`isDashboardRoute`: `/dashboard`, `/tools`, `/cases`, `/office`) `/portal`'a yönleniyor. Yeni rota bu öneklerden birinde olursa müvekkiller otomatik olarak dışarıda kalır.

## 6. `/dashboard` (ve `(dashboard)` grubu) rota ağacı

Grup düzeni `app/(dashboard)/layout.tsx` (sidebar, header, mobil alt menü). Tam liste:

```
app/(dashboard)/cases/[id]/finance/page.tsx
app/(dashboard)/cases/[id]/intelligence/page.tsx
app/(dashboard)/dashboard/page.tsx
app/(dashboard)/dashboard/calendar/page.tsx
app/(dashboard)/dashboard/cases/page.tsx
app/(dashboard)/dashboard/cases/[id]/page.tsx
app/(dashboard)/dashboard/clients/page.tsx
app/(dashboard)/dashboard/clients/[id]/page.tsx
app/(dashboard)/dashboard/corpus/page.tsx
app/(dashboard)/dashboard/invites/page.tsx
app/(dashboard)/dashboard/lounge/page.tsx
app/(dashboard)/dashboard/mail/page.tsx
app/(dashboard)/dashboard/news/page.tsx
app/(dashboard)/dashboard/portal-demo/page.tsx
app/(dashboard)/dashboard/profile/page.tsx
app/(dashboard)/dashboard/settings/page.tsx
app/(dashboard)/dashboard/tasks/page.tsx
app/(dashboard)/dashboard/time-billing/page.tsx
app/(dashboard)/mail/page.tsx
app/(dashboard)/office/page.tsx
app/(dashboard)/tools/calculator/execution/page.tsx
app/(dashboard)/tools/calculator/interest/page.tsx
app/(dashboard)/tools/calculator/smm/page.tsx
app/(dashboard)/tools/dilekce-sihirbazi/page.tsx
app/(dashboard)/tools/hukuk-ai-gecici/page.tsx   (308 → /tools/hukuk-ai)
app/(dashboard)/tools/hukuk-ai/page.tsx
app/(dashboard)/tools/kaynak-ictihat-arama/page.tsx
app/(dashboard)/tools/senecea/page.tsx            (308 → /tools/hukuk-ai)
app/(dashboard)/tools/senecea1/page.tsx           (308 → /tools/hukuk-ai)
```

`arac-sihirbazi` adında mevcut rota **yok**, çakışma yok.

**Projenin araç düzeni:** Araçlar `/tools/<slug>` altında yaşıyor (`/tools/hukuk-ai`, `/tools/dilekce-sihirbazi`, `/tools/kaynak-ictihat-arama`). PDF `/dashboard/arac-sihirbazi` öneriyor. Proje düzenine uyan karşılık **`/tools/arac-sihirbazi`** olur. `next.config.ts`'teki `Cache-Control: private, no-store` başlığı ve middleware'deki `client` engeli `/tools` için de geçerli. **Karar gerekiyor** (bkz. Sorular).

## 7. Sidebar / navigasyon

- Tanım: `components/layout/workspace-nav.ts` → `NAV_GROUPS` (`as const`).
- Tüketiciler: `components/layout/dashboard-sidebar.tsx` ve `components/ui/command-palette.tsx` (Ctrl+K).
- Öğe şekli:
  ```ts
  { href: '/tools/dilekce-sihirbazi', label: 'Dilekçe Sihirbazı', icon: FileSignature },
  ```
  `icon` bir `lucide-react` bileşeni. Gruplar: `'Çalışma Alanı'` (12 öğe), `'Yönetim'` (3 öğe).
- Mobil alt menü (`app/(dashboard)/layout.tsx`, 4 sabit bağlantı) ayrı ve elle yazılmış. Ona dokunulmayacak.

## 8. "Belgeler" ekranı ve dosya saklama

Projede iki ayrı "belge" kavramı var. PDF'in "Belgeler'e kaydet" adımı (Aşama 7) için hangisinin kastedildiği **karar gerektiriyor**.

**a) Menüdeki "Belgeler" = `/editor`**
- `app/editor/page.tsx` → `EditorDocumentsHome` (`apps/web/components/editor/editor-documents-home.tsx`).
- Bunlar **metin belgeleri** (Tiptap JSON, `canonicalJson`), PDF değil.
- Oluşturma: `POST ${NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000'}/documents` (NestJS `apps/api`), gövde `{ title, type, schemaVersion, canonicalJson }`. API erişilemezse **localStorage'a** yerel belge olarak yazılıyor (`LOCAL_DOCUMENT_INDEX_KEY`).
- Sonuç: Bu akış PDF baytı saklayamaz. Araç Sihirbazı çıktısı buraya şema değişmeden kaydedilemez.

**b) Dosya (dava) belgeleri = `case_documents` tablosu**
- API: `app/api/dashboard/cases/documents/route.ts`
  - `GET ?caseId=<uuid>`: liste
  - `POST` (multipart: `caseId`, `file`): yükleme. `requireInternalOfficeUser` + `canAccessCase` kontrolü.
  - `DELETE`, ayrıca `.../documents/download?caseId=&documentId=`
- İzinler: `application/pdf`, DOCX, XLSX, JPEG, PNG. Uzantı da kontrol ediliyor. Boş dosya red. **Sınır 20 MB.**
- Saklama: **Supabase Postgres'te `content_base64` sütunu** (Storage bucket değil). Ayrıca `case_timeline_events` ve audit kaydı düşüyor.
- Arayüz: `components/dashboard/case-detail-workspace.tsx` (satır ~132 liste, ~258 yükleme, ~520 indirme bağlantısı).
- ⚠️ Vercel serverless istek gövdesi sınırı ~4,5 MB. Kod 20 MB diyor ama canlıda ~4,5 MB üstü yükleme muhtemelen 413 ile düşer. Aşama 7'de dikkate alınmalı (doğrulanmadı, yalnızca not).

Önerim: Aşama 7'de "Belgeler'e kaydet" = **seçilen dosyanın (davanın) belgelerine `POST /api/dashboard/cases/documents` ile yükleme**. Mevcut uç, şema değişmeden PDF kabul ediyor.

## 9. Noblerai (`/tools/hukuk-ai`) dosya kabulü

- Sayfa: `app/(dashboard)/tools/hukuk-ai/page.tsx` → `Workspace` (`components/hukuk-ai/workspace.tsx`).
- Dosya kabul ediyor: `<input type="file" accept=".pdf,.docx,.txt,.jpg,.jpeg,.png">` ve sürükle-bırak (`onDrop` → `attach(e.dataTransfer.files[0])`). Arayüz notu: "PDF, DOCX, TXT, JPG, PNG · 10 MB".
- `attach(f?: File)` bileşen içi bir fonksiyon. Dosya **tarayıcıda** okunuyor: `extract(f)` (`lib/hukuk-ai/files.ts`: pdf.js, JSZip, gerekirse tesseract OCR), sonra `redactDocument` ile maskeleniyor. 60 sayfa ve 100.000 karakter sınırı var.
- **Dışarıdan dosya vermek için prop, URL parametresi veya köprü yok.** Var olan tek aktarma deseni `sessionStorage` anahtarı `'lex.transfer.wizard'` (Noblerai → Dilekçe Sihirbazı, yalnızca metin; `workspace.tsx:260`, `petition-drafting-wizard.tsx:907`).
- Sonuç: "Noblerai'ye gönder" için `workspace.tsx`'te küçük bir alıcı eklemek gerekir (ör. sessionStorage'dan metin veya `File` alma). Bu altı dosyanın dışında. PDF kuralına göre bu buton **eklenmeyecek**, Aşama 7'de seçenek ve risk yazılıp onay istenecek.

## 10. Mevcut dosya yükleme / dropzone

Paylaşılan bir dropzone bileşeni **yok**. Her ekran kendi `<input type="file">`'ını yazıyor:
`components/hukuk-ai/workspace.tsx`, `components/dashboard/case-detail-workspace.tsx`, `components/guest/document-editor.tsx`, `components/issue-report.tsx`, `components/portal/portal-risk-aware-message-box.tsx` … Araç Sihirbazı kendi dropzone'unu yeni ağaçta yazacak.

## 11. Hata gösterimi

- `react-hot-toast` gerçek paket değil. `tsconfig` `paths` ile `shims/react-hot-toast.tsx`'e yönleniyor. O da **no-op** ve mesajı `console.info('[toast] …')` ile yazıyor.
  - ⚠️ KVKK: toast'a dosya adı veya içerik verilirse konsola düşer. **Araç Sihirbazı toast kullanmayacak.**
- Projede baskın desen satır içi durum metni: `<p role="alert">…</p>` (hata) ve `<p role="status">…</p>` (bilgi). Örnek: `workspace.tsx:675`, `:700`, `:732`. `ErrorState` / `LoadingState` / `EmptyState` bileşenleri de mevcut.

## 12. Test altyapısı

- **Vitest ^4.1.2** kurulu. `vitest.config.ts`: `environment: 'node'`, `include: ['tests/**/*.test.ts']`, `@` alias'ı köke.
- Testler `tests/` altında düz dosyalar (76 dosya), `tests/fixtures/` var.
- Motor testleri `tests/arac-sihirbazi/*.test.ts` olarak yazılmalı. Motor dosyasının yanına konan test çalışmaz.
- Playwright / Jest yok.

## 13. Bağımlılıklar

| Paket | Durum | Sürüm (package.json) |
| --- | --- | --- |
| `pdfjs-dist` | ✅ var | `5.4.296` (şapkasız, sabit) |
| `jszip` | ✅ var | `3.10.1` (sabit) |
| `tesseract.js` | ✅ var | `6.0.1` (sabit) |
| `@tesseract.js-data/tur` | ✅ var | `1.0.0` |
| `pdf-lib` | ❌ yok | Aşama 1'de kurulacak |
| `@pdf-lib/fontkit` | ❌ yok | Aşama 1'de kurulacak (lockfile'daki `fontkit` başka paketin alt bağımlılığı) |
| `@react-pdf/renderer` | var | `^4.3.2` (dilekçe PDF dışa aktarımı; Araç Sihirbazı kullanmayacak) |
| `pdf-parse` | var | `^2.4.5` (sunucu tarafı; kullanılmayacak) |

**pdf.js worker zaten kurulu:** `public/hukuk-ai/pdf.worker.min.mjs`. `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` ile **bayt bayt aynı** (`cmp` ile doğrulandı). Elle commit edilmiş (`379a2da`), kopyalama scripti yok. Kullanım: `lib/hukuk-ai/files.ts` → `GlobalWorkerOptions.workerSrc = '/hukuk-ai/pdf.worker.min.mjs'`. `pdfjs-dist` yükseltilirse sürüm kayması riski var (Aşama 1'de ele alınacak).

**Tesseract yerel olarak servis ediliyor:** `public/hukuk-ai/worker.min.js`, `tesseract-core-lstm.wasm.js`, `tur.traineddata.gz` (lisanslarıyla). C3 OCR için CDN gerekmez.

**Türkçe TTF zaten var:** `public/fonts/LiberationSans-Regular.ttf` + `public/fonts/LICENSE_LIBERATION` (SIL OFL 1.1). `lib/petition-wizard/export.tsx` kullanıyor. K7 için Noto/DejaVu indirmek yerine bunu kullanmayı öneriyorum. Türkçe glif kapsamı Aşama 1 duman testinde doğrulanacak. `public/fonts/lexlieu/` altındaki Inter/Manrope/Source Serif dosyaları **woff2**. Bunların pdf-lib + `@pdf-lib/fontkit` ile gömülüp gömülemeyeceği doğrulanmadı. K7 TTF istediği için bunları aday saymıyorum.

**CSP:** `next.config.ts`'teki CSP yalnızca `object-src 'none'; base-uri 'self'; frame-ancestors 'none'`. `script-src` / `worker-src` / `default-src` yok, yani şu an Web Worker ve `blob:` engellenmiyor. Aşama 8'de yeniden kontrol edilecek. Middleware ayrıca `x-frame-options: DENY` ekliyor.

## 14. First Load JS tablosu (Aşama 0 tabanı)

`npm run build` çıktısından, API rotaları hariç (API rotalarının hepsi `619 B / 104 kB`):

```
Route (app)                                                          Size  First Load JS
┌ ƒ /                                                             3.59 kB         112 kB
├ ƒ /_not-found                                                     619 B         104 kB
├ ƒ /auth/callback                                                  619 B         104 kB
├ ƒ /bilgi                                                        2.16 kB         108 kB
├ ƒ /cases/[id]/finance                                           3.75 kB         128 kB
├ ƒ /cases/[id]/intelligence                                      7.32 kB         154 kB
├ ƒ /dashboard                                                    10.9 kB         222 kB
├ ƒ /dashboard/calendar                                             13 kB         139 kB
├ ƒ /dashboard/cases                                                17 kB         216 kB
├ ƒ /dashboard/cases/[id]                                         8.23 kB         128 kB
├ ƒ /dashboard/clients                                            9.58 kB         124 kB
├ ƒ /dashboard/clients/[id]                                       5.15 kB         120 kB
├ ƒ /dashboard/corpus                                             6.82 kB         118 kB
├ ƒ /dashboard/invites                                            3.52 kB         106 kB
├ ƒ /dashboard/lounge                                               141 B         211 kB
├ ƒ /dashboard/mail                                               1.15 kB         104 kB
├ ƒ /dashboard/news                                               9.32 kB         116 kB
├ ƒ /dashboard/portal-demo                                        3.47 kB         118 kB
├ ƒ /dashboard/profile                                            4.39 kB         119 kB
├ ƒ /dashboard/settings                                           7.37 kB         211 kB
├ ƒ /dashboard/tasks                                              9.65 kB         214 kB
├ ƒ /dashboard/time-billing                                       16.1 kB         119 kB
├ ƒ /demo                                                           619 B         104 kB
├ ƒ /editor                                                       7.38 kB         308 kB
├ ƒ /editor copy                                                    619 B         104 kB
├ ƒ /editor-copy                                                    619 B         104 kB
├ ƒ /editor/[documentId]                                            289 B         291 kB
├ ƒ /forbidden                                                      175 B         106 kB
├ ƒ /forgot-password                                              5.17 kB         201 kB
├ ○ /icon.svg                                                         0 B            0 B
├ ƒ /login                                                        6.66 kB         202 kB
├ ƒ /login/asistan                                                  619 B         104 kB
├ ƒ /login/avukat                                                   619 B         104 kB
├ ƒ /login/muvekkil                                                 619 B         104 kB
├ ƒ /lounge                                                         141 B         211 kB
├ ƒ /mail                                                           619 B         104 kB
├ ○ /manifest.webmanifest                                           619 B         104 kB
├ ƒ /messages                                                       175 B         106 kB
├ ƒ /messages/[id]                                                3.57 kB         106 kB
├ ƒ /office                                                       11.7 kB         118 kB
├ ƒ /onboarding                                                   3.18 kB         111 kB
├ ƒ /portal                                                       7.86 kB         206 kB
├ ƒ /portal/cases/[id]                                            8.03 kB         119 kB
├ ƒ /portal/documents                                             3.63 kB         115 kB
├ ƒ /portal/otp                                                   2.77 kB         106 kB
├ ƒ /portal/search                                                3.29 kB         118 kB
├ ƒ /post/[id]                                                    6.63 kB         222 kB
├ ƒ /profile                                                      5.58 kB         192 kB
├ ƒ /profile/[id]                                                 4.56 kB         224 kB
├ ƒ /reset-password                                                3.7 kB         199 kB
├ ○ /robots.txt                                                     619 B         104 kB
├ ƒ /sayfa-bulunamadi                                               619 B         104 kB
├ ƒ /shared/[token]                                               1.63 kB         105 kB
├ ƒ /signup                                                       5.28 kB         117 kB
├ ○ /sitemap.xml                                                    619 B         104 kB
├ ƒ /social                                                         26 kB         249 kB
├ ƒ /tools/calculator/execution                                     619 B         104 kB
├ ƒ /tools/calculator/interest                                      619 B         104 kB
├ ƒ /tools/calculator/smm                                           619 B         104 kB
├ ƒ /tools/dilekce-sihirbazi                                      17.4 kB         337 kB
├ ƒ /tools/hukuk-ai                                               21.4 kB         181 kB
├ ƒ /tools/hukuk-ai-gecici                                          619 B         104 kB
├ ƒ /tools/kaynak-ictihat-arama                                   8.23 kB         111 kB
├ ƒ /tools/senecea                                                  619 B         104 kB
├ ƒ /tools/senecea1                                                 619 B         104 kB
└ ƒ /visitor                                                        619 B         104 kB
+ First Load JS shared by all                                      103 kB
  ├ chunks/1255-8befde0980f5cba9.js                               45.6 kB
  ├ chunks/4bd1b696-100b9d70ed4e49c1.js                           54.2 kB
  └ other shared chunks (total)                                   3.03 kB

Route (pages)                                                        Size  First Load JS
─   /_app                                                             0 B         101 kB
+ First Load JS shared by all                                      101 kB
  ├ chunks/framework-0907bc41f77e1d3c.js                          57.7 kB
  ├ chunks/main-73443a1a35107593.js                               40.3 kB
  └ other shared chunks (total)                                   3.08 kB

ƒ Middleware                                                      83.5 kB
```

Karşılaştırma için izlenecek satırlar: `/dashboard` 222 kB, `/dashboard/cases` 216 kB, `/editor` 308 kB, `/tools/hukuk-ai` 181 kB, `/tools/dilekce-sihirbazi` 337 kB, ortak 103 kB, Middleware 83.5 kB.

---

## Feature flag

Kullanıcı kararı gereği `.env*` dosyalarına **dokunulmadı** (CLAUDE.md kural 8, kural 12). Eklenmesi gereken satırları kullanıcı kendisi ekleyecek:

- `.env.example` →
  ```
  NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI=false
  ```
- Yerel `.env.local` (build çıktısı `Environments: .env.local` diyor) →
  ```
  NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI=true
  ```

`NEXT_PUBLIC_*` değeri build anında koda gömülür. Değiştirdikten sonra dev sunucusunu yeniden başlatmak (canlıda yeniden deploy) gerekir.

---

## Önerilen dosya yerleşimi (Aşama 1'den itibaren, onay bekliyor)

PDF `src/features/arac-sihirbazi/` öneriyor. Bu projede `src/` yok. `features/` ise `tsconfig.json` `include`'unda ve Tailwind `content`'inde yok. `features/` seçilirse `tsconfig.json`'a dokunmak gerekir, o da altı dosyanın dışında. Projenin Noblerai düzeni `lib/hukuk-ai/` (mantık) + `components/hukuk-ai/` (arayüz).

Öneri: **tek ağaç `lib/arac-sihirbazi/`**. tsconfig, Tailwind `content` ve `eslint app components lib` bu yolu zaten kapsıyor.

```
lib/arac-sihirbazi/engine/     saf fonksiyonlar (Node'da test edilebilir)
lib/arac-sihirbazi/worker/     Web Worker köprüsü + client
lib/arac-sihirbazi/hooks/      React durum makinesi
lib/arac-sihirbazi/ui/         bileşenler
lib/arac-sihirbazi/messages.ts tüm Türkçe metinler
lib/arac-sihirbazi/registry.ts araç tanımları
app/(dashboard)/tools/arac-sihirbazi/page.tsx           (ızgara)
app/(dashboard)/tools/arac-sihirbazi/[tool]/page.tsx    (araç)
tests/arac-sihirbazi/*.test.ts                           (vitest)
```

---

## Dokunmayacaklarım

Bölüm A'daki "dokunulabilir altı dosya"nın bu projedeki **gerçek** yolları ve durumları. Bu altı dosya dışında hiçbir mevcut dosyaya onaysız dokunulmayacak.

| # | Bölüm A'daki ad | Bu projedeki yol | Gerekli mi? |
| --- | --- | --- | --- |
| 1 | package.json | `package.json` (kök) | Evet, Aşama 1: `pdf-lib`, `@pdf-lib/fontkit` (`--save-exact`). `package-lock.json` npm tarafından güncellenir, elle yeniden üretilmez |
| 2 | next.config.(js\|ts\|mjs) | `next.config.ts` | Belki, Aşama 1: yalnızca `canvas` alias gerekirse. Aşama 8: CSP yalnızca gerekirse |
| 3 | tailwind.config.* | `tailwind.config.ts` | **Hayır**, ağaç `lib/` altında olursa `content` zaten kapsıyor |
| 4 | middleware.ts | `middleware.ts` | **Hayır**, matcher zaten her şeyi kapsıyor. Asıl gereken değişiklik `lib/page-routes.ts`'te (aşağıda) |
| 5 | Navigasyon/sidebar yapılandırması | `components/layout/workspace-nav.ts` | Evet, Aşama 3: tek öğe, flag'e bağlı |
| 6 | .env.example | `.env.example` | Kullanıcı ekleyecek (yukarıda). Ben dokunmuyorum |

**Altı dosyanın dışında olup onay gerektirecek değişiklikler (tahmin):**

| Dosya | Neden | Aşama |
| --- | --- | --- |
| `lib/page-routes.ts` | Yeni rota `knownPage` listesinde değilse middleware 404 verir. Önerilen ek: `pages` kümesine `'/tools/arac-sihirbazi'`, regex'e `tools\/arac-sihirbazi` alt yolu | 1 (duman testi sayfası) |
| `components/hukuk-ai/workspace.tsx` | Noblerai'nin dışarıdan dosya/metin alacağı bir arabirimi yok | 7 |
| `components/dashboard/case-detail-workspace.tsx` | "Araç Sihirbazı'nda aç" eylemi için belge satırına bağlantı | 7 |

**Dokunulmayacak ve commit'e girmeyecek (kaynağı bilinmeyen, CLAUDE.md kural 12):**
`.env.example`, `.env.local.example`, `.env.production.example`, `env.example`, `apps/api/src/auth/jwt-config.ts`, `apps/api/src/main.ts`, `backend/README.md`, `backend/SETUP.md`, `next-env.d.ts`, `prisma/seed.ts`, `scripts/free-dev-ports.mjs`, `scripts/portal-endpoint-smoke.mjs`, `scripts/portal-v2-staging-ops.mjs`, `Cloudflare-Bagla.command`, `LEXLIEU-AI-PROMPT.md`.

---

## Sorular (Aşama 1'den önce karar gerekenler)

1. **Rota:** `/tools/arac-sihirbazi` (proje düzeni, önerim) mi, PDF'teki `/dashboard/arac-sihirbazi` mi?
2. **`lib/page-routes.ts`**: Yeni rotanın `knownPage` listesine eklenmesine onay. Bu olmadan rota her durumda 404 verir.
3. **Kod ağacı:** `lib/arac-sihirbazi/` (önerim) uygun mu? `features/` istenirse `tsconfig.json` ve `tailwind.config.ts` değişir.
4. **Erişim:** Araç Sihirbazı yalnızca büro üyelerine mi açık olsun, yoksa profili olmayan bireysel üyeler (`personalMember`) de görsün mü? İkincisi `middleware.ts` `localView` listesine ekleme ister. Misafir (girişsiz) erişim kapalı kalacak.
5. **Font:** Noto/DejaVu indirmek yerine mevcut `public/fonts/LiberationSans-Regular.ttf` (OFL) kullanılsın mı? Önerim evet, internet ve yeni dosya gerekmez.
6. **pdf.js worker:** Mevcut `/hukuk-ai/pdf.worker.min.mjs` ortak kullanılsın mı, yoksa Araç Sihirbazı `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)` ile kendi kopyasını mı paketlesin? İkincisi sürüm kaymasını önler ama Noblerai'nin kopyası elle kalır.
7. **"Belgeler'e kaydet" (Aşama 7):** Hedef menüdeki `/editor` (metin belgeleri, PDF saklayamaz) değil, dava dosyasının belgeleri (`case_documents`) olsun mu?

---

## Aşama 1 sonrası: First Load JS karşılaştırması

`npm run build` (flag tanımsız/kapalı) çıktısında Aşama 0 tabanından **değişen satırların hepsi**:

| Rota | Aşama 0 | Aşama 1 |
| --- | --- | --- |
| `/bilgi` | 108 kB | 109 kB |
| `/cases/[id]/intelligence` | 154 kB | 155 kB |
| `/dashboard/invites` | 106 kB | 107 kB |
| `/forbidden` | 106 kB | 107 kB |
| `/messages`, `/messages/[id]` | 106 kB | 107 kB |
| `/portal` | 206 kB | 207 kB |
| `/profile` | 192 kB | 193 kB |
| `/tools/hukuk-ai` | 181 kB | 182 kB |
| `/tools/arac-sihirbazi` (yeni) | — | 105 kB (1.52 kB) |
| Ortak, "other shared chunks" (app) | 3.03 kB | 3.14 kB |
| Ortak, "other shared chunks" (pages) | 3.08 kB | 3.18 kB |

Açıklama: Ortak chunk'lar (`1255-8befde0980f5cba9.js`, `4bd1b696-100b9d70ed4e49c1.js`, `framework-…`, `main-…`) **aynı hash'le, aynı boyutta** kaldı. pdf-lib, fontkit ve pdf.js ortak pakete girmedi; yalnızca `/tools/arac-sihirbazi` açılınca ve "Zinciri test et"e basılınca ayrı chunk olarak yükleniyor. Artan ~0,1 kB, webpack çalışma zamanının (`webpack-*.js`) yeni rota ve worker chunk'larını adres tablosuna eklemesinden geliyor. Her yeni rota bunu yapar. Yukarıdaki +1 kB'lık farklar bu ~0,1 kB'ın kB yuvarlamasını aşmasıdır. `/dashboard` (222 kB), `/dashboard/cases` (216 kB), `/editor` (308 kB), `/tools/dilekce-sihirbazi` (337 kB), Middleware (83.5 kB) değişmedi.

### Aşama 1 kararları

- **Worker:** `GlobalWorkerOptions.workerPort` + kendi giriş dosyamız `lib/arac-sihirbazi/worker/pdfjs.worker.ts`. Bu dosya önce `Promise.withResolvers` polyfill'ini, sonra `pdfjs-dist/build/pdf.worker.min.mjs`'i import eder. Webpack, `new Worker(new URL(...), import.meta.url)` ile bunu paketten derler. `public/`'e kopya yok, kopyalama scripti gerekmedi, API/worker sürüm kayması olamaz. PDF'in ilk önerisi (`workerSrc = new URL(...)`) polyfill'i worker'ın başına koymaya izin vermediği için bu yol seçildi. Canlı build'de worker'ın bizim chunk'tan yüklendiği, `/hukuk-ai/pdf.worker.min.mjs`'in kullanılmadığı tarayıcıda doğrulandı.
- **Font:** `public/fonts/LiberationSans-Regular.ttf` (SIL OFL 1.1, lisansı `public/fonts/LICENSE_LIBERATION`). Yeni font dosyası eklenmedi.
- **`canvas` alias:** Gerekmedi. `next.config.ts`'e dokunulmadı.
- **Rota:** `/tools/arac-sihirbazi`. `lib/page-routes.ts` `pages` kümesine tek satır eklendi (kullanıcı onaylı). `[tool]` alt yolu Aşama 3'te eklenecek.
- **Erişim:** Sayfa `requireInternalOfficeUser()` ile yalnızca büro üyelerine (avukat/asistan) açık. Girişsiz istek middleware tarafından `/login?next=/tools/arac-sihirbazi`'ye yönleniyor (307, doğrulandı).
