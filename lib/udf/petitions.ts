import type { JSONContent } from '@tiptap/react';

/**
 * Hazır dilekçeler. Metinler bu uygulama için yazıldı, başka siteden alınmadı. Anılan maddeler ve süreler
 * 23.12.2026'da mevzuat.adalet.gov.tr'deki güncel kanun metinleriyle karşılaştırıldı.
 */
export const PETITION_CATEGORIES = ['Genel', 'Aile ve miras', 'Kira ve taşınmaz', 'İş', 'Tüketici', 'İcra', 'Ceza', 'İdare', 'İhtarname'] as const;
export type PetitionCategory = (typeof PETITION_CATEGORIES)[number];
export type Petition = {
  id: string;
  category: PetitionCategory;
  name: string;
  /** Süre ve ön şart hatırlatması. Ekranda gösterilir, belgeye yazılmaz. */
  note: string;
  content: JSONContent;
};

type Row = [label: string, value: string];
type Text = {
  /** Sayfanın üstündeki makam. */
  to: string;
  rows: Row[];
  intro?: string;
  facts: string[];
  law?: string;
  evidence?: string;
  /** Birden çok istek numaralı yazılır. */
  asks: string[];
  closing?: string;
  annexes?: string[];
  signer?: string;
};

function paragraph(text: string, align: 'center' | 'right' | 'justify' = 'justify', bold = false): JSONContent {
  return {
    type: 'paragraph',
    attrs: { textAlign: align },
    ...(text ? { content: [{ type: 'text', text, ...(bold ? { marks: [{ type: 'bold' }] } : {}) }] } : {}),
  };
}
/** Etiket kalın yazılır; değerler ve taşan satırlar aynı hizada başlar. */
const row = ([label, value]: Row): JSONContent => ({
  type: 'paragraph',
  attrs: { textAlign: 'left', marginLeft: '200px', textIndent: '-200px', tabStops: '150.0:0:0' },
  content: [
    { type: 'text', text: label, marks: [{ type: 'bold' }] },
    { type: 'text', text: `\t: ${value}` },
  ],
});
const numbered = (items: string[]): JSONContent => ({
  type: 'orderedList',
  attrs: { start: 1 },
  content: items.map((text) => ({ type: 'listItem', content: [paragraph(text)] })),
});
/** İlk satır cümlenin devamıdır, sonrakiler ayrı paragraf olur. */
const lines = (text: string) => text.split('\n').map((line) => paragraph(line));
const heading = (text: string) => paragraph(text, 'justify', true);
const blank = () => paragraph('');

export function buildPetition({ to, rows, intro, facts, law, evidence, asks, closing = 'karar verilmesini vekâleten arz ve talep ederiz.', annexes = [], signer = 'Av. {{avukat}}' }: Text): JSONContent {
  return {
    type: 'doc',
    content: [
      ...to.split('\n').map((line) => paragraph(line, 'center', true)),
      blank(),
      ...rows.map(row),
      blank(),
      heading('AÇIKLAMALAR'),
      ...(intro ? [paragraph(intro)] : []),
      numbered(facts),
      blank(),
      ...(law ? [row(['HUKUKİ NEDENLER', law])] : []),
      ...(evidence ? [row(['DELİLLER', evidence])] : []),
      ...(law || evidence ? [blank()] : []),
      heading('SONUÇ VE İSTEM'),
      ...(asks.length === 1
        ? lines(`Yukarıda açıklanan nedenlerle ${asks[0]} ${closing}`)
        : [paragraph('Yukarıda açıklanan nedenlerle;'), numbered(asks), ...lines(closing.charAt(0).toLocaleUpperCase('tr-TR') + closing.slice(1))]),
      blank(),
      paragraph('{{tarih}}', 'right'),
      paragraph(signer, 'right'),
      ...(annexes.length ? [blank(), heading('EKLER'), numbered(annexes)] : []),
    ],
  };
}

const LAWYER: Row = ['VEKİLİ', 'Av. {{avukat}}, {{avukat adresi}}'];
const CASE_NO: Row = ['ESAS NO', '{{esas no}}'];
// Temyiz edilen karar istinaf dairesinindir; dosyadaki ilk derece esas numarası buraya yazılmaz.
const APPEAL_NO: Row = ['ESAS NO', '{{istinaf esas no}}'];
const claimant = (label = 'DAVACI'): Row[] => [[label, '{{müvekkil}} (T.C. Kimlik No: {{müvekkil kimlik no}}), {{müvekkil adresi}}'], LAWYER];
const opponent = (label = 'DAVALI'): Row => [label, '{{karşı taraf}}, {{karşı taraf adresi}}'];
const POWER = 'Vekâletname';
const COSTS = 'Yargılama giderleri ile vekâlet ücretinin karşı tarafa yükletilmesine,';
const MEDIATION = 'Arabuluculuk son tutanağının aslı veya onaylı örneği';
const mediation = 'Dava şartı arabuluculuk süreci {{son tutanak tarihi}} tarihli son tutanakla anlaşma sağlanamadan sona ermiştir.';

const NOTICE =
  'vekâleten ihtar ederiz.\nSayın Noter, üç nüsha olan bu ihtarnamenin bir nüshasının muhataba tebliğini, bir nüshasının dairenizde saklanmasını, tebliğ şerhli bir nüshasının tarafımıza verilmesini rica ederiz.';

const petition = (category: PetitionCategory, id: string, name: string, note: string, text: Text): Petition => ({ id, category, name, note, content: buildPetition(text) });

export const PETITIONS: Petition[] = [
  petition('Genel', 'dava', 'Dava dilekçesi', 'Zorunlu unsurlar HMK m. 119’dadır. Her vakıanın yanına delilini yazın. Davanız için arabuluculuk şartı olup olmadığını kontrol edin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', '{{konu}}'], ['DAVA DEĞERİ', '{{dava değeri}} TL']],
    facts: ['{{birinci vakıa}} (Delil: {{delil}})', '{{ikinci vakıa}} (Delil: {{delil}})'],
    law: '{{ilgili mevzuat}}',
    evidence: '{{deliller}}',
    asks: ['Davanın kabulüne,', '{{talep sonucu}}', COSTS],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Genel', 'cevap', 'Cevap dilekçesi', 'Süre, dava dilekçesinin tebliğinden itibaren iki haftadır (HMK m. 127). İlk itirazlar bu dilekçede ileri sürülür.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ...claimant('CEVAP VEREN DAVALI'), opponent('DAVACI'), ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Davaya karşı cevaplarımızın sunulmasıdır.']],
    facts: ['Usule ilişkin itirazlarımız: {{yetki, görev, zamanaşımı ve diğer itirazlar}}', 'Davacının {{davacının iddiası}} yönündeki iddiası doğru değildir. {{savunma ve delili}}', '{{diğer savunma vakıası ve delili}}'],
    law: '6100 sayılı HMK m. 126 ve devamı, {{ilgili mevzuat}}',
    evidence: '{{deliller}}',
    asks: ['Usule ilişkin itirazlarımızın kabulüne,', 'Haksız davanın reddine,', COSTS],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Genel', 'cevaba-cevap', 'Cevaba cevap dilekçesi', 'Süre, cevap dilekçesinin tebliğinden itibaren iki haftadır (HMK m. 136).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['DAVACI', '{{müvekkil}}'], LAWYER, ['DAVALI', '{{karşı taraf}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Davalının cevap dilekçesine karşı cevaplarımızdır.']],
    facts: ['Davalı, cevap dilekçesinde {{davalının savunması}} savunmasında bulunmuştur. Bu savunma yerinde değildir. {{gerekçe ve delil}}', 'Dava dilekçemizdeki açıklamalarımızı tekrar ederiz. {{ek açıklama}}'],
    law: '6100 sayılı HMK m. 136, {{ilgili mevzuat}}',
    evidence: '{{deliller}}',
    asks: ['davalının savunmalarının reddi ile davamızın kabulüne'],
  }),
  petition('Genel', 'ikinci-cevap', 'İkinci cevap dilekçesi', 'Süre, cevaba cevap dilekçesinin tebliğinden itibaren iki haftadır (HMK m. 136).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['DAVALI', '{{müvekkil}}'], LAWYER, ['DAVACI', '{{karşı taraf}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'İkinci cevaplarımızın sunulmasıdır.']],
    facts: ['Davacı, cevaba cevap dilekçesinde {{davacının açıklaması}} demiştir. Bu açıklamayı kabul etmiyoruz. {{gerekçe ve delil}}', 'Cevap dilekçemizdeki savunmalarımızı tekrar ederiz. {{ek açıklama}}'],
    law: '6100 sayılı HMK m. 136, {{ilgili mevzuat}}',
    evidence: '{{deliller}}',
    asks: ['haksız davanın reddine'],
  }),
  petition('Genel', 'beyan', 'Beyan dilekçesi', 'Mahkeme kesin süre verdiyse bu süreyi ara kararından kontrol edin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['BEYANDA BULUNAN', '{{müvekkil}}'], LAWYER, ['KONU', '{{konu}}']],
    facts: ['{{birinci açıklama}}', '{{ikinci açıklama}}'],
    asks: ['beyanlarımızın dikkate alınmasına'],
  }),
  petition('Genel', 'mazeret', 'Mazeret dilekçesi', 'Mazeretin belgesini ekleyin ve dilekçeyi duruşmadan önce gönderin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['MAZERET SUNAN', 'Av. {{avukat}}'], ['KONU', '{{duruşma tarihi}} tarihli duruşmaya ilişkin mazeretimizin sunulmasıdır.']],
    facts: ['{{duruşma tarihi}} günü saat {{duruşma saati}} için belirlenen duruşmaya {{mazeret nedeni}} nedeniyle katılamayacağım.', 'Mazeretime ilişkin belge ektedir.'],
    asks: ['mazeretimin kabulüne, duruşmanın başka bir güne bırakılmasına ve yeni duruşma gününün bildirilmesine'],
    closing: 'karar verilmesini arz ve talep ederim.',
    annexes: ['{{mazeret belgesi}}'],
  }),
  petition('Genel', 'sure-uzatim', 'Cevap süresinin uzatılması talebi', 'İki haftalık cevap süresi içinde istenir. Bir kez ve en çok bir ay verilebilir (HMK m. 127).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['DAVALI', '{{müvekkil}}'], LAWYER, ['DAVACI', '{{karşı taraf}}'], ['KONU', 'Cevap süresinin uzatılması talebidir.']],
    facts: ['Dava dilekçesi müvekkile {{tebliğ tarihi}} tarihinde tebliğ edilmiştir. Talebimiz yasal cevap süresi içindedir.', 'Cevap dilekçesinin bu sürede hazırlanması {{gerekçe}} nedeniyle çok zordur.'],
    law: '6100 sayılı HMK m. 127',
    asks: ['cevap süresinin bitiminden başlamak üzere bir ay ek süre verilmesine'],
    annexes: [POWER],
  }),
  petition('Genel', 'delil-listesi', 'Delil listesi', 'Hangi delilin hangi vakıa için gösterildiği açıkça yazılmalıdır (HMK m. 194).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['DELİL SUNAN', '{{müvekkil}}'], LAWYER, ['KARŞI TARAF', '{{karşı taraf}}'], ['KONU', 'Delillerimizin sunulmasıdır.']],
    facts: ['{{vakıa}} vakıasının ispatı için: {{delil}}', '{{vakıa}} vakıasının ispatı için: {{delil}}', 'Başka yerden getirtilecek belgeler: {{kurum ve belge bilgisi}}'],
    law: '6100 sayılı HMK m. 194 ve ilgili maddeler',
    asks: ['delillerimizin kabulü ile başka yerden getirtilecek belgeler için ilgili yerlere yazı yazılmasına'],
    annexes: ['{{delil}}'],
  }),
  petition('Genel', 'tanik-listesi', 'Tanık listesi', 'Listede olmayan kişi tanık olarak dinlenemez ve ikinci liste verilemez (HMK m. 240).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['TANIK GÖSTEREN', '{{müvekkil}}'], LAWYER, ['KARŞI TARAF', '{{karşı taraf}}'], ['KONU', 'Tanık listemizin sunulmasıdır.']],
    intro: 'Aşağıdaki tanıkların karşılarında yazılı vakıalar hakkında dinlenmesini istiyoruz.',
    facts: ['{{tanık adı soyadı}}, {{tanık adresi}}. Dinleneceği vakıa: {{vakıa}}', '{{tanık adı soyadı}}, {{tanık adresi}}. Dinleneceği vakıa: {{vakıa}}'],
    law: '6100 sayılı HMK m. 240 ve devamı',
    asks: ['tanıklarımızın davetiye ile çağrılarak dinlenmesine'],
  }),
  petition('Genel', 'bilirkisi-itiraz', 'Bilirkişi raporuna itiraz', 'Süre, raporun tebliğinden itibaren iki haftadır. Çok zor hâllerde iki haftayı geçmeyen ek süre istenebilir (HMK m. 281).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['İTİRAZ EDEN', '{{müvekkil}}'], LAWYER, ['KARŞI TARAF', '{{karşı taraf}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', '{{rapor tarihi}} tarihli bilirkişi raporuna itirazlarımızdır.']],
    facts: ['Raporda eksik bırakılan husus: {{eksik husus}}', 'Raporda belirsiz veya çelişkili olan husus: {{belirsiz husus}}', 'Raporun {{sayfa veya bölüm}} bölümündeki değerlendirme dosyadaki {{delil}} ile çelişmektedir.'],
    law: '6100 sayılı HMK m. 281',
    asks: ['İtirazlarımızın kabulüne,', 'Eksik ve belirsiz hususlar için ek rapor alınmasına, bu mümkün olmazsa yeni bilirkişi atanmasına,'],
  }),
  petition('Genel', 'islah', 'Islah dilekçesi', 'Tahkikat bitene kadar yapılabilir (HMK m. 177). Artırılan miktarın harcını yatırın.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['ISLAH EDEN DAVACI', '{{müvekkil}}'], LAWYER, ['DAVALI', '{{karşı taraf}}'], ['KONU', 'Davanın kısmen ıslahıdır.'], ['ARTIRILAN DEĞER', '{{artırılan miktar}} TL']],
    facts: ['Davamızda fazlaya ilişkin haklarımız saklı tutularak {{ilk talep miktarı}} TL istenmiştir.', '{{rapor tarihi}} tarihli bilirkişi raporunda alacağın {{hesaplanan miktar}} TL olduğu belirlenmiştir.', 'Talebimizi {{artırılan miktar}} TL artırarak toplam {{yeni toplam}} TL’ye yükseltiyoruz. Eksik harç yatırılmıştır.'],
    law: '6100 sayılı HMK m. 176 ve devamı',
    asks: ['Islah talebimizin kabulüne,', 'Toplam {{yeni toplam}} TL’nin {{faiz başlangıcı}} tarihinden itibaren işleyecek {{faiz türü}} faiziyle davalıdan alınmasına,', COSTS],
    annexes: ['Harç makbuzu'],
  }),
  petition('Genel', 'ihtiyati-tedbir', 'İhtiyati tedbir talebi', 'Dava öncesi tedbirde, uygulanmasının istendiği tarihten itibaren iki hafta içinde dava açılmalıdır (HMK m. 397).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [...claimant('TEDBİR İSTEYEN'), opponent('KARŞI TARAF'), ['KONU', '{{tedbir konusu}} hakkında ihtiyati tedbir kararı verilmesi talebidir.']],
    facts: ['{{uyuşmazlığın özeti}}', 'Tedbir sebebi: {{gecikmede sakınca veya hakkın elde edilmesindeki zorluk}}', 'Haklılığımızı yaklaşık olarak gösteren deliller: {{deliller}}'],
    law: '6100 sayılı HMK m. 389 ve devamı',
    evidence: '{{deliller}}',
    asks: ['Karşı taraf dinlenmeden {{istenen tedbir}} yönünde ihtiyati tedbir kararı verilmesine,', 'Teminat alınmamasına, aksi hâlde uygun bir teminat belirlenmesine,'],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Genel', 'delil-tespiti', 'Delil tespiti talebi', 'Tespit istenen vakıa, sorular ve kaybolma kuşkusu dilekçede yazılmalıdır (HMK m. 402).', {
    to: '{{yer}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant('TESPİT İSTEYEN'), opponent('KARŞI TARAF'), ['KONU', '{{tespit konusu}} hakkında delil tespiti talebidir.']],
    facts: ['{{olayın özeti}}', 'Tespiti istenen vakıa: {{vakıa}}', 'Bilirkişiye sorulmasını istediğimiz hususlar: {{sorular}}', 'Delil hemen tespit edilmezse {{kaybolma veya zorlaşma nedeni}} nedeniyle kaybolabilir.'],
    law: '6100 sayılı HMK m. 400 ve devamı',
    evidence: 'Keşif, bilirkişi incelemesi, {{diğer deliller}}',
    asks: ['{{tespit yeri}} adresinde keşif ve bilirkişi incelemesi yapılarak delillerin tespitine'],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Genel', 'istinaf', 'İstinaf dilekçesi (hukuk)', 'Süre, gerekçeli kararın tebliğinden itibaren iki haftadır (HMK m. 345). Kararın kesinlik sınırının üstünde olduğunu kontrol edin.', {
    to: '{{bölge adliye mahkemesi}} BÖLGE ADLİYE MAHKEMESİ İLGİLİ HUKUK DAİRESİNE\nSunulmak üzere {{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['KARAR NO', '{{karar no}}'], ...claimant('İSTİNAF EDEN'), opponent('KARŞI TARAF'), ['KARAR TARİHİ', '{{karar tarihi}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', '{{mahkeme}} Mahkemesinin yukarıda yazılı kararının istinaf incelemesiyle kaldırılması talebidir.']],
    facts: ['Kararın özeti: {{karar özeti}}', 'Usule ilişkin istinaf sebeplerimiz: {{usul sebepleri}}', 'Esasa ilişkin istinaf sebeplerimiz: {{esas sebepleri}}', 'Delillerin değerlendirilmesindeki hata: {{delil hatası}}'],
    law: '6100 sayılı HMK m. 341 ve devamı, {{ilgili mevzuat}}',
    asks: ['İstinaf başvurumuzun kabulüne ve ilk derece mahkemesi kararının kaldırılmasına,', '{{davanın kabulü veya reddi}} yönünde yeniden karar verilmesine,', COSTS],
    annexes: [POWER, 'Harç makbuzu'],
  }),
  petition('Genel', 'temyiz', 'Temyiz dilekçesi (hukuk)', 'Süre, bölge adliye mahkemesi kararının tebliğinden itibaren iki haftadır (HMK m. 361). Kararın temyiz edilebilir olduğunu kontrol edin.', {
    to: 'YARGITAY İLGİLİ HUKUK DAİRESİNE\nSunulmak üzere {{bölge adliye mahkemesi ve daire}} HUKUK DAİRESİNE',
    rows: [APPEAL_NO, ['KARAR NO', '{{karar no}}'], ...claimant('TEMYİZ EDEN'), opponent('KARŞI TARAF'), ['KARAR TARİHİ', '{{karar tarihi}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Yukarıda yazılı kararın temyizen bozulması talebidir.']],
    facts: ['Kararın özeti: {{karar özeti}}', 'Hukukun yanlış uygulanmasına ilişkin sebeplerimiz: {{temyiz sebepleri}}', 'Usul hükümlerine aykırılık: {{usul sebepleri}}'],
    law: '6100 sayılı HMK m. 361 ve devamı, {{ilgili mevzuat}}',
    asks: ['Temyiz başvurumuzun kabulüne ve kararın bozulmasına,', COSTS],
    annexes: [POWER, 'Harç makbuzu'],
  }),
  petition('Genel', 'eski-hale-getirme', 'Eski hâle getirme talebi', 'Engelin kalkmasından itibaren iki hafta içinde istenir (HMK m. 96).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['TALEP EDEN', '{{müvekkil}}'], LAWYER, ['KARŞI TARAF', '{{karşı taraf}}'], ['KONU', 'Eski hâle getirme talebidir.']],
    facts: ['{{kaçırılan işlem}} için süre {{sürenin bittiği tarih}} tarihinde dolmuştur.', 'İşlem, elimizde olmayan {{engel}} nedeniyle süresinde yapılamamıştır.', 'Engel {{engelin kalktığı tarih}} tarihinde ortadan kalkmıştır. Talebimiz süresindedir.', 'Süresinde yapılamayan işlem bu dilekçeyle birlikte yapılmaktadır: {{yapılan işlem}}'],
    law: '6100 sayılı HMK m. 95 ve devamı',
    evidence: '{{engeli gösteren belgeler}}',
    asks: ['eski hâle getirme talebimizin kabulüne ve işlemin süresinde yapılmış sayılmasına'],
    annexes: ['{{engeli gösteren belge}}'],
  }),
  petition('Genel', 'feragat', 'Davadan feragat', 'Feragat kesin hüküm gibi sonuç doğurur (HMK m. 311). Vekâletnamede feragat yetkisi bulunmalıdır.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['DAVACI', '{{müvekkil}}'], LAWYER, ['DAVALI', '{{karşı taraf}}'], ['KONU', 'Davadan feragat beyanımızdır.']],
    facts: ['Vekâletnamemizdeki özel yetkiye dayanarak davamızdan kayıtsız ve şartsız feragat ediyoruz.', 'Yargılama gideri ve vekâlet ücreti hakkında: {{tarafların beyanı}}'],
    law: '6100 sayılı HMK m. 307 ve devamı',
    asks: ['davanın feragat nedeniyle reddine'],
    annexes: ['Feragat yetkisini içeren vekâletname'],
  }),
  petition('Genel', 'vekalet-sunma', 'Vekâletname sunma', 'Dosyayı inceledikten sonra süren kesin süre olup olmadığını kontrol edin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['VEKÂLETNAME SUNAN', '{{müvekkil}}'], LAWYER, ['KONU', 'Vekâletnamemizin sunulması ve dosyaya kaydımızın yapılması talebidir.']],
    facts: ['Yukarıda esas numarası yazılı dosyada {{müvekkil}} vekili olarak görev yapacağım. Vekâletname ektedir.'],
    asks: ['vekil kaydımızın yapılmasına, bundan sonraki tebligatların tarafımıza yapılmasına ve dosyanın bir örneğinin verilmesine'],
    annexes: [POWER, 'Baro pulu ve harç makbuzu'],
  }),
  petition('Genel', 'vekillikten-cekilme', 'Vekillikten çekilme', 'Görev, çekilmenin müvekkile tebliğinden itibaren iki hafta sürer (HMK m. 82). Avukatlık Kanunu m. 41’de bu süre on beş gündür.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['ÇEKİLEN VEKİL', 'Av. {{avukat}}'], ['VEKÂLET VEREN', '{{müvekkil}}, {{müvekkil adresi}}'], ['KONU', 'Vekillikten çekilme beyanıdır.']],
    facts: ['{{müvekkil}} vekilliğinden çekiliyorum.', 'Çekilmenin ve HMK m. 82’deki sonuçlarının vekâlet verene tebliği için gerekli gider yatırılmıştır.'],
    law: '6100 sayılı HMK m. 82, 1136 sayılı Avukatlık Kanunu m. 41',
    asks: ['çekilme beyanımın vekâlet verene ihtarlı olarak tebliğine'],
    closing: 'karar verilmesini arz ve talep ederim.',
  }),
  petition('Genel', 'kesinlesme-serhi', 'Kesinleşme şerhi talebi', 'Kararın bütün taraflara tebliğ edildiğini ve kanun yolu süresinin dolduğunu kontrol edin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [CASE_NO, ['KARAR NO', '{{karar no}}'], ['TALEP EDEN', '{{müvekkil}}'], LAWYER, ['KONU', 'Kesinleşme şerhli karar örneği talebidir.']],
    facts: ['Yukarıda yazılı karar taraflara tebliğ edilmiş ve kanun yolu süresi dolmuştur.'],
    asks: ['kararın kesinleştirilmesine ve kesinleşme şerhli {{adet}} adet örneğinin tarafımıza verilmesine'],
  }),
  petition('Genel', 'alacak', 'Alacak davası', 'Ticari alacak davalarında ve özel kanunlarda sayılan işlerde arabuluculuk dava şartı olabilir.', {
    to: '{{yer}} ASLİYE HUKUK MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', '{{alacak miktarı}} TL alacağın tahsili talebidir.'], ['DAVA DEĞERİ', '{{alacak miktarı}} TL']],
    facts: ['Taraflar arasında {{sözleşme tarihi}} tarihli {{hukuki ilişki}} bulunmaktadır.', 'Müvekkil kendi edimini yerine getirmiştir. (Delil: {{delil}})', 'Davalı {{vade tarihi}} tarihinde ödemesi gereken {{alacak miktarı}} TL’yi ödememiştir.', 'Davalıya {{ihtar tarihi}} tarihli ihtarla süre verilmiş, sonuç alınamamıştır.'],
    law: '6098 sayılı TBK m. 117 ve ilgili maddeler, 6100 sayılı HMK',
    evidence: 'Sözleşme, ihtarname, banka kayıtları, tanık, bilirkişi, {{diğer deliller}}',
    asks: ['Davanın kabulüne,', '{{alacak miktarı}} TL’nin {{faiz başlangıcı}} tarihinden itibaren işleyecek {{faiz türü}} faiziyle davalıdan alınmasına,', COSTS],
    annexes: [POWER, 'Sözleşme', 'İhtarname'],
  }),
  petition('Genel', 'tazminat', 'Maddi ve manevi tazminat davası', 'Haksız fiilde zamanaşımı süresini ve varsa ceza zamanaşımını kontrol edin (TBK m. 72).', {
    to: '{{yer}} ASLİYE HUKUK MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', 'Haksız fiilden doğan maddi ve manevi tazminat talebidir.'], ['DAVA DEĞERİ', '{{maddi tazminat}} TL maddi, {{manevi tazminat}} TL manevi tazminat']],
    facts: ['{{olay tarihi}} tarihinde {{olayın anlatımı}}', 'Davalı {{kusurlu davranış}} nedeniyle kusurludur. (Delil: {{delil}})', 'Müvekkilin maddi zararı: {{zarar kalemleri}}', 'Müvekkilin manevi zararı: {{manevi zarar açıklaması}}'],
    law: '6098 sayılı TBK m. 49, 56, 58 ve ilgili maddeler',
    evidence: '{{ceza dosyası}}, sağlık raporları, faturalar, tanık, bilirkişi, {{diğer deliller}}',
    asks: ['Davanın kabulüne,', '{{maddi tazminat}} TL maddi ve {{manevi tazminat}} TL manevi tazminatın {{olay tarihi}} tarihinden itibaren işleyecek yasal faiziyle davalıdan alınmasına,', COSTS],
    annexes: [POWER, '{{ek}}'],
  }),

  petition('Aile ve miras', 'anlasmali-bosanma', 'Anlaşmalı boşanma davası', 'Evlilik en az bir yıl sürmüş olmalıdır. Hâkim eşleri bizzat dinler ve protokolü onaylar (TMK m. 166/3).', {
    to: '{{yer}} AİLE MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', 'Anlaşmalı boşanma talebidir.']],
    facts: ['Taraflar {{evlenme tarihi}} tarihinde evlenmiştir. Evlilik bir yıldan uzun sürmüştür.', 'Tarafların {{çocukların adı ve doğum tarihi}} ortak çocukları vardır.', 'Taraflar boşanma, boşanmanın mali sonuçları ve çocukların durumu üzerinde {{protokol tarihi}} tarihli protokolle anlaşmıştır.'],
    law: '4721 sayılı TMK m. 166/3, 182',
    evidence: 'Nüfus kaydı, boşanma protokolü, tarafların beyanı',
    asks: ['Tarafların boşanmalarına,', '{{protokol tarihi}} tarihli protokolün onaylanarak hükme geçirilmesine,', 'Yargılama giderlerinin protokoldeki gibi paylaştırılmasına,'],
    annexes: [POWER, 'Boşanma protokolü'],
  }),
  petition('Aile ve miras', 'cekismeli-bosanma', 'Çekişmeli boşanma davası', 'Vekâletnamede boşanma için özel yetki ve fotoğraf arandığını kontrol edin.', {
    to: '{{yer}} AİLE MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', 'Evlilik birliğinin sarsılması nedeniyle boşanma, velayet, nafaka ve tazminat talebidir.']],
    facts: ['Taraflar {{evlenme tarihi}} tarihinde evlenmiştir. {{çocukların adı ve doğum tarihi}} ortak çocuklarıdır.', 'Evlilik birliği davalının şu davranışları nedeniyle temelinden sarsılmıştır: {{kusurlu davranışlar ve tarihleri}} (Delil: {{delil}})', 'Çocuğun yararı velayetin müvekkile verilmesini gerektirir. {{velayet gerekçesi}}', 'Tarafların ekonomik durumu: {{gelir bilgileri}}'],
    law: '4721 sayılı TMK m. 166, 169, 174, 175, 182',
    evidence: 'Nüfus kaydı, tanık, sosyal ve ekonomik durum araştırması, {{diğer deliller}}',
    asks: [
      'Tarafların boşanmalarına,',
      'Ortak çocuğun velayetinin müvekkile verilmesine,',
      'Dava süresince aylık {{tedbir nafakası}} TL tedbir nafakasına, karardan sonra {{iştirak nafakası}} TL iştirak ve {{yoksulluk nafakası}} TL yoksulluk nafakasına,',
      '{{maddi tazminat}} TL maddi ve {{manevi tazminat}} TL manevi tazminatın davalıdan alınmasına,',
      COSTS,
    ],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Aile ve miras', 'nafaka-artirim', 'Nafaka artırım davası', 'Çocuk için TMK m. 331’e, yoksulluk nafakası için TMK m. 176’ya dayanılır.', {
    to: '{{yer}} AİLE MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', '{{nafaka türü}} nafakasının artırılması talebidir.'], ['DAVA DEĞERİ', '{{bir yıllık fark}} TL (bir yıllık nafaka farkı)']],
    facts: ['{{önceki mahkeme}} Mahkemesinin {{önceki karar}} sayılı kararıyla aylık {{mevcut nafaka}} TL nafakaya hükmedilmiştir.', 'Karardan sonra durum değişmiştir: {{ihtiyaçlardaki ve gelirdeki değişiklik}}', 'Davalının ödeme gücü artışa elverişlidir. {{davalının geliri}}'],
    law: '4721 sayılı TMK m. 176, 331',
    evidence: 'Önceki karar, gider belgeleri, sosyal ve ekonomik durum araştırması, {{diğer deliller}}',
    asks: ['Aylık nafakanın dava tarihinden itibaren {{istenen nafaka}} TL’ye çıkarılmasına,', 'Nafakanın gelecek yıllarda {{artış ölçüsü}} oranında artırılmasına,', COSTS],
    annexes: [POWER, 'Önceki karar örneği'],
  }),
  petition('Aile ve miras', 'velayet-degisikligi', 'Velayetin değiştirilmesi davası', 'Yeni bir olgu ve çocuğun yararı somut olarak gösterilmelidir (TMK m. 183).', {
    to: '{{yer}} AİLE MAHKEMESİNE',
    rows: [...claimant(), opponent(), ['KONU', 'Velayetin değiştirilmesi talebidir.']],
    facts: ['{{önceki mahkeme}} Mahkemesinin {{önceki karar}} sayılı kararıyla {{çocuğun adı}} velayeti davalıya verilmiştir.', 'Karardan sonra ortaya çıkan yeni olgular: {{yeni olgular ve tarihleri}} (Delil: {{delil}})', 'Çocuğun yararı velayetin müvekkile verilmesini gerektirir. {{gerekçe}}'],
    law: '4721 sayılı TMK m. 183, 349',
    evidence: 'Önceki karar, sosyal inceleme raporu, tanık, {{diğer deliller}}',
    asks: ['Çocuğun velayetinin davalıdan alınarak müvekkile verilmesine,', 'Davalı ile çocuk arasında uygun kişisel ilişki kurulmasına,', COSTS],
    annexes: [POWER, 'Önceki karar örneği'],
  }),
  petition('Aile ve miras', 'mirascilik-belgesi', 'Mirasçılık belgesi talebi', 'Belge noterden de alınabilir (TMK m. 598).', {
    to: '{{yer}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant('TALEP EDEN'), ['MİRASBIRAKAN', '{{mirasbırakan}} (T.C. Kimlik No: {{mirasbırakan kimlik no}})'], ['KONU', 'Mirasçılık belgesi verilmesi talebidir.']],
    facts: ['{{mirasbırakan}} {{ölüm tarihi}} tarihinde ölmüştür.', 'Müvekkil, mirasbırakanın {{yakınlık derecesi}} olarak yasal mirasçısıdır.', 'Bilinen diğer mirasçılar: {{diğer mirasçılar}}'],
    law: '4721 sayılı TMK m. 495 ve devamı, 598',
    evidence: 'Nüfus kayıtları',
    asks: ['mirasçıları ve miras paylarını gösteren mirasçılık belgesinin verilmesine'],
    annexes: [POWER],
  }),
  petition('Aile ve miras', 'mirasin-reddi', 'Mirasın reddi beyanı', 'Süre üç aydır (TMK m. 606). Ret kayıtsız ve şartsız olmalıdır (TMK m. 609). Vekâletnamede özel yetki bulunmalıdır.', {
    to: '{{mirasbırakanın son yerleşim yeri}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant('MİRASI REDDEDEN'), ['MİRASBIRAKAN', '{{mirasbırakan}} (T.C. Kimlik No: {{mirasbırakan kimlik no}})'], ['KONU', 'Mirasın kayıtsız ve şartsız reddi beyanıdır.']],
    facts: ['{{mirasbırakan}} {{ölüm tarihi}} tarihinde ölmüştür. Müvekkil yasal mirasçısıdır.', 'Müvekkil ölümü {{öğrenme tarihi}} tarihinde öğrenmiştir. Beyanımız üç aylık süre içindedir.', 'Müvekkil mirası kayıtsız ve şartsız reddetmektedir.'],
    law: '4721 sayılı TMK m. 605, 606, 609',
    evidence: 'Nüfus kayıtları',
    asks: ['ret beyanımızın tespitine, özel kütüğe yazılmasına ve reddi gösteren belgenin verilmesine'],
    annexes: ['Mirasın reddi yetkisini içeren vekâletname'],
  }),

  petition('Kira ve taşınmaz', 'kira-tespit', 'Kira bedelinin tespiti davası', 'Arabuluculuk dava şartıdır (6325 s.K. m. 18/B). Yeni dönemden en geç otuz gün önceki dava veya yazılı bildirim şartına dikkat edin (TBK m. 345).', {
    to: '{{yer}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant('DAVACI KİRAYA VEREN'), opponent('DAVALI KİRACI'), ['KONU', 'Kira bedelinin tespiti talebidir.'], ['DAVA DEĞERİ', '{{bir yıllık fark}} TL (bir yıllık kira farkı)']],
    facts: ['Davalı, {{taşınmaz adresi}} adresindeki taşınmazda {{sözleşme tarihi}} başlangıç tarihli sözleşmeyle kiracıdır.', 'Kira ilişkisi beş yılı doldurmuştur. Aylık kira hâlen {{mevcut kira}} TL’dir.', 'Bu bedel taşınmazın durumuna ve emsal kiralara göre düşüktür. {{emsal bilgisi}}', 'Kira artışı istemimiz davalıya {{bildirim tarihi}} tarihinde yazılı olarak bildirilmiştir.', mediation],
    law: '6098 sayılı TBK m. 344, 345',
    evidence: 'Kira sözleşmesi, bildirim, emsal kira sözleşmeleri, keşif, bilirkişi, {{diğer deliller}}',
    asks: ['Aylık kira bedelinin {{yeni dönem başlangıcı}} tarihinden itibaren {{istenen kira}} TL olarak tespitine,', COSTS],
    annexes: [POWER, 'Kira sözleşmesi', MEDIATION],
  }),
  petition('Kira ve taşınmaz', 'ihtiyac-tahliye', 'İhtiyaç nedeniyle tahliye davası', 'Belirli süreli sözleşmede dava, sürenin bitiminden başlayarak bir ay içinde açılır (TBK m. 350). Arabuluculuk dava şartıdır.', {
    to: '{{yer}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant('DAVACI KİRAYA VEREN'), opponent('DAVALI KİRACI'), ['KONU', 'İhtiyaç nedeniyle kiralananın tahliyesi talebidir.'], ['DAVA DEĞERİ', '{{bir yıllık kira}} TL (bir yıllık kira bedeli)']],
    facts: ['Davalı, {{taşınmaz adresi}} adresindeki taşınmazda {{sözleşme tarihi}} başlangıç tarihli sözleşmeyle kiracıdır.', 'Kiralanana {{ihtiyaç sahibi}} için {{konut veya işyeri}} olarak ihtiyaç vardır. {{ihtiyacın gerekçesi}}', 'İhtiyaç gerçek, samimi ve zorunludur. (Delil: {{delil}})', 'Davalıya {{bildirim tarihi}} tarihinde yazılı bildirim yapılmıştır.', mediation],
    law: '6098 sayılı TBK m. 350, 353',
    evidence: 'Kira sözleşmesi, tapu kaydı, bildirim, tanık, {{diğer deliller}}',
    asks: ['Davanın kabulüyle davalının {{taşınmaz adresi}} adresindeki taşınmazdan tahliyesine,', COSTS],
    annexes: [POWER, 'Kira sözleşmesi', MEDIATION],
  }),
  petition('Kira ve taşınmaz', 'ortakligin-giderilmesi', 'Ortaklığın giderilmesi davası', 'Bütün paydaşlar davada yer almalıdır. Arabuluculuk dava şartıdır (6325 s.K. m. 18/B).', {
    to: '{{taşınmazın bulunduğu yer}} SULH HUKUK MAHKEMESİNE',
    rows: [...claimant(), ['DAVALILAR', '{{diğer paydaşlar ve adresleri}}'], ['KONU', 'Ortaklığın giderilmesi talebidir.']],
    facts: ['{{il, ilçe, mahalle, ada, parsel}} taşınmazında taraflar paydaştır. Müvekkilin payı {{pay oranı}} oranındadır.', 'Paydaşlar paylaşma konusunda anlaşamamıştır.', 'Aynen bölüşmenin mümkün olup olmadığı: {{açıklama}}', mediation],
    law: '4721 sayılı TMK m. 698, 699',
    evidence: 'Tapu kaydı, imar durumu, keşif, bilirkişi, {{diğer deliller}}',
    asks: ['Ortaklığın mümkünse aynen bölüşme, mümkün değilse satış yoluyla giderilmesine,', 'Yargılama giderlerinin paylar oranında paylaştırılmasına,'],
    annexes: [POWER, 'Tapu kaydı', MEDIATION],
  }),

  petition('İş', 'ise-iade', 'İşe iade davası', 'Fesih bildiriminin tebliğinden itibaren bir ay içinde arabulucuya, son tutanaktan itibaren iki hafta içinde mahkemeye başvurulur (4857 s.K. m. 20).', {
    to: '{{yer}} İŞ MAHKEMESİNE',
    rows: [...claimant('DAVACI İŞÇİ'), opponent('DAVALI İŞVEREN'), ['KONU', 'Feshin geçersizliği ve işe iade talebidir.']],
    facts: ['Müvekkil {{işe giriş tarihi}} ile {{fesih tarihi}} arasında davalı işyerinde {{görev}} olarak çalışmıştır. Son brüt ücreti {{brüt ücret}} TL’dir.', 'İşyerinde otuzdan fazla işçi çalışmaktadır. Müvekkilin kıdemi altı aydan fazladır.', 'İş sözleşmesi {{fesih tarihi}} tarihinde {{fesih gerekçesi}} gösterilerek feshedilmiştir. Bu gerekçe geçerli değildir. {{açıklama}}', mediation],
    law: '4857 sayılı İş Kanunu m. 18, 20, 21, 7036 sayılı Kanun m. 3',
    evidence: 'İşyeri dosyası, SGK kayıtları, fesih bildirimi, tanık, bilirkişi, {{diğer deliller}}',
    asks: ['Feshin geçersizliğine ve müvekkilin işe iadesine,', 'Müvekkil işe başlatılmazsa ödenecek tazminatın {{dört ile sekiz arası}} aylık ücreti tutarında belirlenmesine,', 'Çalıştırılmadığı süre için en çok dört aya kadar ücret ve diğer haklarının ödenmesine,', COSTS],
    annexes: [POWER, 'Fesih bildirimi', MEDIATION],
  }),
  petition('İş', 'iscilik-alacaklari', 'İşçilik alacakları davası', 'Arabuluculuk dava şartıdır (7036 s.K. m. 3). Her alacak için vakıa, dönem ve delil ayrı yazılmalıdır.', {
    to: '{{yer}} İŞ MAHKEMESİNE',
    rows: [...claimant('DAVACI İŞÇİ'), opponent('DAVALI İŞVEREN'), ['KONU', 'Kıdem ve ihbar tazminatı ile diğer işçilik alacaklarının tahsili talebidir.'], ['DAVA DEĞERİ', '{{toplam talep}} TL']],
    facts: ['Müvekkil {{işe giriş tarihi}} ile {{işten çıkış tarihi}} arasında {{görev}} olarak çalışmıştır. Son brüt ücreti {{brüt ücret}} TL’dir.', 'İş sözleşmesi {{sona erme biçimi}} ile sona ermiştir. Kıdem ve ihbar tazminatı ödenmemiştir.', 'Müvekkil haftada {{haftalık saat}} saat çalışmış, fazla çalışma ücreti ödenmemiştir. (Delil: {{delil}})', 'Kullandırılmayan {{gün sayısı}} gün yıllık izin ücreti ödenmemiştir.', 'Ödenmeyen diğer alacaklar: {{diğer alacaklar}}', mediation],
    law: '4857 sayılı İş Kanunu m. 17, 32, 41, 59, 120, mülga 1475 sayılı Kanun m. 14',
    evidence: 'İşyeri dosyası, SGK ve banka kayıtları, bordrolar, tanık, bilirkişi, {{diğer deliller}}',
    asks: ['{{kıdem tazminatı}} TL kıdem ve {{ihbar tazminatı}} TL ihbar tazminatının ödenmesine,', '{{fazla çalışma alacağı}} TL fazla çalışma ve {{izin alacağı}} TL yıllık izin ücretinin ödenmesine,', 'Alacaklara {{faiz türü ve başlangıcı}} faiz uygulanmasına,', COSTS],
    annexes: [POWER, MEDIATION],
  }),

  petition('Tüketici', 'tuketici-hakem', 'Tüketici hakem heyetine başvuru', 'Başvuru parasal sınırı her yıl değişir, güncel sınırı kontrol edin (6502 s.K. m. 68).', {
    to: '{{yer}} TÜKETİCİ HAKEM HEYETİ BAŞKANLIĞINA',
    rows: [...claimant('BAŞVURAN TÜKETİCİ'), opponent('SATICI VEYA SAĞLAYICI'), ['KONU', 'Ayıplı {{mal veya hizmet}} nedeniyle başvurudur.'], ['UYUŞMAZLIK DEĞERİ', '{{uyuşmazlık değeri}} TL']],
    facts: ['Müvekkil {{satın alma tarihi}} tarihinde karşı taraftan {{mal veya hizmet}} için {{bedel}} TL ödemiştir.', 'Mal veya hizmet ayıplıdır: {{ayıbın açıklaması}}', 'Karşı tarafa {{bildirim tarihi}} tarihinde bildirim yapılmış, sorun giderilmemiştir.'],
    law: '6502 sayılı Kanun m. 8, 11, 15, 66, 68',
    evidence: 'Fatura, sözleşme, yazışmalar, fotoğraf, {{diğer deliller}}',
    asks: ['başvurumuzun kabulüyle {{bedel iadesi, değişim, onarım veya indirim}} talebimizin yerine getirilmesine'],
    annexes: [POWER, 'Fatura veya fiş', '{{ek}}'],
  }),
  petition('Tüketici', 'hakem-heyeti-itiraz', 'Tüketici hakem heyeti kararına itiraz', 'Süre, kararın tebliğinden itibaren iki haftadır. İtiraz icrayı kendiliğinden durdurmaz (6502 s.K. m. 70).', {
    to: '{{yer}} TÜKETİCİ MAHKEMESİNE',
    rows: [...claimant('İTİRAZ EDEN'), opponent('KARŞI TARAF'), ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', '{{hakem heyeti}} Tüketici Hakem Heyetinin {{karar tarihi ve sayısı}} sayılı kararına itirazdır.']],
    facts: ['Hakem heyeti {{karar özeti}} yönünde karar vermiştir.', 'Karar hukuka aykırıdır: {{itiraz sebepleri}}', 'Kararın icrası hâlinde doğacak zarar: {{zarar açıklaması}}'],
    law: '6502 sayılı Kanun m. 70',
    evidence: 'Hakem heyeti dosyası, {{diğer deliller}}',
    asks: ['Kararın icrasının tedbir yoluyla durdurulmasına,', 'İtirazımızın kabulüyle hakem heyeti kararının iptaline,', COSTS],
    annexes: [POWER, 'Hakem heyeti kararı'],
  }),

  petition('İcra', 'odeme-emrine-itiraz', 'Ödeme emrine itiraz', 'Süre, ödeme emrinin tebliğinden itibaren yedi gündür (İİK m. 62). Kambiyo takibinde süre ve merci farklıdır (İİK m. 168).', {
    to: '{{icra dairesi}} İCRA DAİRESİNE',
    rows: [['DOSYA NO', '{{icra dosya no}}'], ...claimant('İTİRAZ EDEN BORÇLU'), opponent('ALACAKLI'), ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Borca, faize ve bütün ferilere itirazdır.']],
    facts: ['Ödeme emri müvekkile {{tebliğ tarihi}} tarihinde tebliğ edilmiştir. İtirazımız süresindedir.', 'Müvekkilin alacaklıya takipte istenen borcu yoktur. Borcun tamamına, işlemiş ve işleyecek faize, faiz oranına ve bütün ferilere itiraz ediyoruz.', 'Yetkiye ve imzaya ilişkin itirazımız: {{yetki itirazı ve yetkili yer, imza itirazı veya yoktur}}'],
    law: '2004 sayılı İİK m. 62, 66',
    asks: ['itirazımızın kabulüyle takibin durdurulmasına'],
    annexes: [POWER],
  }),
  petition('İcra', 'itirazin-iptali', 'İtirazın iptali davası', 'Süre, itirazın alacaklıya tebliğinden itibaren bir yıldır (İİK m. 67). Alacağın türüne göre arabuluculuk şartını kontrol edin.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [...claimant('DAVACI ALACAKLI'), opponent('DAVALI BORÇLU'), ['KONU', '{{icra dosya no}} sayılı takibe yapılan itirazın iptali talebidir.'], ['DAVA DEĞERİ', '{{takip miktarı}} TL']],
    facts: ['Müvekkilin davalıdan {{alacağın kaynağı}} nedeniyle {{takip miktarı}} TL alacağı vardır.', 'Alacak için {{icra dairesi}} İcra Dairesinin {{icra dosya no}} sayılı dosyasında takip başlatılmıştır.', 'Davalı {{itiraz tarihi}} tarihinde haksız olarak itiraz etmiş ve takip durmuştur.', 'Alacağın varlığını gösteren deliller: {{deliller}}'],
    law: '2004 sayılı İİK m. 67, {{ilgili mevzuat}}',
    evidence: 'İcra dosyası, sözleşme, fatura, ticari defterler, bilirkişi, {{diğer deliller}}',
    asks: ['İtirazın iptaline ve takibin devamına,', 'Alacağın yüzde yirmisinden az olmamak üzere icra inkâr tazminatının davalıdan alınmasına,', COSTS],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('İcra', 'itirazin-kaldirilmasi', 'İtirazın kaldırılması talebi', 'Süre, itirazın tebliğinden itibaren altı aydır. İİK m. 68’de sayılan belgelerden biri gerekir.', {
    to: '{{yer}} İCRA HUKUK MAHKEMESİNE',
    rows: [...claimant('ALACAKLI'), opponent('BORÇLU'), ['İCRA DOSYASI', '{{icra dairesi}} İcra Dairesi, {{icra dosya no}}'], ['KONU', 'İtirazın kesin olarak kaldırılması talebidir.']],
    facts: ['Borçlu hakkında {{takip miktarı}} TL için takip başlatılmış, borçlu {{itiraz tarihi}} tarihinde itiraz etmiştir.', 'Alacağımız {{belgenin türü ve tarihi}} belgesine dayanmaktadır. Bu belge İİK m. 68’deki belgelerdendir.', 'Borçlu itirazını haklı gösterecek bir belge sunmamıştır.'],
    law: '2004 sayılı İİK m. 68',
    evidence: 'İcra dosyası, {{dayanak belge}}',
    asks: ['İtirazın kesin olarak kaldırılmasına ve takibin devamına,', 'Yüzde yirmiden az olmamak üzere tazminatın borçludan alınmasına,', COSTS],
    annexes: [POWER, '{{dayanak belge}}'],
  }),
  petition('İcra', 'menfi-tespit', 'Menfi tespit davası', 'Takipten sonra açılan davada takip tedbirle durdurulamaz, yalnız icra veznesindeki paranın ödenmemesi istenebilir (İİK m. 72).', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [...claimant('DAVACI BORÇLU'), opponent('DAVALI ALACAKLI'), ['KONU', 'Borçlu olmadığımızın tespiti talebidir.'], ['DAVA DEĞERİ', '{{takip miktarı}} TL']],
    facts: ['Davalı, {{icra dairesi}} İcra Dairesinin {{icra dosya no}} sayılı dosyasında müvekkilden {{takip miktarı}} TL istemektedir.', 'Müvekkilin bu borcu yoktur: {{borçlu olunmadığının nedeni}} (Delil: {{delil}})', 'Davalı takipte haksız ve kötü niyetlidir. {{açıklama}}'],
    law: '2004 sayılı İİK m. 72, {{ilgili mevzuat}}',
    evidence: 'İcra dosyası, ödeme belgeleri, bilirkişi, {{diğer deliller}}',
    asks: ['Uygun teminat karşılığında {{takibin durdurulması veya veznedeki paranın ödenmemesi}} için ihtiyati tedbir kararı verilmesine,', 'Müvekkilin {{takip miktarı}} TL borçlu olmadığının tespitine,', 'Yüzde yirmiden az olmamak üzere tazminatın davalıdan alınmasına,', COSTS],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('İcra', 'icra-sikayet', 'İcra memur işlemini şikâyet', 'Süre, işlemin öğrenilmesinden itibaren yedi gündür. Hakkın yerine getirilmemesinde süre aranmaz (İİK m. 16).', {
    to: '{{yer}} İCRA HUKUK MAHKEMESİNE',
    rows: [...claimant('ŞİKÂYET EDEN'), opponent('KARŞI TARAF'), ['İCRA DOSYASI', '{{icra dairesi}} İcra Dairesi, {{icra dosya no}}'], ['ÖĞRENME TARİHİ', '{{öğrenme tarihi}}'], ['KONU', '{{işlem tarihi}} tarihli icra işlemini şikâyettir.']],
    facts: ['İcra dairesi {{işlem tarihi}} tarihinde {{şikâyet edilen işlem}} işlemini yapmıştır.', 'İşlem kanuna veya olaya uygun değildir: {{gerekçe}}', 'Şikâyetimiz süresindedir. İşlem {{öğrenme tarihi}} tarihinde öğrenilmiştir.'],
    law: '2004 sayılı İİK m. 16 ve devamı',
    evidence: 'İcra dosyası, {{diğer deliller}}',
    asks: ['Karar verilinceye kadar işlemin durdurulmasına,', 'Şikâyetimizin kabulüyle işlemin {{iptaline veya düzeltilmesine}},', COSTS],
    annexes: [POWER],
  }),
  petition('İcra', 'haczedilmezlik', 'Haczedilmezlik şikâyeti', 'Haczin öğrenilmesinden itibaren yedi gün içinde yapılır (İİK m. 16, 82).', {
    to: '{{yer}} İCRA HUKUK MAHKEMESİNE',
    rows: [...claimant('ŞİKÂYET EDEN BORÇLU'), opponent('ALACAKLI'), ['İCRA DOSYASI', '{{icra dairesi}} İcra Dairesi, {{icra dosya no}}'], ['KONU', 'Haczedilmezlik şikâyetidir.']],
    facts: ['{{haciz tarihi}} tarihinde müvekkilin {{haczedilen mal veya hak}} haczedilmiştir. Haciz {{öğrenme tarihi}} tarihinde öğrenilmiştir.', 'Bu mal veya hak İİK m. 82 kapsamında haczedilemez: {{gerekçe}}'],
    law: '2004 sayılı İİK m. 16, 82',
    evidence: 'İcra dosyası, tapu ve nüfus kayıtları, keşif, bilirkişi, {{diğer deliller}}',
    asks: ['şikâyetimizin kabulüyle haczin kaldırılmasına'],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('İcra', 'haciz-talebi', 'Haciz talebi', 'Takibin kesinleştiğini ve haciz isteme süresini kontrol edin (İİK m. 78).', {
    to: '{{icra dairesi}} İCRA DAİRESİNE',
    rows: [['DOSYA NO', '{{icra dosya no}}'], ['ALACAKLI', '{{müvekkil}}'], LAWYER, ['BORÇLU', '{{karşı taraf}}'], ['KONU', 'Haciz talebidir.']],
    facts: ['Takip kesinleşmiştir. Borç ödenmemiştir.', 'Haczini istediğimiz mal, hak ve alacaklar: {{taşınmaz, araç, banka hesabı, maaş ve diğerleri}}'],
    law: '2004 sayılı İİK m. 78 ve devamı',
    asks: ['UYAP üzerinden mal varlığı sorgusu yapılmasına,', 'Borçlunun yukarıda yazılı mal, hak ve alacaklarına borca yetecek kadar haciz konulmasına,'],
    annexes: ['Masraf makbuzu'],
  }),
  petition('İcra', 'ihtiyati-haciz', 'İhtiyati haciz talebi', 'Rehinle temin edilmemiş ve vadesi gelmiş para alacağı gerekir. Vadesi gelmemişse İİK m. 257’deki özel hâller aranır.', {
    to: '{{mahkeme}} MAHKEMESİNE',
    rows: [...claimant('ALACAKLI'), opponent('BORÇLU'), ['KONU', '{{alacak miktarı}} TL için ihtiyati haciz talebidir.']],
    facts: ['Müvekkilin borçludan {{alacağın kaynağı}} nedeniyle {{alacak miktarı}} TL alacağı vardır. Vade {{vade tarihi}} tarihidir.', 'Alacak rehinle temin edilmemiştir ve ödenmemiştir.', 'Alacağa ve haciz sebebine ilişkin deliller: {{deliller}}'],
    law: '2004 sayılı İİK m. 257 ve devamı',
    evidence: '{{senet, sözleşme veya fatura}}',
    asks: ['uygun teminat karşılığında borçlunun {{alacak miktarı}} TL’ye yetecek mal, hak ve alacaklarının ihtiyaten haczine'],
    annexes: [POWER, '{{dayanak belge}}'],
  }),

  petition('Ceza', 'suc-duyurusu', 'Suç duyurusu', 'Şikâyete bağlı suçlarda altı aylık şikâyet süresine dikkat edin (TCK m. 73).', {
    to: '{{yer}} CUMHURİYET BAŞSAVCILIĞINA',
    rows: [...claimant('MÜŞTEKİ'), ['ŞÜPHELİ', '{{şüpheli}}, {{bilinen kimlik ve adres bilgisi}}'], ['SUÇ', '{{isnat edilen suç}}'], ['SUÇ TARİHİ', '{{suç tarihi}}'], ['KONU', 'Şikâyetimizin sunulmasıdır.']],
    facts: ['{{suç tarihi}} tarihinde {{olayın yeri ve anlatımı}}', 'Şüphelinin eylemi {{isnat edilen suç}} suçunu oluşturur. {{gerekçe}}', 'Toplanmasını istediğimiz deliller: {{kamera kaydı, tanık, kayıtlar}}'],
    law: '5237 sayılı TCK m. {{ilgili madde}}, 5271 sayılı CMK m. 158, 160',
    evidence: '{{deliller}}',
    asks: ['şüpheli hakkında soruşturma yapılarak kamu davası açılmasına'],
    annexes: [POWER, '{{ek}}'],
  }),
  petition('Ceza', 'kyok-itiraz', 'Kovuşturmaya yer olmadığı kararına itiraz', 'Süre, kararın tebliğinden itibaren iki haftadır (CMK m. 173).', {
    to: '{{yer}} SULH CEZA HÂKİMLİĞİNE',
    rows: [['SORUŞTURMA NO', '{{soruşturma no}}'], ['KARAR NO', '{{karar no}}'], ...claimant('İTİRAZ EDEN MÜŞTEKİ'), ['ŞÜPHELİ', '{{şüpheli}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Kovuşturmaya yer olmadığına dair karara itirazdır.']],
    facts: ['{{başsavcılık}} Cumhuriyet Başsavcılığı {{karar tarihi}} tarihinde kovuşturmaya yer olmadığına karar vermiştir.', 'Kamu davasının açılmasını gerektiren olaylar: {{olaylar}}', 'Bu olayları gösteren deliller: {{deliller}}', 'Toplanmayan veya değerlendirilmeyen deliller: {{eksik deliller}}'],
    law: '5271 sayılı CMK m. 172, 173',
    asks: ['İtirazımızın kabulüne ve kararın kaldırılmasına,', 'Gerekli görülürse soruşturmanın genişletilmesine,'],
    annexes: [POWER, 'Karar örneği'],
  }),
  petition('Ceza', 'tutukluluga-itiraz', 'Tutukluluğa itiraz', 'Süre, kararın öğrenilmesinden itibaren iki haftadır. Dilekçe kararı veren mercie verilir (CMK m. 268).', {
    to: '{{itirazı inceleyecek merci}}\nSunulmak üzere {{kararı veren mahkeme veya hâkimlik}}',
    rows: [['DOSYA NO', '{{dosya no}}'], ['ŞÜPHELİ VEYA SANIK', '{{müvekkil}}'], ['MÜDAFİİ', 'Av. {{avukat}}'], ['SUÇ', '{{isnat edilen suç}}'], ['KONU', '{{karar tarihi}} tarihli tutuklama veya tutukluluğun devamı kararına itirazdır.']],
    facts: ['Kuvvetli suç şüphesini gösteren somut delil yoktur: {{gerekçe}}', 'Kaçma veya delilleri karartma şüphesi yoktur: {{sabit ikametgâh, iş ve aile durumu, toplanan deliller}}', 'Tutuklama ölçülü değildir. Adli kontrol yeterlidir. {{gerekçe}}'],
    law: '5271 sayılı CMK m. 100, 101, 104, 109, 267, 268',
    asks: ['müvekkilin tahliyesine, bu kabul edilmezse adli kontrol uygulanarak serbest bırakılmasına'],
    closing: 'karar verilmesini arz ve talep ederiz.',
    signer: 'Müdafi Av. {{avukat}}',
  }),
  petition('Ceza', 'katilma', 'Davaya katılma talebi', 'İlk derecede hüküm verilinceye kadar istenebilir, kanun yolunda istenemez (CMK m. 237).', {
    to: '{{ceza mahkemesi}} CEZA MAHKEMESİNE',
    rows: [CASE_NO, ...claimant('KATILMA İSTEYEN'), ['SANIK', '{{sanık}}'], ['SUÇ', '{{isnat edilen suç}}'], ['KONU', 'Davaya katılma talebidir.']],
    facts: ['Müvekkil, dava konusu suçtan doğrudan zarar görmüştür: {{zararın açıklaması}}', 'Sanıktan şikâyetçiyiz ve davaya katılmak istiyoruz.'],
    law: '5271 sayılı CMK m. 237, 238',
    asks: ['müvekkilin davaya katılan, tarafımızın katılan vekili olarak kabulüne'],
    annexes: [POWER],
  }),
  petition('Ceza', 'esas-hakkinda-savunma', 'Esas hakkında savunma', 'Beraat istenen bendi açıkça yazın (CMK m. 223/2).', {
    to: '{{ceza mahkemesi}} CEZA MAHKEMESİNE',
    rows: [CASE_NO, ['SANIK', '{{müvekkil}}'], ['MÜDAFİİ', 'Av. {{avukat}}'], ['SUÇ', '{{isnat edilen suç}}'], ['KONU', 'Esas hakkındaki mütalaaya karşı savunmamızdır.']],
    facts: ['Cumhuriyet savcısının {{mütalaa özeti}} yönündeki mütalaasına katılmıyoruz.', 'Suçun maddi unsuru yönünden: {{savunma}}', 'Suçun manevi unsuru yönünden: {{savunma}}', 'Deliller yönünden: {{delil değerlendirmesi}}', 'Şüpheden sanık yararlanır ilkesi uygulanmalıdır. {{gerekçe}}'],
    law: '5271 sayılı CMK m. 223, 5237 sayılı TCK, {{ilgili mevzuat}}',
    asks: ['Müvekkilin CMK m. 223/2-{{bent}} uyarınca beraatine,', 'Aksi kanaatte lehe olan bütün hükümlerin uygulanmasına,'],
    closing: 'karar verilmesini arz ve talep ederiz.',
    signer: 'Müdafi Av. {{avukat}}',
  }),
  petition('Ceza', 'ceza-istinaf', 'İstinaf dilekçesi (ceza)', 'Süre, gerekçeli hükmün tebliğinden itibaren iki haftadır (CMK m. 273).', {
    to: '{{bölge adliye mahkemesi}} BÖLGE ADLİYE MAHKEMESİ İLGİLİ CEZA DAİRESİNE\nSunulmak üzere {{ceza mahkemesi}} CEZA MAHKEMESİNE',
    rows: [CASE_NO, ['KARAR NO', '{{karar no}}'], ['İSTİNAF EDEN SANIK', '{{müvekkil}}'], ['MÜDAFİİ', 'Av. {{avukat}}'], ['SUÇ', '{{isnat edilen suç}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', '{{karar tarihi}} tarihli hükmün istinaf incelemesiyle kaldırılması talebidir.']],
    facts: ['Hükmün özeti: {{hüküm özeti}}', 'Usule aykırılıklar: {{usul sebepleri}}', 'Delillerin değerlendirilmesindeki hatalar: {{delil sebepleri}}', 'Suçun niteliği ve cezanın belirlenmesindeki hatalar: {{esas sebepleri}}'],
    law: '5271 sayılı CMK m. 272 ve devamı',
    asks: ['İstinaf başvurumuzun kabulüyle hükmün kaldırılmasına,', 'Müvekkilin beraatine, aksi kanaatte lehe hükümlerin uygulanmasına,'],
    closing: 'karar verilmesini arz ve talep ederiz.',
    signer: 'Müdafi Av. {{avukat}}',
  }),
  petition('Ceza', 'ceza-temyiz', 'Temyiz dilekçesi (ceza)', 'Süre, gerekçeli hükmün tebliğinden itibaren iki haftadır (CMK m. 291). Bozma sebebi dilekçede gösterilmelidir (CMK m. 294).', {
    to: 'YARGITAY İLGİLİ CEZA DAİRESİNE\nSunulmak üzere {{bölge adliye mahkemesi ve daire}} CEZA DAİRESİNE',
    rows: [APPEAL_NO, ['KARAR NO', '{{karar no}}'], ['TEMYİZ EDEN SANIK', '{{müvekkil}}'], ['MÜDAFİİ', 'Av. {{avukat}}'], ['SUÇ', '{{isnat edilen suç}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', 'Hükmün temyizen bozulması talebidir.']],
    facts: ['Hükmün özeti: {{hüküm özeti}}', 'Hukuka aykırılık sebepleri: {{temyiz sebepleri}}', 'Hukuka kesin aykırılık hâlleri: {{varsa ilgili hâl}}'],
    law: '5271 sayılı CMK m. 286 ve devamı',
    asks: ['temyiz başvurumuzun kabulüyle hükmün bozulmasına'],
    closing: 'karar verilmesini arz ve talep ederiz.',
    signer: 'Müdafi Av. {{avukat}}',
  }),

  petition('İdare', 'iptal-davasi', 'İptal davası (yürütmenin durdurulması istemli)', 'Genel süre bildirimi izleyen günden itibaren altmış, vergi mahkemesinde otuz gündür. Özel kanundaki farklı süreleri kontrol edin (İYUK m. 7).', {
    to: '{{yer}} İDARE MAHKEMESİ BAŞKANLIĞINA',
    rows: [...claimant(), ['DAVALI İDARE', '{{davalı idare}}, {{idare adresi}}'], ['BİLDİRİM TARİHİ', '{{bildirim tarihi}}'], ['KONU', '{{işlem tarihi ve sayısı}} sayılı işlemin yürütmesinin durdurulması ve iptali talebidir.']],
    facts: ['Davalı idare {{işlem tarihi ve sayısı}} sayılı işlemle {{işlemin konusu}} yönünde karar vermiştir. İşlem {{bildirim tarihi}} tarihinde bildirilmiştir.', 'İşlem yetki, şekil, sebep, konu ve maksat yönlerinden hukuka aykırıdır: {{hukuka aykırılık gerekçeleri}}', 'İşlem açıkça hukuka aykırıdır ve uygulanması telafisi güç zarar doğurur: {{zarar açıklaması}}'],
    law: '2577 sayılı İYUK m. 2, 3, 7, 27, {{ilgili mevzuat}}',
    evidence: 'Dava konusu işlem, idari işlem dosyası, {{diğer deliller}}',
    asks: ['Savunma alınmaksızın, bu kabul edilmezse savunma alındıktan sonra yürütmenin durdurulmasına,', 'Dava konusu işlemin iptaline,', 'Duruşma yapılmasına,', 'Yargılama giderleri ile vekâlet ücretinin davalı idareye yükletilmesine,'],
    annexes: [POWER, 'Dava konusu işlem', 'Bildirim belgesi'],
  }),
  petition('İdare', 'tam-yargi', 'Tam yargı davası', 'İdari eylemde dava açmadan önce öğrenmeden itibaren bir ve eylemden itibaren beş yıl içinde idareye başvurulur (İYUK m. 13).', {
    to: '{{yer}} İDARE MAHKEMESİ BAŞKANLIĞINA',
    rows: [...claimant(), ['DAVALI İDARE', '{{davalı idare}}, {{idare adresi}}'], ['KONU', 'İdarenin eylem veya işleminden doğan zararın tazmini talebidir.'], ['DAVA DEĞERİ', '{{maddi tazminat}} TL maddi, {{manevi tazminat}} TL manevi tazminat']],
    facts: ['{{olay tarihi}} tarihinde {{olayın anlatımı}}', 'Zarar idarenin {{hizmet kusuru veya kusursuz sorumluluk nedeni}} nedeniyle doğmuştur.', 'Müvekkilin zararı: {{zarar kalemleri}}', 'İdareye {{başvuru tarihi}} tarihinde başvurulmuş, başvuru {{ret tarihi veya cevapsız kalma}} ile sonuçsuz kalmıştır.'],
    law: 'Anayasa m. 125, 2577 sayılı İYUK m. 2, 12, 13',
    evidence: 'İdareye başvuru ve cevabı, raporlar, bilirkişi, {{diğer deliller}}',
    asks: ['Davanın kabulüyle {{maddi tazminat}} TL maddi ve {{manevi tazminat}} TL manevi tazminatın {{faiz başlangıcı}} tarihinden itibaren yasal faiziyle davalı idareden alınmasına,', 'Yargılama giderleri ile vekâlet ücretinin davalı idareye yükletilmesine,'],
    annexes: [POWER, 'İdareye başvuru ve cevabı'],
  }),
  petition('İdare', 'idareye-basvuru', 'İdareye başvuru (işlemin kaldırılması)', 'Dava açma süresi içinde yapılır ve süreyi durdurur. Otuz gün içinde cevap verilmezse istek reddedilmiş sayılır (İYUK m. 11).', {
    to: '{{idarenin adı}} BAŞKANLIĞINA',
    rows: [...claimant('BAŞVURAN'), ['BİLDİRİM TARİHİ', '{{bildirim tarihi}}'], ['KONU', '{{işlem tarihi ve sayısı}} sayılı işlemin kaldırılması, geri alınması veya değiştirilmesi başvurusudur.']],
    facts: ['{{işlem tarihi ve sayısı}} sayılı işlem müvekkile {{bildirim tarihi}} tarihinde bildirilmiştir.', 'İşlem hukuka aykırıdır: {{gerekçe}}'],
    law: '2577 sayılı İYUK m. 11, {{ilgili mevzuat}}',
    asks: ['işlemin {{kaldırılmasına, geri alınmasına veya değiştirilmesine}} ve sonucun tarafımıza yazılı olarak bildirilmesine'],
    annexes: [POWER, 'Başvuru konusu işlem'],
  }),
  petition('İdare', 'idari-para-cezasi', 'İdari para cezasına itiraz', 'Süre, kararın tebliğ veya tefhiminden itibaren on beş gündür. Dilekçe iki nüsha verilir (5326 s.K. m. 27).', {
    to: '{{yer}} SULH CEZA HÂKİMLİĞİNE',
    rows: [...claimant('BAŞVURAN'), ['KARŞI TARAF', '{{cezayı veren idare}}'], ['TEBLİĞ TARİHİ', '{{tebliğ tarihi}}'], ['KONU', '{{ceza tutanağı tarihi ve numarası}} sayılı idari para cezasının kaldırılması talebidir.']],
    facts: ['Müvekkile {{ceza tutanağı tarihi ve numarası}} sayılı tutanakla {{ceza miktarı}} TL idari para cezası verilmiştir.', 'Karar hukuka aykırıdır: {{itiraz sebepleri}} (Delil: {{delil}})'],
    law: '5326 sayılı Kabahatler Kanunu m. 27, 28, {{ilgili mevzuat}}',
    evidence: 'Ceza tutanağı, {{fotoğraf, kamera kaydı, tanık}}',
    asks: ['başvurumuzun kabulüyle idari para cezasının kaldırılmasına'],
    annexes: [POWER, 'Ceza tutanağı', 'Tebliğ belgesi'],
  }),

  petition('İhtarname', 'kira-temerrut-ihtari', 'Kira borcu ihtarı', 'Konut ve çatılı işyerinde süre en az otuz, diğer kiralarda en az on gündür. Süre, bildirimi izleyen gün başlar (TBK m. 315).', {
    to: 'İHTARNAME',
    rows: [['KEŞİDECİ', '{{müvekkil}}, {{müvekkil adresi}}'], LAWYER, ['MUHATAP', '{{karşı taraf}}, {{karşı taraf adresi}}'], ['KONU', 'Ödenmeyen kira ve yan gider borcunun ödenmesi ihtarıdır.']],
    facts: ['{{taşınmaz adresi}} adresindeki taşınmazda {{sözleşme tarihi}} başlangıç tarihli sözleşmeyle kiracısınız.', '{{ödenmeyen aylar}} aylarına ait toplam {{borç miktarı}} TL kira ve yan gider borcunuz ödenmemiştir.', 'Borcunuzu bu ihtarın size bildirildiği tarihi izleyen günden itibaren otuz gün içinde {{hesap bilgisi}} hesabına ödemenizi ihtar ederiz.'],
    law: '6098 sayılı TBK m. 315',
    asks: ['bu süre içinde ödeme yapmazsanız sözleşmenin feshedileceğini, tahliye davası açılacağını ve yargılama giderlerinin size yükletileceğini'],
    closing: NOTICE,
  }),
  petition('İhtarname', 'alacak-ihtari', 'Alacak ihtarı', 'Muaccel borcun borçlusu ihtarla temerrüde düşer (TBK m. 117).', {
    to: 'İHTARNAME',
    rows: [['KEŞİDECİ', '{{müvekkil}}, {{müvekkil adresi}}'], LAWYER, ['MUHATAP', '{{karşı taraf}}, {{karşı taraf adresi}}'], ['KONU', '{{alacak miktarı}} TL borcun ödenmesi ihtarıdır.']],
    facts: ['{{hukuki ilişki}} nedeniyle müvekkile {{alacak miktarı}} TL borcunuz bulunmaktadır.', 'Borcun vadesi {{vade tarihi}} tarihinde dolmuş, ödeme yapılmamıştır.', 'Borcu bu ihtarın tebliğinden itibaren {{gün sayısı}} gün içinde {{hesap bilgisi}} hesabına ödemenizi ihtar ederiz.'],
    law: '6098 sayılı TBK m. 117 ve ilgili maddeler',
    asks: ['bu süre içinde ödeme yapmazsanız faizi ve bütün giderleriyle birlikte yasal yollara başvurulacağını'],
    closing: NOTICE,
  }),
  petition('İhtarname', 'isci-fesih-ihtari', 'İşçinin haklı fesih ihtarı', 'Ahlak ve iyi niyet kurallarına aykırılıkta süre, öğrenmeden itibaren altı iş günüdür (4857 s.K. m. 26).', {
    to: 'İHTARNAME',
    rows: [['KEŞİDECİ', '{{müvekkil}}, {{müvekkil adresi}}'], LAWYER, ['MUHATAP', '{{karşı taraf}}, {{karşı taraf adresi}}'], ['KONU', 'İş sözleşmesinin haklı nedenle feshi ve alacakların ödenmesi ihtarıdır.']],
    facts: ['Müvekkil {{işe giriş tarihi}} tarihinden beri işyerinizde {{görev}} olarak çalışmaktadır.', 'Haklı fesih nedeni: {{ödenmeyen ücret veya diğer neden, dönemi ve tarihi}}', 'İş sözleşmesini 4857 sayılı İş Kanunu m. 24/{{bent}} uyarınca haklı nedenle derhâl feshediyoruz.', 'Kıdem tazminatı, ödenmeyen ücret, fazla çalışma ve yıllık izin alacaklarının {{gün sayısı}} gün içinde {{hesap bilgisi}} hesabına ödenmesini istiyoruz.'],
    law: '4857 sayılı İş Kanunu m. 24, 26, 32, 41, 59',
    asks: ['ödeme yapılmazsa arabuluculuk ve dava yoluna başvurulacağını'],
    closing: NOTICE,
  }),
  petition('İhtarname', 'ayipli-mal-ihtari', 'Ayıplı mal ihtarı', 'Tüketici dört haktan birini seçer: dönme, indirim, ücretsiz onarım, ayıpsız misliyle değişim (6502 s.K. m. 11).', {
    to: 'İHTARNAME',
    rows: [['KEŞİDECİ', '{{müvekkil}}, {{müvekkil adresi}}'], LAWYER, ['MUHATAP', '{{karşı taraf}}, {{karşı taraf adresi}}'], ['KONU', 'Ayıplı mal nedeniyle seçimlik hakkın kullanılmasıdır.']],
    facts: ['Müvekkil {{satın alma tarihi}} tarihinde sizden {{bedel}} TL karşılığında {{malın adı ve modeli}} satın almıştır.', 'Malda {{ayıbın açıklaması}} ayıbı ortaya çıkmıştır.', 'Müvekkil {{sözleşmeden dönme, bedel indirimi, ücretsiz onarım veya değişim}} hakkını kullanmaktadır. Gereğini {{gün sayısı}} gün içinde yapmanızı istiyoruz.'],
    law: '6502 sayılı Kanun m. 8, 11, 12',
    asks: ['gereği yapılmazsa tüketici hakem heyetine veya mahkemesine başvurulacağını'],
    closing: NOTICE,
  }),
];

/** Giriş ekranında ve Dilekçeler menüsünde önde duranlar. */
export const FREQUENT_PETITIONS = ['dava', 'cevap', 'beyan', 'mazeret'].map((id) => PETITIONS.find((item) => item.id === id)!);
