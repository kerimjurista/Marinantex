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
  ['platform', 'Platform'],
  ['ozellikler', 'Özellikler'],
  ['akis', 'Nasıl Çalışır?'],
  ['proje', 'Proje Hakkında'],
];
function Explore() {
  return (
    <a className="discover" href="/dashboard">
      Uygulamayı Keşfet <span aria-hidden="true">↗</span>
    </a>
  );
}
function Brand() {
  return (
    <a className="word" href="#platform">
      <Logo alt="" width={54} height={54} priority />
      Lexlieu
    </a>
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
            Hukuk büroları için
            <br />
            bütünleşik bir <em>çalışma alanı.</em>
          </h1>
          <p>Bir dosyayı açtığınızda müvekkili, yaklaşan duruşmayı ve ekibin üstlendiği işleri birlikte takip edin.</p>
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
        <a className="hero-shot" href="/dashboard">
          <picture>
            <source
              srcSet={`/tour/home.webp 1440w, /tour/home@2x.webp 2880w`}
              sizes="(max-width: 780px) 96vw, (max-width: 1530px) 86vw, 1290px"
            />
            <Image
              src="/tour/home.webp"
              alt="Lexlieu çalışma paneli, örnek dosyalar ve duruşma takvimi. Çalışma alanını açın."
              width={1440}
              height={900}
              loading="eager"
              fetchPriority="high"
              unoptimized
            />
          </picture>
        </a>
      </section>
      <section className="spread reveal" id="ozellikler">
        <small>01 / Platform turu</small>
        <h2>
          Bir dosyanın <em>izinde.</em>
        </h2>
        <Tour />
      </section>
      <section className="ink" id="akis">
        <div className="spread split reveal">
          <div>
            <small>02 / Örnek kullanım senaryosu</small>
            <h2>
              Hukuk bürosunda
              <br />
              bir iş günü.
            </h2>
          </div>
          <div>
            {[
              [
                '08.45',
                'Günü planlayın',
                'Takvimde yaklaşan süreleri gözden geçirin. Duruşmadan önce hangi dosyaya dönmeniz gerektiğini belirleyin.',
              ],
              [
                '13.30',
                'Dosyaya dönün',
                'Müvekkilin teslim tutanağını dosya notlarıyla karşılaştırın. Eksik kayıt için ekip arkadaşınıza görev atayın.',
              ],
              [
                '17.15',
                'Yarına hazırlanın',
                'Tamamlanan görevleri kontrol edin. Açık kalan işleri ve güncellenecek belgeleri gözden geçirin.',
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
      <section className="spread split reveal">
        <div>
          <small>03 / Araçlar</small>
          <h2>
            Büro ve
            <br />
            hukuki araştırma.
          </h2>
        </div>
        <div>
          <h3>Büro yönetimi</h3>
          <p>
            Yetkili hesaplarda ofis, zaman ve tahsilat ekranları bulunur. Ekip davetleri için büro
            yetkisi gerekir.
          </p>
          <h3>Geliştirme aşamasında</h3>
          <p>
            Hukuk asistanı, dilekçe sihirbazı ve kaynak arama üzerinde çalışıyorum. Bu özelliklerin kullanılabilirliği
            hesap yetkilerine ve servis durumuna bağlıdır.
          </p>
        </div>
      </section>
      <section className="spread split reveal">
        <div><h2>Verileriniz nasıl korunur?</h2>
        <p>Misafir sohbeti sayfadan ayrıldığınızda temizlenir. Deneme sayacı ayrıca tutulur. Üye sohbetleri ve çıkarılan belge metinleri hesabınızda saklanır. Saklama süreleri henüz kesinleşmedi.</p>
        <p>Noblerai, soruyu ve ilgili bağlamı dış yapay zekâ hizmetine iletir. İçerik incelenebilir ve model geliştirmek için saklanabilir. Gerçek müvekkil bilgisi veya büro sırrı paylaşmayın.</p>
        <a href="/bilgi#kvkk">Veri işleme bilgileri →</a></div>
        <div><h3>Uygulama turu</h3><p>Tanıtım videosu ve ekran görüntüleri yakında burada.</p></div>
      </section>
      <section className="spread split reveal" id="proje">
        <div>
          <small>04 / Kişisel LegalTech projesi</small>
          <h2>
            Lexlieu’nun
            <br />
            arkasındaki <em>fikir.</em>
          </h2>
        </div>
        <div>
          <h3>Bir duruşma tarihi tek başına ne anlatır?</h3>
          <p>
            Takvimdeki tarih, dosyadaki belge ve bir ekip arkadaşına iletilen görev farklı yerlerde tutulduğunda basit
            bir soruyu yanıtlamak zorlaşır. Duruşmaya kadar hangi işin, kim tarafından tamamlanması gerekiyor?
          </p>
          <p>
            Lexlieu’yu geliştirirken bu sorudan yola çıktım. Önce bir dosyanın müvekkil, belge ve sürelerle ilişkisini
            çizdim. Ardından aynı kaydı takvimden ve görev listesinden takip edilebilecek şekilde tasarladım. Hukuk
            eğitimimde öğrendiğim usul adımlarını arayüz kararlarına böyle dönüştürüyorum.
          </p>
          <address lang="tr">
            <strong>Geliştiren Kerim Can Güzel</strong>
            <br />
            Hukuk son sınıf öğrencisi ve hukuk teknolojileri geliştiricisi
            <br />
            İstanbul Medipol Üniversitesi Hukuk Fakültesi
            <br />
            {process.env.PUBLIC_GITHUB_URL && <a href={process.env.PUBLIC_GITHUB_URL}>GitHub ↗</a>}
          </address>
        </div>
      </section>
      <footer className="ink">
        <Brand />
        <h2>İlk dosyayı açın.</h2>
        <Explore />
        <p>Giriş yapmadan aynı çalışma alanını kurgusal kayıtlarla inceleyebilirsiniz.</p>
        <div className="contact" id="iletisim">
          <h3>Bize ulaşın</h3>
          {process.env.PUBLIC_LINKEDIN_URL && <a href={process.env.PUBLIC_LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Kerim Can Güzel · LinkedIn ↗
          </a>}
        </div>
        <PrivacyLinks/>
<p>© Lexlieu · Kerim Can Güzel · Hukuki danışmanlık sunmaz.</p>
      </footer>
    </main>
  );
}
