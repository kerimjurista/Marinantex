/* eslint-disable @next/next/no-html-link-for-pages -- Bu sayfalarda betik yoktur, bağlantılar düz HTML'dir. */
import type { CSSProperties } from 'react';
import { barLine, fullName, mailHref, type SiteContent } from '@/lib/site/content';

type Props = { content: SiteContent; style: CSSProperties; page: 'yasal-uyari' | 'gizlilik'; lawyer: string };

function Notice({ content, lawyer }: Pick<Props, 'content' | 'lawyer'>) {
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
      <p>Site, Lexlieu altyapısında barındırılır. Lexlieu hukuki hizmet vermez ve bu siteye yapılan başvurulara aracılık etmez.</p>
    </>
  );
}

function Privacy({ content, lawyer }: Pick<Props, 'content' | 'lawyer'>) {
  const mail = mailHref(content.email);
  return (
    <>
      <h1>Gizlilik</h1>
      <p>Bu sitede çerez, ziyaretçi sayacı, reklam aracı veya iletişim formu bulunmaz. Yazı tipleri de sitenin kendisinden gelir.</p>
      <h2>Bağlantı kayıtları</h2>
      <p>Sayfa açılırken IP adresiniz, ziyaret zamanı ve tarayıcı türü barındırma hizmetinin güvenlik kayıtlarına düşer. Bu kayıtlar sitenin çalışması, güvenliği ve yasal yükümlülükler için işlenir. Barındırma hizmeti yurt dışındaki sunucuları da kullanır. Yayınlar sayfasında aradığınız sözcükler sayfa adresine yazıldığı için bu kayıtlarda görünebilir.</p>
      <h2>Bize ulaşırsanız</h2>
      <p>Telefonla, e-postayla veya posta yoluyla paylaştığınız bilgileri {lawyer} veri sorumlusu olarak, talebinizi yanıtlamak için işler. İlk iletişimde kimlik numarası, sağlık bilgisi gibi hassas bilgileri göndermeyin.</p>
      <h2>Haklarınız</h2>
      <p>6698 sayılı Kişisel Verilerin Korunması Kanunu’nun 11. maddesine göre bilgilerinizin işlenip işlenmediğini öğrenebilir, düzeltilmesini veya silinmesini isteyebilirsiniz.</p>
      <p>
        Başvuru: {lawyer}
        {content.address && <>, {content.address}</>}
        {mail && <>, <a href={mail}>{content.email}</a></>}
        {!content.address && !mail && content.phone && <>, {content.phone}</>}
      </p>
    </>
  );
}

export function LegalPage({ content, style, page, lawyer }: Props) {
  return (
    <div className="ls" lang="tr" style={style}>
      <div className="ls-page">
        <header className="ls-nav"><a className="ls-brand" href="/"><span>{fullName(content)}</span></a></header>
        <main className="ls-section"><div className="ls-text">
          {page === 'gizlilik' ? <Privacy content={content} lawyer={lawyer} /> : <Notice content={content} lawyer={lawyer} />}
          <p><a href="/">Siteye dön</a></p>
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
