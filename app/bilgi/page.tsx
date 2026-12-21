import Link from 'next/link';
import { PrivacyLinks } from '@/components/privacy-controls';
export default function Info() {
  return (
    <main
      lang="tr"
      className="mx-auto max-w-3xl px-6 py-14 pb-64 leading-8 [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-2xl [&_p]:mb-4 [&_a]:underline"
    >
      <Link href="/">← Lexlieu</Link>
      <h1 className="my-6 font-serif text-4xl">Gizlilik ve kişisel veriler</h1>
      <p>
        21 Aralık 2026 · Bu uygulamada yalnız anonim örnekler kullanın. Gerçek müvekkil bilgisi,
        özel nitelikli veri veya meslek sırrı girmeyin.
      </p>
      {/* TODO(sahibi) Veri sorumlusu unvanı, adresi ve resmî başvuru kanalını doğrula. */}
      {/* TODO(sahibi) Alıcı ve ülke bazında aktarım dayanağını, kayıt türüne göre süreleri ve silme yöntemini belirle. */}
      <PrivacyLinks />
      <h2 id="kvkk">Kişisel verilerin işlenmesi hakkında ön bilgilendirme</h2>
      <aside className="mb-6 rounded-xl border p-4">
        <strong>Henüz tamamlanmayan bilgiler</strong>
        <p>Veri sorumlusunun resmî kimliği ve adresi, başvuru kanalı, sunucu ve yedek kayıtlarının
        saklama ve silme süreleri ile yurt dışı aktarım düzenlemeleri kesinleşmedi.
        Bu sayfa tam bir KVKK aydınlatma metni yerine geçmez.</p>
        <a href="https://www.kvkk.gov.tr/Icerik/2033/Aydinlatma-Yukumlulugu-">KVKK aydınlatma yükümlülüğü</a>
      </aside>
      <p>
        Hesap açtığınızda e-posta, Google ile girişte paylaşılan profil bilgileri ve oturum bilgileri, giriş
        ve erişim yönetimi için elektronik olarak alınır. Formlarla ilettiğiniz dosya, görev, belge ve taraf
        kayıtları yetkili büro üyelerinin iş takibi için işlenebilir. Bağlantı ve işlem kayıtları hizmetin
        güvenliği ve hata incelemesi için oluşabilir.
      </p>
      <p>
        Hesap hizmetinde sözleşmenin kurulması veya ifası için zorunluluk (KVKK m. 5/2-c), güvenlikte
        haklarınızı zedelemeyen meşru menfaat (m. 5/2-f) ancak ilgili koşullar sağlandığında
        değerlendirilebilir. Büro kayıtları için amaç ve araçları belirleyen tarafın rolü, hukuki sebep ve
        özel nitelikli veriler için m. 6 koşulları ayrıca belirlenmelidir. Bu metin izin talebi değildir.
      </p>
      <p>
        Vercel uygulamayı barındırır, Supabase kimlik doğrulama ve kayıt hizmetleri sağlar. Cloudflare Turnstile güvenlik doğrulaması sırasında bağlantı ve cihaz sinyallerini işleyebilir. Google girişi
        seçildiğinde Google ile iletişim kurulur. Arama ve yapay zekâ araçlarına iletilen metinler
        yapılandırılmış dış sağlayıcılara gönderilebilir. Sağlayıcı konumları, alt işleyenler ve yurt dışına
        aktarım için m. 9 kapsamındaki mekanizmalar doğrulanmadan gerçek büro verisi kullanmayın.
      </p>
      <p>
        Noblerai kullanım onayı ve yedek model tercihi üyeler için hesapta, misafirler için bu tarayıcıda
        tutulur. Seçiminizi Noblerai’de “Veri tercihleri” üzerinden değiştirebilirsiniz. Üyelerin sohbetleri
        ve ek metinleri hesaplarına kaydedilir. Misafirlerin soruları ve yanıtları Lexlieu’da kalıcı olarak
        saklanmaz. Üyelikten sonra açık sohbetinizi kaydetmeyi seçebilirsiniz. Üç deneme hakkı tarayıcı profiline bağlıdır.
        Aynı tarayıcı profilini kullananlar bu hakkı paylaşır. Deneme sayacı için bir yıl geçerli,
        rastgele kimlik taşıyan bir çerez kullanılır. Ağ adresinden türetilen kod ile ayrıca ortak
        güvenlik sınırı uygulanır. Soru,
        sohbet bağlamı ve seçilen belge metni Google Gemini’ye iletilebilir. Yedek kullanımına izin
        verdiğinizde ana hizmet yanıt veremezse yalnızca son anonim metin sorusu etkinleştirilmiş Cloudflare Workers AI hizmetine gönderilebilir. Yedeğe belge ve sohbet geçmişi
        gönderilmez. Ücretsiz hizmette içerik ürün geliştirmede kullanılabilir ve insanlar tarafından
        incelenebilir. Kişisel, gizli veya müvekkile ait bilgi girmeyin. Yeni sohbet açmak üyelerin önceki
        kayıtlarını silmez. Sohbeti geçmiş menüsünden silebilir, diğer kayıtlar için aşağıdaki başvuru bölümüne bakabilirsiniz.
        <a href="https://ai.google.dev/gemini-api/terms" className="underline">
          {' '}
          Google Gemini koşulları
        </a>
      </p>
      <h2 id="cerez">Çerez Aydınlatma Metni</h2>
      <p>
        Supabase oturum çerezleri (sb-…-auth-token ve parçaları) hesabınıza erişimi sürdürür. Süre oturum
        yapılandırmasına ve yenilemeye bağlıdır. Oturumu kapatmak için uygulamadaki çıkış düğmesini kullanın.
        Misafir kayıtları sekme oturumunda tutulur.
      </p>
      <p>
        Lexlieu tema ayarlarını, talep ettiğiniz taslakları ve tercih kararınızı tarayıcının yerel
        depolamasında tutar. Paylaşılan cihazlarda kalıcı kayıtlar aynı tarayıcıyı kullanan kişilerce
        görülebilir. Tarayıcıdan site verilerini silmek taslakları da kaldırabilir.
      </p>
      <p>
        İşlevsel kayıtlar yalnızca seçiminizle etkinleşir. Asistan ayarları, komut geçmişi, geri bildirimler,
        okunan veya kaydedilen haberlerin kimlikleri ve sessize alınan etiketler bu cihazda izni geri alana
        veya kayıtları silene kadar tutulabilir. Tercihiniz, tarih ve metin sürümüyle kaydedilir. Reddetmek
        girişinizi engellemez. Aşağıdaki tercihler hesap düzeyindeki işlemleri yönetmez.
      </p>
      {/* TODO(sahibi) Veri sorumlusu unvanı, adresi ve resmî başvuru kanalını doğrula. */}
      {/* TODO(sahibi) Alıcı ve ülke bazında aktarım dayanağını, kayıt türüne göre süreleri ve silme yöntemini belirle. */}
      <PrivacyLinks />
      <h2 id="gizlilik">Gizlilik Politikası</h2>
      <p>
        İşlemlerinizde yalnızca gerekli bilgileri paylaşın. Hesap verileri ile tarayıcı kayıtları ayrıdır.
        Üçüncü taraf sitelerine geçtiğinizde ilgili
        sitenin politikaları uygulanır.
      </p>
      <h2 id="basvuru">İlgili Kişi Başvurusu</h2>
      <p>
        KVKK m. 11 kapsamında verilerinizin işlenip işlenmediğini, amacını ve alıcılarını öğrenebilir,
        düzeltme, koşulları varsa silme veya yok etme ve ilgili üçüncü kişilere bildirim isteyebilirsiniz.
        Yalnızca otomatik analizle aleyhinize çıkan sonuca itiraz edebilir, hukuka aykırı işleme nedeniyle
        zararınızın giderilmesini talep edebilirsiniz.
      </p>
      <p>
        Resmî başvuru kanalı henüz doğrulanmadı.
        {process.env.PUBLIC_CONTACT_EMAIL && <> Ön iletişim için <a href={'mailto:' + process.env.PUBLIC_CONTACT_EMAIL}>{process.env.PUBLIC_CONTACT_EMAIL}</a>.</>} Kimlik belgesi veya dosya göndermeyin. Başvurunuzu ilgili
        veri sorumlusuna yazılı olarak veya Tebliğ’deki uygun kanaldan iletin. Kanundaki yanıt süresi en geç
        30 gündür.
      </p>
      <h2 id="misafir">Misafir erişimi</h2>
      <p>
        Örnek dosyalar kurgusaldır. Değişiklikler bu sekmenin oturumunda kalır. Oturum açmadan yapılan
        ziyaretlerde de barındırma hizmeti bağlantı bilgilerini işleyebilir.
      </p>
      <a href="https://www.kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkin-da-Rehber">KVKK Çerez Rehberi</a>{' '}
      · <a href="https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf">6698 sayılı Kanun</a>
    </main>
  );
}
