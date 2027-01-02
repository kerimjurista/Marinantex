import { useState, type ReactNode } from 'react';
import { modes } from '@/lib/hukuk-ai/context';

type Choice = { mode: string; name: string; desc: string; /** İşlem seçilince başlık. */ title: string; /** Kutuda ne yazılacağı. */ hint: string; sheet: ReactNode };

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <p>
    <b>{name}</b> {children}
  </p>
);

/** Örnek kâğıtlar yalnız yanıtın biçimini gösterir. Madde bilgisi sistemdeki kanun metinlerindendir (TBK m. 350, HUAK m. 18/B). */
export const choices: Choice[] = [
  {
    mode: modes[1],
    name: 'Dilekçe hazırla',
    desc: 'Mahkemeye sunulacak taslak',
    title: 'Hangi dilekçeyi hazırlayalım?',
    hint: 'Olayı ve talebinizi kısaca anlatın…',
    sheet: (
      <>
        <p className="hai-court">… SULH HUKUK MAHKEMESİ HÂKİMLİĞİNE</p>
        <Line name="DAVACI:">[AD SOYAD]</Line>
        <Line name="DAVALI:">[AD SOYAD]</Line>
        <Line name="KONU:">Gereksinim nedeniyle kiralananın tahliyesi talebidir.</Line>
        <h3>AÇIKLAMALAR</h3>
        <p>1. Davalı, davacıya ait taşınmazda kiracıdır.</p>
        <p>2. Davacının konut gereksinimi doğmuştur.</p>
        <h3>SONUÇ VE TALEP</h3>
      </>
    ),
  },
  {
    mode: modes[2],
    name: 'Sözleşme incele',
    desc: 'Riskli maddeler ve öneriler',
    title: 'Hangi sözleşmeye bakalım?',
    hint: 'Sözleşmeyi ekleyin veya metnini yapıştırın…',
    sheet: (
      <>
        <h3>Madde 6 · Kira artışı</h3>
        <blockquote>Kiraya veren, kira bedelini dilediği zaman artırabilir.</blockquote>
        <Line name="Risk">Artışın zamanı ve sınırı belli değil.</Line>
        <Line name="Öneri">Artış tarihini ve oranını açıkça yazın.</Line>
        <h3>Madde 9 · Teslim</h3>
        <Line name="Eksik">Kiralananın teslim durumu yazılmamış.</Line>
      </>
    ),
  },
  {
    mode: modes[5],
    name: 'Belge özetle',
    desc: 'Ana noktalar, tarihler, tutarlar',
    title: 'Hangi belgeyi özetleyelim?',
    hint: 'Belgeyi ekleyin veya metnini yapıştırın…',
    sheet: (
      <>
        <h3>Konu</h3>
        <p>Ödenmeyen iki aylık kira için gönderilen ihtarname.</p>
        <h3>Tarihler</h3>
        <Line name="01.03.2027">İhtarın düzenlendiği gün</Line>
        <h3>Tutarlar</h3>
        <Line name="48.000 TL">İki aylık kira bedeli</Line>
        <h3>Belgede olmayan</h3>
        <p>Tebliğ tarihi</p>
      </>
    ),
  },
  {
    mode: modes[4],
    name: 'Mevzuat incele',
    desc: 'İlgili madde, kendi metniyle',
    title: 'Hangi maddeye bakalım?',
    hint: 'Konuyu veya maddeyi yazın. Örnek: TBK 347',
    sheet: (
      <>
        <h3>TBK m. 350 · Gereksinim</h3>
        <blockquote>
          Kiralananı kendisi, eşi, altsoyu, üstsoyu veya kanun gereği bakmakla yükümlü olduğu diğer kişiler için konut ya da işyeri gereksinimi sebebiyle kullanma
          zorunluluğu varsa
        </blockquote>
        <h3>Ne anlama gelir?</h3>
        <p>Kiraya veren, gereksinimini göstererek tahliye davası açabilir.</p>
      </>
    ),
  },
  {
    mode: modes[7],
    name: 'Riskleri değerlendir',
    desc: 'Dosyanın zayıf yanları',
    title: 'Hangi olayı değerlendirelim?',
    hint: 'Olayı anlatın, riskleri sıralayalım…',
    sheet: (
      <>
        <h3>Arabuluculuk tutanağı yok</h3>
        <p>Kira davasında dava şartıdır (HUAK m. 18/B). Önce başvurun.</p>
        <h3>Ödeme belgesi yok</h3>
        <p>Kira elden ödenmiş. Mesaj ve tanık araştırın.</p>
        <h3>Tebliğ tarihi belirsiz</h3>
        <p>Süre hesabı için tebliğ belgesini isteyin.</p>
      </>
    ),
  },
  {
    mode: modes[6],
    name: 'Metin düzenle',
    desc: 'Hukuk diliyle yeniden yazım',
    title: 'Hangi metni düzeltelim?',
    hint: 'Düzeltilecek metni yapıştırın…',
    sheet: (
      <>
        <h3>Sizin metniniz</h3>
        <p>
          <del>Kiracı parayı vermedi, çıksın istiyoruz.</del>
        </p>
        <h3>Düzenlenmiş hâli</h3>
        <p>Davalı kiracı, kira bedelini ödememiştir. Kiralananın tahliyesine karar verilmesini talep ederiz.</p>
      </>
    ),
  },
  {
    mode: modes[3],
    name: 'İçtihat araştır',
    desc: 'Karar aramada kullanılacak sözler',
    title: 'Hangi konuda karar arayalım?',
    hint: 'Konuyu yazın, arama terimlerini önerelim…',
    sheet: (
      <>
        <h3>Arama terimleri</h3>
        <p>gereksinim nedeniyle tahliye</p>
        <p>gereksinimin gerçek ve samimi olması</p>
        <p>yeni malikin gereksinimi</p>
        <h3>Sonraki adım</h3>
        <p>Terimleri Kaynak / İçtihat Arama’da tek dokunuşla açın.</p>
      </>
    ),
  },
];

const question = {
  name: 'Soru sor',
  sheet: (
    <>
      <h3>Kısa cevap</h3>
      <p>Gereksinim nedeniyle tahliye davası, belirli süreli sözleşmede sürenin sonundan başlayarak bir ay içinde açılır.</p>
      <h3>Dayanak</h3>
      <p>TBK m. 350</p>
      <h3>Sonraki adım</h3>
      <p>Davadan önce arabulucuya başvurun (HUAK m. 18/B).</p>
    </>
  ),
};

/** Açılış: solda işlem fihristi, sağda seçilen işlemin ne vereceğini gösteren örnek kâğıt. Soru kutusu altta ayrı durur. */
export function Start({ mode, disabled, plain, pick }: { mode: string; disabled: boolean; plain: boolean; pick: (mode: string) => void }) {
  const [peek, setPeek] = useState('');
  const chosen = choices.find((item) => item.mode === mode);
  const shown = choices.find((item) => item.mode === peek) ?? chosen ?? question;
  return (
    <div className="hai-hero" data-plain={plain || undefined}>
      <div className="hai-lead">
        <h2>{chosen?.title ?? 'Bugün neyi inceleyelim?'}</h2>
        <p>{chosen ? 'Aşağıdaki kutuya yazın. Soruya dönmek için işlemi yeniden seçin.' : 'Sorunuzu aşağıya yazın veya bir işlem seçin.'}</p>
      </div>
      {!plain && (
        <>
          <ul className="hai-index" aria-label="İşlemler" onMouseLeave={() => setPeek('')}>
            {choices.map((item) => (
              <li key={item.mode}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={mode === item.mode}
                  onMouseEnter={() => setPeek(item.mode)}
                  onFocus={() => setPeek(item.mode)}
                  onBlur={() => setPeek('')}
                  onClick={() => pick(mode === item.mode ? modes[0] : item.mode)}
                >
                  <span>{item.name}</span>
                  <small>{item.desc}</small>
                </button>
              </li>
            ))}
          </ul>
          <figure className="hai-sample">
            <div key={shown.name} className="hai-leaf">{shown.sheet}</div>
            <figcaption>{shown === question ? 'Örnek yanıt' : 'Örnek sonuç: ' + shown.name}</figcaption>
          </figure>
        </>
      )}
    </div>
  );
}
