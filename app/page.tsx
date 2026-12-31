import NextLink from 'next/link';
import {PrivacyLinks} from '@/components/privacy-controls';
import Image from 'next/image';
import './landing.css';
const title = 'Lexlieu | Hukuk bürosu yönetimi';
const description =
  'Dosyalarınızı, müvekkil kayıtlarınızı, görevlerinizi ve duruşmalarınızı Lexlieu ile tek bir çalışma alanında takip edin.';
const url = 'https://lexlieu.vercel.app/';
export const metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    title,
    description,
    url,
    type: 'website',
    locale: 'tr_TR',
    images: [{ url: url + 'tour/paylasim.jpg', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [url + 'tour/paylasim.jpg'] },
};
const links = [
  ['ekranlar', 'Ekranlar'],
  ['araclar', 'Araçlar'],
  ['veriler', 'Verileriniz'],
  ['hakkinda', 'Hakkında'],
];
const screens = [
  {
    image: 'takvim',
    size: [992, 560],
    href: '/dashboard/calendar',
    title: 'Takvim',
    text: 'Duruşmalar, görevler ve resmî tatiller aynı haftalık görünümde durur. Günü değişen kaydı sürükleyip taşırsınız.',
    alt: 'Haftalık takvimde ön inceleme duruşması, lisans uyuşmazlığı duruşması ve bir görev',
  },
  {
    image: 'gorev',
    size: [1072, 757],
    href: '/dashboard/tasks',
    title: 'Görevler',
    text: 'Görevi dosyaya bağlar, sorumlusunu ve son tarihini yazarsınız. Gecikenleri tek düğmeyle ayırırsınız.',
    alt: 'Dosyası, önceliği, sorumlusu ve son tarihiyle dört görevin listesi',
  },
  {
    image: 'belge',
    size: [1021, 800],
    href: '/tools/udf',
    title: 'UDF Editörü',
    text: 'UDF ve Word belgelerini tarayıcıda açıp düzenlersiniz. Hazır dilekçelerden başlayabilir, belgeyi UDF veya PDF olarak indirebilirsiniz.',
    alt: 'UDF Editörü’nde kurgusal bilgilerle doldurulmuş bir dava dilekçesi',
  },
];
const tools = [
  [
    '/tools/sure-hesaplayici',
    'Süre Hesaplayıcı',
    'Tebliğ tarihini girin; cevap, istinaf, temyiz ve itiraz sürelerinin son gününü görün. Sonucu resmî metinden doğrulayın.',
  ],
  [
    '/tools/arac-sihirbazi',
    'Araç Sihirbazı',
    'PDF birleştirir, böler, sıkıştırır. Word, Excel, UDF ve görselleri PDF’e çevirir.',
  ],
  [
    '/tools/kaynak-ictihat-arama',
    'Kaynak / İçtihat Arama',
    'Yargıtay, Danıştay, Anayasa Mahkemesi ve Resmî Gazete sayfalarında Google üzerinden arama yapar.',
  ],
  [
    '/tools/hukuk-ai',
    'Noblerai (beta)',
    'Hukuki soruları yanıtlayan yapay zekâ asistanı. Yanılabilir; yanıtı kaynağından kontrol edin.',
  ],
];
function Explore() {
  return (
    <a className="discover" href="/dashboard">
      Örnek dosyalarla dene
    </a>
  );
}
function Brand() {
  return (
    <NextLink className="word" href="/">
      <Logo alt="" width={54} height={54} priority />
      Lexlieu
    </NextLink>
  );
}
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Logo } from '@/components/brand/Logo';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<{ error?: string; error_description?: string; error_code?: string }>;
}

function getFriendlyAuthErrorMessage(error: string | undefined, description: string | undefined): string {
  if (!error && !description) {
    return 'Giriş bağlantınız doğrulanamadı. Lütfen tekrar deneyin.';
  }

  const normalized = (error ?? '').toLowerCase();
  if (normalized.includes('expired')) {
    return 'Giriş bağlantınızın süresi dolmuş. Lütfen yeniden giriş bağlantısı isteyin.';
  }

  if (normalized.includes('access_denied')) {
    return 'Erişim reddedildi. Lütfen tekrar deneyin.';
  }

  return description ?? 'Giriş doğrulaması başarısız oldu. Lütfen tekrar deneyin.';
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const hasAuthError = Boolean(params.error || params.error_description || params.error_code);
  const friendlyMessage = getFriendlyAuthErrorMessage(params.error, params.error_description);

  return (
    <main className="landing">
      {hasAuthError && (
        <Card className="w-full max-w-2xl border-[color-mix(in_srgb,var(--warning),white_62%)] bg-[color-mix(in_srgb,var(--warning),white_90%)] text-left">
          <CardHeader>
            <CardTitle className="text-base text-[var(--warning)]">Giriş doğrulaması tamamlanamadı</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-[color-mix(in_srgb,var(--warning),black_18%)]">
            <p>{friendlyMessage}</p>
            <a href="/login?switch=1">Girişe dön</a>
          </CardContent>
        </Card>
      )}
      <section className="mast">
        <header>
          <Brand />
          <nav aria-label="Sayfa bölümleri">
            {links.map(([id, label]) => (
              <a key={id} href={'#' + id}>
                {label}
              </a>
            ))}
          </nav>
          <a className="sign-in" href="/login?switch=1">
            Giriş yap
          </a>
          <details>
            <summary>Menü</summary>
            <nav aria-label="Sayfa bölümleri">
              {links.map(([id, label]) => (
                <a key={id} href={'#' + id}>
                  {label}
                </a>
              ))}
            </nav>
          </details>
        </header>
        <div className="opening">
          <h1>Duruşma, görev ve evrak aynı dosyada.</h1>
          <div>
            <p>
              Lexlieu, hukuk bürosunun dosyalarını, müvekkillerini ve takvimini bir arada tutar. Üye olmadan, kurgusal
              dosyalarla deneyebilirsiniz.
            </p>
            <div className="actions">
              <Explore />
              <a href="/signup?switch=1">Ücretsiz üye ol</a>
            </div>
          </div>
        </div>
        <NextLink className="hero-shot" href="/dashboard/cases/D-101" prefetch={false}>
          <picture>
            <source media="(max-width: 600px)" srcSet="/tour/dosya-telefon.webp" width={390} height={620} />
            <source
              srcSet="/tour/dosya.webp 1280w, /tour/dosya@2x.webp 2560w"
              sizes="(max-width: 1390px) 92vw, 1280px"
            />
            <Image
              src="/tour/dosya.webp"
              alt="Örnek bir alacak dosyası: dosya bilgileri, sıradaki duruşma ve tarihe göre dizilmiş belgeler"
              width={1280}
              height={800}
              loading="eager"
              fetchPriority="high"
              unoptimized
            />
          </picture>
        </NextLink>
      </section>
      <section className="spread" id="ekranlar">
        {screens.map(({ image, size: [width, height], href, title: name, text, alt }) => (
          <article className={'screen ' + image} key={image}>
            <div>
              <h2>{name}</h2>
              <p>{text}</p>
              <a href={href}>{name} ekranını aç</a>
            </div>
            <picture>
              <source
                srcSet={`/tour/${image}.webp ${width}w, /tour/${image}@2x.webp ${width * 2}w`}
                sizes="(max-width: 900px) 92vw, (max-width: 1390px) 62vw, 860px"
              />
              <Image src={`/tour/${image}.webp`} alt={alt} width={width} height={height} loading="lazy" unoptimized />
            </picture>
          </article>
        ))}
      </section>
      <section className="spread split" id="araclar">
        <h2>Diğer araçlar</h2>
        <dl>
          {tools.map(([href, name, text]) => (
            <div key={href}>
              <dt>
                <a href={href}>{name}</a>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
          <div>
            <dt>Büro ekranları</dt>
            <dd>Ofis, zaman ve tahsilat ekranları yetkili hesaplarda açılır. Ekip daveti için büro yetkisi gerekir.</dd>
          </div>
        </dl>
      </section>
      <section className="spread split" id="veriler">
        <h2>Verileriniz nasıl korunur?</h2>
        <div>
          <p>
            Misafir sohbeti sayfadan ayrıldığınızda temizlenir. Deneme sayacı ayrıca tutulur. Üye sohbetleri ve
            çıkarılan belge metinleri hesabınızda saklanır. Saklama süreleri için{' '}
            <a href="/bilgi#kvkk">kişisel veriler sayfasına</a> bakın.
          </p>
          <p>
            Noblerai, soruyu ve ilgili bağlamı dış yapay zekâ hizmetine iletir. İçerik incelenebilir ve model
            geliştirmek için saklanabilir. Gerçek müvekkil bilgisi veya büro sırrı paylaşmayın.
          </p>
        </div>
      </section>
      <section className="spread split" id="hakkinda">
        <h2>Lexlieu’yu kim yapıyor?</h2>
        <div>
          <p>
            Ben Kerim Can Güzel. İstanbul Medipol Üniversitesi Hukuk Fakültesi son sınıf öğrencisiyim ve hukuk
            teknolojileri geliştiriyorum.
          </p>
          <p>
            Takvimdeki tarih, dosyadaki belge ve ekip arkadaşına verilen görev farklı yerlerde durunca “Duruşmaya kadar
            hangi işi kim bitirecek?” sorusunu yanıtlamak zorlaşıyor. Lexlieu’yu bu yüzden yapmaya başladım.
          </p>
          <p className="contact">
            {process.env.PUBLIC_LINKEDIN_URL && (
              <a href={process.env.PUBLIC_LINKEDIN_URL} target="_blank" rel="noopener noreferrer">
                LinkedIn
              </a>
            )}
            {process.env.PUBLIC_GITHUB_URL && <a href={process.env.PUBLIC_GITHUB_URL}>GitHub</a>}
          </p>
        </div>
      </section>
      <footer className="ink">
        <Brand />
        <PrivacyLinks />
        <p>© Lexlieu · Kerim Can Güzel · Hukuki danışmanlık sunmaz.</p>
      </footer>
    </main>
  );
}
