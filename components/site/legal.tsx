/* eslint-disable @next/next/no-html-link-for-pages -- Bu sayfalarda betik yoktur, bağlantılar düz HTML'dir. */
import type { CSSProperties } from 'react';
import { barLine, fullName, mailHref, type SiteContent } from '@/lib/site/content';
import { sitePage, words } from '@/lib/site/words';
import { LangLink } from './parts';

type Props = { content: SiteContent; style: CSSProperties; page: 'legal' | 'privacy'; lawyer: string; alternate?: string };
type Text = Pick<Props, 'content' | 'lawyer'>;

function Notice({ content, lawyer }: Text) {
  return (
    <>
      <h1>Yasal uyarı</h1>
      <p>Bu site {lawyer} tarafından{content.kind === 'buro' ? `, ${content.name} adına` : ''} bilgilendirme amacıyla hazırlanmıştır. İçerikten kendisi sorumludur.</p>
      <h2>Hukuki görüş değildir</h2>
      <p>Buradaki bilgiler geneldir, somut bir olay için hukuki görüş veya tavsiye yerine geçmez.</p>
      <h2>Avukatlık ilişkisi kurulmaz</h2>
      <p>Siteyi ziyaret etmek, telefon açmak veya e-posta göndermek tek başına avukat ile müvekkil ilişkisi kurmaz. Süreye bağlı bir işiniz varsa ulaştığınızdan emin olun.</p>
      <h2>Reklam ve iş alma amacı yoktur</h2>
      <p>Site reklam veya iş alma amacı taşımaz, yalnız avukatı tanıtan bilgileri verir.</p>
      <h2>Barındırma</h2>
      <p>Site, Lexlieu altyapısında barındırılır. Lexlieu hukuki hizmet vermez ve bu siteye yapılan başvurulara aracılık etmez. Hukuka aykırı bulduğunuz içeriği <a href={sitePage('report', 'tr')}>Lexlieu’ye bildirebilirsiniz</a>.</p>
    </>
  );
}

function NoticeEn({ content, lawyer }: Text) {
  return (
    <>
      <h1>Legal notice</h1>
      <p>This site was prepared by {lawyer}{content.kind === 'buro' ? ` on behalf of ${content.name}` : ''} for information purposes. They are responsible for its content.</p>
      <h2>Not legal advice</h2>
      <p>The information here is general. It does not replace legal advice on a specific matter.</p>
      <h2>No attorney and client relationship</h2>
      <p>Visiting this site, calling or sending an email does not by itself create an attorney and client relationship. If your matter has a deadline, make sure that you have reached the attorney.</p>
      <h2>Not advertising</h2>
      <p>This site is not advertising and does not solicit work. It only gives information about the attorney.</p>
      <h2>Hosting</h2>
      <p>The site is hosted by Lexlieu. Lexlieu does not provide legal services and does not act as an intermediary for enquiries made through this site. You can <a href={sitePage('report', 'en')}>report unlawful content to Lexlieu</a>.</p>
    </>
  );
}

const Reach = ({ content, lawyer }: Text) => {
  const mail = mailHref(content.email);
  return (
    <>
      {lawyer}
      {content.address && <>, {content.address}</>}
      {mail && <>, <a href={mail}>{content.email}</a></>}
      {!content.address && !mail && content.phone && <>, {content.phone}</>}
    </>
  );
};

function Privacy({ content, lawyer }: Text) {
  return (
    <>
      <h1>Gizlilik</h1>
      <p>Bu sitede çerez, ziyaretçi sayacı veya reklam aracı bulunmaz. Yazı tipleri de sitenin kendisinden gelir.</p>
      <h2>Bağlantı kayıtları</h2>
      <p>Sayfa açılırken IP adresiniz, ziyaret zamanı ve tarayıcı türü barındırma hizmetinin güvenlik kayıtlarına düşer. Bu kayıtlar sitenin çalışması, güvenliği ve yasal yükümlülükler için işlenir. Barındırma hizmeti yurt dışındaki sunucuları da kullanır. Yayınlar sayfasında aradığınız sözcükler sayfa adresine yazıldığı için bu kayıtlarda görünebilir.</p>
      {content.newsletter && (
        <>
          <h2>E-bülten</h2>
          <p>Abone olursanız e-posta adresiniz, abonelik ve onay zamanınız yalnız bülten göndermek ve onayınızı kanıtlamak için saklanır. Abonelik, e-postanıza gelen bağlantıyı onaylayınca başlar. Her bültendeki bağlantıyla istediğiniz an çıkabilirsiniz. Onaylanmayan istek yedi gün sonra silinir. Çıktığınızda bülten gönderimi durur, onay kaydınız kanıt olarak üç yıl daha saklanır ve sonra silinir.</p>
          <p>E-postalar yurt dışında sunucusu olan bir gönderim hizmetiyle iletilir. Bültenlerde açılma veya tıklama izlenmez.</p>
        </>
      )}
      {content.form && (
        <>
          <h2>İletişim formu</h2>
          <p>Formda yazdığınız ad, iletişim bilgisi ve mesaj {lawyer} tarafından, size dönmek için işlenir. Mesajı yalnız avukat okur. Kayıt, barındırma hizmeti veren Lexlieu’nün yurt dışındaki sunucularında tutulur ve en geç bir yıl sonra silinir. Açık rızanızı geri alıp silinmesini istediğinizde aşağıdaki iletişim bilgilerinden avukata başvurun.</p>
        </>
      )}
      {(content.whatsapp || content.address) && (
        <>
          <h2>Dış bağlantılar</h2>
          <p>{[content.whatsapp && 'WhatsApp', content.address && 'harita'].filter(Boolean).join(' ve ')} bağlantısına tıkladığınızda o hizmetin kendi gizlilik kuralları geçerli olur. Tıklamadığınız sürece bu hizmetlere bilginiz gitmez.</p>
        </>
      )}
      <h2>İçerik bildirimi</h2>
      <p>“İçeriği bildir” formundaki açıklamanız ve yazarsanız e-posta adresiniz Lexlieu’ye gider, yalnız bildirimi incelemek için kullanılır. İnceleme bittikten bir yıl sonra silinir.</p>
      <h2>Bize ulaşırsanız</h2>
      <p>Telefonla, e-postayla veya posta yoluyla paylaştığınız bilgileri {lawyer} veri sorumlusu olarak, talebinizi yanıtlamak için işler. İlk iletişimde kimlik numarası, sağlık bilgisi gibi hassas bilgileri göndermeyin.</p>
      <h2>Haklarınız</h2>
      <p>6698 sayılı Kişisel Verilerin Korunması Kanunu’nun 11. maddesine göre bilgilerinizin işlenip işlenmediğini öğrenebilir, düzeltilmesini veya silinmesini isteyebilirsiniz.</p>
      <p>Başvuru: <Reach content={content} lawyer={lawyer} /></p>
    </>
  );
}

function PrivacyEn({ content, lawyer }: Text) {
  return (
    <>
      <h1>Privacy</h1>
      <p>This site has no cookies, visitor counters or advertising tools. Its fonts are served from the site itself.</p>
      <h2>Connection records</h2>
      <p>When a page opens, your IP address, the time of the visit and your browser type are written to the security logs of the hosting service. These logs are processed for the operation and security of the site and for legal obligations. The hosting service also uses servers outside Türkiye. Words that you search for on the publications page are part of the page address, so they can appear in these logs.</p>
      {content.newsletter && (
        <>
          <h2>Newsletter</h2>
          <p>If you subscribe, your email address and the times of your request and confirmation are kept only to send the newsletter and to prove your consent. The subscription starts when you confirm the link sent to your email. You can leave at any time with the link in every newsletter. A request that is not confirmed is deleted after seven days. When you leave, sending stops. The record of your consent is kept as proof for three more years and is then deleted.</p>
          <p>Emails are delivered by a sending service that has servers outside Türkiye. Opens and clicks are not tracked.</p>
        </>
      )}
      {content.form && (
        <>
          <h2>Contact form</h2>
          <p>{lawyer} processes the name, contact details and message that you write in the form in order to reply to you. Only the attorney reads the message. The record is kept on the servers of the hosting provider, Lexlieu, outside Türkiye and is deleted after one year at the latest. To withdraw your consent and have the record deleted, contact the attorney with the details below.</p>
        </>
      )}
      {(content.whatsapp || content.address) && (
        <>
          <h2>External links</h2>
          <p>When you click the {[content.whatsapp && 'WhatsApp', content.address && 'map'].filter(Boolean).join(' or ')} link, the privacy rules of that service apply. No information about you goes to these services unless you click.</p>
        </>
      )}
      <h2>Content reports</h2>
      <p>Your description in the “Report content” form, and your email address if you give it, go to Lexlieu and are used only to review the report. They are deleted one year after the review ends.</p>
      <h2>If you contact us</h2>
      <p>{lawyer}, as data controller, processes the information that you share by phone, email or post in order to answer your request. Do not send sensitive information such as identity numbers or health details in your first message.</p>
      <h2>Your rights</h2>
      <p>Under article 11 of the Turkish Personal Data Protection Law No. 6698 you can ask whether your data is processed and request its correction or deletion.</p>
      <p>Requests: <Reach content={content} lawyer={lawyer} /></p>
    </>
  );
}

export function LegalPage({ content, style, page, lawyer, alternate }: Props) {
  const { lang } = content;
  const Body = page === 'privacy' ? (lang === 'en' ? PrivacyEn : Privacy) : lang === 'en' ? NoticeEn : Notice;
  return (
    <div className="ls" lang={lang} style={style}>
      <LangLink content={content} href={alternate} />
      <div className="ls-page">
        <header className="ls-nav"><a className="ls-brand" href={sitePage('home', lang)}><span lang="tr">{fullName(content)}</span></a></header>
        <main className="ls-section"><div className="ls-text">
          <Body content={content} lawyer={lawyer} />
          <p><a href={sitePage('home', lang)}>{words(lang).back}</a></p>
        </div></main>
        <footer className="ls-foot">{[fullName(content), barLine(content)].filter(Boolean).join(', ')}</footer>
      </div>
    </div>
  );
}

export function MissingSite({ style, home }: { style: CSSProperties; home: boolean }) {
  return (
    <div className="ls" lang="tr" style={style}>
      <main className="ls-page ls-section"><div className="ls-text">
        <h1>{home ? 'Bu sayfa bulunamadı' : 'Bu adreste bir site yok'}</h1>
        {home ? <p><a href="/">Sitenin girişine dön</a></p> : <p>Adresi kontrol edin.</p>}
      </div></main>
    </div>
  );
}
