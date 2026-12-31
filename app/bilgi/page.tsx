import { Card } from '@/components/ui/card';
import Link from 'next/link';
import { PrivacyLinks } from '@/components/privacy-controls';
export default function Info() {
  return (
    <main
      lang="tr"
      className="mx-auto max-w-4xl px-4 pt-10 pb-64 leading-8 [overflow-wrap:anywhere] [&_h2]:scroll-mt-24 [&_h2]:mb-3 [&_h2]:text-2xl [&_p]:mb-4 [&_a]:underline"
    >
      <Link href="/">← Lexlieu</Link>
      <h1 className="my-6 font-serif text-4xl">Gizlilik ve kişisel veriler</h1>
      <p>
        21 Aralık 2026 · Bu uygulamada yalnız anonim örnekler kullanın. Gerçek müvekkil bilgisi,
        özel nitelikli veri veya meslek sırrı girmeyin.
      </p>
      <div className="z-10 mb-5 rounded-xl border bg-[var(--surface)] px-4 shadow-sm sm:sticky sm:top-0 [&_nav]:gap-x-4 [&_nav]:gap-y-1 [&_nav]:py-3">
        <PrivacyLinks />
      </div>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="beta">Beta sürümü</h2>
        <p>
          Lexlieu şu anda sınırlı sayıda kullanıcıyla denenen bir beta sürümüdür. Hatalar, kesintiler ve
          değişiklikler olabilir. Önemli kayıtlarınızın bir kopyasını ayrıca saklayın.
        </p>
        <p>
          Hesap bilgileriniz, girdiğiniz kayıtlar ve hata bildirimleriniz hizmeti çalıştırmak, hataları gidermek
          ve uygulamayı geliştirmek için işlenebilir. Bu işlem sırasında aşağıda sayılan hizmet sağlayıcılar
          kullanılır. Bu bölüm bilgilendirme amaçlıdır, onay talebi değildir.
        </p>
      </Card>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="kvkk">Kişisel verilerin işlenmesi hakkında ön bilgilendirme</h2>
        <aside className="mb-6 rounded-xl border p-4 [&_dl]:my-3 [&_dt]:font-medium [&_ul]:mb-3">
          <strong>Veri sorumlusu</strong>
          <dl>
            <dt>Adı veya unvanı</dt><dd>{'{{VERI_SORUMLUSU_ADI}}'}</dd>
            <dt>Adresi</dt><dd>{'{{VERI_SORUMLUSU_ADRESI}}'}</dd>
            <dt>E-posta</dt><dd>{'{{VERI_SORUMLUSU_EPOSTA}}'}</dd>
          </dl>
          <strong>Saklama ve silme süreleri</strong>
          <ul>
            <li>Hesap ve büro kayıtlarının saklama süresi — {'{{SAKLAMA_SURESI_KAYITLAR}}'}</li>
            <li>Yedeklerin silinme süresi — {'{{SAKLAMA_SURESI_YEDEKLER}}'}</li>
            <li>Sunucu kayıtlarının silinme süresi — {'{{SAKLAMA_SURESI_SUNUCU_KAYITLARI}}'}</li>
          </ul>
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
          UDF Editörü’nde Noblerai ile düzeltme istediğinizde seçtiğiniz bölüm, isteğiniz ve bazı işlemlerde
          çevresindeki metin Cloudflare Workers AI hizmetine iletilir. Cloudflare, bu içeriği model eğitiminde
          kullanmadığını ve işlem bitince saklamadığını belirtir. Metin yurt dışındaki sunucularda işlenebilir. Ad soyad, kimlik, iletişim ve dosya numaraları önce
          tarayıcınızda etiketle değiştirilir. Tek başına yazılmış adlar ve olay ayrıntıları gizlenmeyebilir.
          Bu metinler Lexlieu’da saklanmaz, yalnız kullanım sayısı tutulur.
        </p>
        <p>
          Noblerai kullanım onayı ve yedek model tercihi üyeler için hesapta, misafirler için bu tarayıcıda
          tutulur. Seçiminizi Noblerai’de “Veri tercihleri” üzerinden değiştirebilirsiniz. Üyelerin sohbetleri
          ve ek metinleri hesaplarına kaydedilir. Yeni PDF’lerden çıkarılan metin ve “Belgeye kaydet”
          ile oluşturulan yanıt kopyaları Appwrite’ta (Frankfurt, Almanya) saklanır. Orijinal PDF
          yalnızca o dosya için seçerseniz maskelenmeden aynı alana kaydedilir. Silinen sohbet önce çöp kutusuna
          gider ve siz kalıcı silene kadar orada saklanır. Kalıcı silindiğinde bağlı PDF de silinir. Ayrı kaydettiğiniz yanıt kopyaları korunur. Misafirlerin soruları ve yanıtları Lexlieu’da kalıcı olarak
          saklanmaz. Üyelikten sonra açık sohbetinizi kaydetmeyi seçebilirsiniz. Üç deneme hakkı tarayıcı profiline bağlıdır.
          Aynı tarayıcı profilini kullananlar bu hakkı paylaşır. Deneme sayacı için bir yıl geçerli,
          rastgele kimlik taşıyan imzalı bir çerez kullanılır. Kullanılan hak sayısı sekmeler arasında
          eşitleme için tarayıcının yerel depolamasında tutulur. Aynı ağdaki farklı tarayıcılar üç hakkı
          paylaşmaz. Ağ adresinden türetilen kod yalnızca kötüye kullanımı önlemek için saatte 60
          misafir soru isteği sınırında kullanılır. Soru,
          sohbet bağlamı ve seçilen belge metni Google’ın Gemini modeline iletilebilir. Gemini yanıt veremezse aynı içerik,
          aynı koşullarla Google’ın Gemma modeline iletilir. Yedek kullanımına izin
          verdiğinizde Google hizmetleri yanıt veremezse yalnızca son anonim metin sorusu etkinleştirilmiş Cloudflare Workers AI hizmetine gönderilebilir. Cloudflare’e belge ve sohbet geçmişi
          gönderilmez. Ücretsiz hizmette içerik ürün geliştirmede kullanılabilir ve insanlar tarafından
          incelenebilir. Kişisel, gizli veya müvekkile ait bilgi girmeyin. Yeni sohbet açmak üyelerin önceki
          kayıtlarını silmez. Sohbeti geçmiş menüsünden çöp kutusuna taşıyıp oradan kalıcı silebilir, diğer kayıtlar için aşağıdaki başvuru bölümüne bakabilirsiniz.
          <a href="https://ai.google.dev/gemini-api/terms" className="underline">
            {' '}
            Google Gemini koşulları
          </a>
        </p>
        <p>
          Noblerai’ye eklediğiniz belge ve yazdığınız soru gönderilmeden önce cihazınızda maskelenir. Kişi ve
          şirket adları, kimlik numaraları, IBAN, telefon, e-posta, adres ve dosya numaraları aranır, bulunanların
          yerine [KİŞİ-1] gibi numaralı etiketler yazılır. Maskeleme bazı bilgileri kaçırabilir veya genel bir
          ifadeyi gereksiz yere maskeleyebilir. Bu yüzden metni göndermeden önce okuyun. Etiketlerin karşılıkları
          yalnızca açık sekmenin belleğinde tutulur, Lexlieu’ya gönderilmez ve sayfa yenilendiğinde silinir.
          Gerçek bilgilerle kaydettiğiniz veya düzenlediğiniz belgeler ise bu bilgilerle saklanır.
        </p>
      </Card>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="cerez">Çerez Aydınlatma Metni</h2>
        <p>
          Supabase oturum çerezleri (sb-…-auth-token ve parçaları) hesabınıza erişimi sürdürür. Süre oturum
          yapılandırmasına ve yenilemeye bağlıdır. Oturumu kapatmak için uygulamadaki çıkış düğmesini kullanın.
          Giriş ekranında “Beni hatırla” seçeneğini kapatırsanız bu tercih lexlieu-oturum adlı çerezde en çok bir
          yıl tutulur ve oturum çerezleri tarayıcı kapanınca silinecek biçimde yazılır.
          Misafir kayıtları sekme oturumunda tutulur.
        </p>
        <p>
          Lexlieu tema ayarlarını, üzerinde çalıştığınız metinleri ve tercih kararınızı tarayıcının yerel
          depolamasında tutar. Paylaşılan cihazlarda kalıcı kayıtlar aynı tarayıcıyı kullanan kişilerce
          görülebilir. Tarayıcıdan site verilerini silmek bu metinleri de kaldırabilir.
          Büro üyelerinin UDF Editörü taslakları, son 20 sürümü, anteti, hazır paragrafları ve şablonları ayrıca
          hesapta (Supabase) saklanır, büro arkadaşları dahil başka kullanıcılara gösterilmez. Taslaklar
          “Taslaklarım”, paragraf ve şablonlar kendi pencerelerinden silinebilir.
          Üyelerin görünüm tercihleri, unvanı, hitap adı, kısa tanıtımı, durumu, kartvizit bilgileri ve eklerlerse profil ile kapak fotoğrafı da hesapta
          saklanır. Fotoğraf cihazınızda küçültülür, özgün dosya gönderilmez. Avukat ve asistanların fotoğrafını,
          unvanını, durumunu ve tanıtımını aynı bürodaki avukat ve asistanlar görür. Diğer üyelerin fotoğrafını yalnızca
          kendileri görür. Kartvizit bilgilerini ve kapağı yalnızca sahibi görür. Fotoğraflar Profil sayfasından kaldırılabilir.
        </p>
        <p>
          İşlevsel kayıtlar yalnızca seçiminizle etkinleşir. Asistan ayarları, komut geçmişi, geri bildirimler,
          okunan veya kaydedilen haberlerin kimlikleri ve sessize alınan etiketler bu cihazda izni geri alana
          veya kayıtları silene kadar tutulabilir. Tercihiniz, tarih ve metin sürümüyle kaydedilir. Reddetmek
          girişinizi engellemez. Aşağıdaki tercihler hesap düzeyindeki işlemleri yönetmez.
        </p>
      </Card>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="gizlilik">Gizlilik Politikası</h2>
        <p>
          İşlemlerinizde yalnızca gerekli bilgileri paylaşın. Hesap verileri ile tarayıcı kayıtları ayrıdır.
          Üçüncü taraf sitelerine geçtiğinizde ilgili
          sitenin politikaları uygulanır.
        </p>
      </Card>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="basvuru">İlgili Kişi Başvurusu</h2>
        <p>
          KVKK m. 11 kapsamında verilerinizin işlenip işlenmediğini, amacını ve alıcılarını öğrenebilir,
          düzeltme, koşulları varsa silme veya yok etme ve ilgili üçüncü kişilere bildirim isteyebilirsiniz.
          Yalnızca otomatik analizle aleyhinize çıkan sonuca itiraz edebilir, hukuka aykırı işleme nedeniyle
          zararınızın giderilmesini talep edebilirsiniz.
        </p>
        <p>
          Resmî başvuru kanalı — {'{{RESMI_BASVURU_KANALI}}'}. İletişim — {'{{VERI_SORUMLUSU_EPOSTA}}'}.
          Kimlik belgesi veya dosya göndermeyin. Başvurunuzu ilgili
          veri sorumlusuna yazılı olarak veya Tebliğ’deki uygun kanaldan iletin. Kanundaki yanıt süresi en geç
          30 gündür.
        </p>
      </Card>
      <Card className="mb-5 p-5 sm:p-8">
        <h2 id="misafir">Misafir erişimi</h2>
        <p>
          Örnek dosyalar kurgusaldır. Değişiklikler bu sekmenin oturumunda kalır. Oturum açmadan yapılan
          ziyaretlerde de barındırma hizmeti bağlantı bilgilerini işleyebilir.
        </p>
        <a href="https://www.kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkin-da-Rehber">KVKK Çerez Rehberi</a>{' '}
        · <a href="https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf">6698 sayılı Kanun</a>
      </Card>
    </main>
  );
}
