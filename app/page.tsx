import NextLink from 'next/link';
import {PrivacyLinks} from '@/components/privacy-controls';
import Image from 'next/image';
import Tour from '@/components/guest/tour';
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
    images: [{ url: url + 'tour/share.jpg', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [url + 'tour/share.jpg'] },
};
const links = [
  ['ozellikler', 'Ekranlar'],
  ['akis', 'Nasıl kullanılır?'],
  ['araclar', 'Araçlar'],
  ['proje', 'Hakkında'],
];
const founders: { name: string; bio: string; facts: [string, string[]][]; links: [string, string | undefined][] }[] = [
  {
    name: 'Kerim Can Güzel',
    bio: 'Akademik çalışmalarının yanı sıra çeşitli hukuk bürolarında ve kamu kurumlarında staj yaptı. Lexlieu’nun yazılımını geliştiriyor.',
    facts: [
      ['Eğitim', ['İstanbul Medipol Üniversitesi Hukuk Fakültesi, son sınıf', 'Passau Üniversitesi, Almanya (Erasmus)']],
      ['Diller', ['İngilizce C1, Fransızca B1, İspanyolca A2']],
    ],
    links: [
      ['LinkedIn', process.env.PUBLIC_LINKEDIN_URL],
      ['GitHub', process.env.PUBLIC_GITHUB_URL],
    ],
  },
  {
    name: 'Zümra Vefa',
    bio: 'Şirketler hukuku, fikri mülkiyet ve marka hukuku alanlarında çalışıyor.',
    facts: [
      ['Eğitim', ['İstanbul Medipol Üniversitesi Hukuk Fakültesi, mezun']],
      ['Diller', ['İngilizce B2']],
    ],
    links: [['LinkedIn', 'https://www.linkedin.com/in/zumra-vefa/']],
  },
];
function Explore() {
  return (
    <a className="discover" href="/dashboard">
      Örnek dosyalarla dene <span aria-hidden="true">↗</span>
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
      <section className="mast" id="platform">
        <header>
          <Brand />
          <nav>
            {links.map(([id, label]) => (
              <a key={id} href={'#' + id}>
                {label}
              </a>
            ))}
          </nav>
          <a href="/login?switch=1">Giriş Yap</a>
          <Explore />
          <details>
            <summary>Menü</summary>
            <nav>
              {links.map(([id, label]) => (
                <a key={id} href={'#' + id}>
                  {label}
                </a>
              ))}
            </nav>
          </details>
        </header>
        <div className="opening">
          <h1>
            Hukuk büronuz için
            <br />
            tek bir <em>çalışma alanı.</em>
          </h1>
          <p>Dosyalar, müvekkiller, duruşmalar, görevler ve belgeler bir arada durur. Üye olmadan, kurgusal dosyalarla deneyebilirsiniz.</p>
          <div>
            <Explore />
            <a href="/login?switch=1">Giriş Yap →</a>
          </div>
        </div>
        <svg className="tide" viewBox="0 0 1440 600" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 44 }, (_, i) => (
            <path
              key={i}
              d={
                'M-40 ' +
                (80 + i * 8) +
                ' C 290 ' +
                (110 - i * 7) +
                ' 262 ' +
                (550 - i * 3) +
                ' 690 404 S 1180 ' +
                (i * 12 - 160) +
                ' 1490 ' +
                (30 + i * 9)
              }
            />
          ))}
        </svg>
        <NextLink className="hero-shot" href="/dashboard/cases/D-101" prefetch={false}>
          <picture>
            <source media="(max-width: 600px)" srcSet="/tour/case-telefon.webp" width={390} height={620} />
            <source
              srcSet="/tour/case.webp 1440w, /tour/case@2x.webp 2880w"
              sizes="(max-width: 780px) 96vw, (max-width: 1530px) 86vw, 1290px"
            />
            <Image
              src="/tour/case.webp"
              alt="Lexlieu’da örnek bir alacak dosyası: dosya bilgileri, sıradaki duruşma ve tarihe göre dizilmiş belgeler"
              width={1440}
              height={900}
              loading="eager"
              fetchPriority="high"
              unoptimized
            />
          </picture>
        </NextLink>
      </section>
      <section className="spread reveal" id="ozellikler">
        <small>01 / Ekranlar</small>
        <h2>
          Uygulamadan <em>ekranlar.</em>
        </h2>
        <Tour />
      </section>
      <section className="ink" id="akis">
        <div className="spread split reveal">
          <div>
            <small>02 / Nasıl kullanılır?</small>
            <h2>
              Büroda
              <br />
              örnek bir gün.
            </h2>
          </div>
          <div>
            {[
              [
                '08.45',
                'Günü planlayın',
                'Takvimden günün duruşmalarına ve yaklaşan sürelere bakın. Kayıttan ilgili dosyaya geçin.',
              ],
              [
                '13.30',
                'Dosyada çalışın',
                'Gelen evrakı dosyaya ekleyin, notunuzu yazın. Yapılacak iş için son tarihi belli bir görev açın.',
              ],
              [
                '17.15',
                'Yarına hazırlanın',
                'Biten görevleri tamamlandı olarak işaretleyin. Geciken veya açık kalan işleri görev listesinden görün.',
              ],
            ].map(([time, name, detail]) => (
              <article key={time}>
                <time>{time}</time>
                <div>
                  <h3>{name}</h3>
                  <p>{detail}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="spread split reveal" id="araclar">
        <div>
          <small>03 / Araçlar</small>
          <h2>
            Dosyanın
            <br />
            yanındaki araçlar.
          </h2>
        </div>
        <div>
          <h3>Belge</h3>
          <p>
            <a href="/tools/udf">UDF Editörü</a> ile UDF ve Word belgelerini açar, düzenler, UDF veya PDF olarak
            indirirsiniz. <NextLink href="/tools/arac-sihirbazi" prefetch={false}>Araç Sihirbazı</NextLink> PDF birleştirir, böler, sıkıştırır; Word,
            Excel ve görselleri PDF’e çevirir.
          </p>
          <h3>Süre ve araştırma</h3>
          <p>
            <a href="/tools/sure-hesaplayici">Süre Hesaplayıcı</a> tebliğ tarihinden son günü bulur; sonucu resmî
            metinden doğrulayın. <a href="/tools/kaynak-ictihat-arama">Kaynak / İçtihat Arama</a> yüksek mahkeme ve
            mevzuat sitelerinde Google üzerinden arar. <a href="/tools/hukuk-ai">Noblerai</a> hukuki soruları
            yanıtlayan yapay zekâ asistanıdır, beta sürümdedir ve yanılabilir.
          </p>
          <h3>Büro yönetimi</h3>
          <p>Ofis, zaman ve tahsilat ekranları yetkili hesaplarda açılır. Ekip daveti için büro yetkisi gerekir.</p>
        </div>
      </section>
      <section className="spread reveal">
        <div><h2>Verileriniz nasıl korunur?</h2>
        <p>Misafir sohbeti sayfadan ayrıldığınızda temizlenir. Deneme sayacı ayrıca tutulur. Üye sohbetleri ve çıkarılan belge metinleri hesabınızda saklanır. Saklama süreleri için <a href="/bilgi#kvkk">kişisel veriler sayfasına</a> bakın.</p>
        <p>Noblerai, soruyu ve ilgili bağlamı dış yapay zekâ hizmetine iletir. İçerik incelenebilir ve model geliştirmek için saklanabilir. Gerçek müvekkil bilgisi veya büro sırrı paylaşmayın.</p>
        <a href="/bilgi#kvkk">Veri işleme bilgileri →</a></div>
      </section>
      <section className="spread split reveal" id="proje">
        <div>
          <small>04 / Hakkında</small>
          <h2>
            Lexlieu’yu
            <br />
            kim <em>yapıyor?</em>
          </h2>
        </div>
        <div>
          <p>
            Takvimdeki tarih, dosyadaki belge ve ekip arkadaşına verilen görev farklı yerlerde durunca “Duruşmaya kadar
            hangi işi kim bitirecek?” sorusunu yanıtlamak zorlaşıyor.
          </p>
          <p>
            Lexlieu’yu bu soruyu tek yerden yanıtlamak için geliştiriyoruz. Bir dosyanın müvekkili, belgeleri, süreleri
            ve görevleri birbirine bağlı duruyor.
          </p>
        </div>
        <div className="founders">
          {founders.map(({ name, bio, facts, links: profiles }) => (
            <div className="founder" key={name}>
              <div>
                <span>Kurucu ortak</span>
                <h3>{name}</h3>
              </div>
              <p>{bio}</p>
              <dl>
                {facts.map(([label, lines]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    {lines.map((line) => (
                      <dd key={line}>{line}</dd>
                    ))}
                  </div>
                ))}
              </dl>
              <div className="profiles">
                {profiles.map(
                  ([label, href]) =>
                    href && (
                      <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name}, ${label}`}>
                        {label} ↗
                      </a>
                    ),
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      <footer className="ink">
        <Brand />
        <h2>Örnek dosyalarla deneyin.</h2>
        <Explore />
        <p>Üye olmanız gerekmez. Kayıtlar kurgusaldır, yaptığınız değişiklikler kaydedilmez.</p>
        <div className="contact" id="iletisim">
          <h3>İletişim</h3>
          {process.env.PUBLIC_LINKEDIN_URL && <a href={process.env.PUBLIC_LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Kerim Can Güzel · LinkedIn ↗
          </a>}
        </div>
        <PrivacyLinks/>
<p>© Lexlieu · Kerim Can Güzel, Zümra Vefa · Hukuki danışmanlık sunmaz.</p>
      </footer>
    </main>
  );
}
