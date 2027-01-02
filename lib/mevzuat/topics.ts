import { noLaw } from './cite';
import { commonTopics } from './common-topics';
import { dailyTopics, type Common } from './daily-topics';
import { bankruptOrder, billBankruptOrder, billOrder, openOrder, paymentOrders, plainOrder, pledgeOrder, rentOrder } from '../hukuk-ai/petition-guard';

/**
 * Konudan maddeye elle hazırlanmış küçük eşleme. Her satır lib/mevzuat/data içindeki madde metnine bakılarak kuruldu.
 * İlke: yanlış madde vermek, hiç vermemekten kötüdür. Benzer ama başka usule bağlı durumlar `not` ile dışarıda bırakılır.
 */
export const branches = ['Otomatik', 'Hukuk', 'Ceza', 'İdare', 'İcra', 'İş'] as const;
export type Branch = (typeof branches)[number];
type Own = Exclude<Branch, 'Otomatik'>;
type Topic = { topic: string; branch: Own; yes: RegExp; not?: RegExp; also?: RegExp; articles: string[] };

const flat = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i').replaceAll('â', 'a').replaceAll('î', 'i').replaceAll('û', 'u').replace(/\s+/g, ' ');
// "Cezai şart" sözleşme cezasıdır; idari para, vergi, disiplin ve trafik cezaları ceza davası değildir.
const signs: [Own, RegExp][] = [
  ['Ceza', /beraa?t|mahkumi?yet|(?<!\p{L})sanı[kğ]|ağır ceza|asliye ceza|sulh ceza|ceza (?:dava|mahkeme|daire|yargıla|muhakeme|dosya|hukuku)|cezaevi|hapis(?!hane)|adli para ceza|savcı|iddianame|kovuşturma|(?<!disiplin )soruşturma(?! izni)|tutuk|gözaltı|müdafi|uzlaştırma|hükmün açıklan|(?<!\p{L})(?:hagb|cmk|tck)(?!\p{L})|ceza kanunu/u],
  ['İdare', /idare mahkeme|vergi (?:mahkeme|dava|ceza|ziyaı|usul)|(?<!\p{L})idari (?:dava|işlem|yargı|merci)|danıştay|tam yargı|(?<!\p{L})iyuk(?!\p{L})|disiplin (?:ceza|soruşturma)|devlet memur|(?<!icra )(?<!\p{L})memur(?:un|luk|iyet| disiplin|a |lar)|göreve iade|yürütmenin durdurulması/u],
  ['İcra', /icra (?:mahkeme|hukuk|müdür|daire|takib|takip|memur|emr|dosya|ceza)|haci?z|ödeme emr|iflas|(?<!\p{L})iik(?!\p{L})/u],
  ['İş', /işçi|işveren|iş mahkeme|iş (?:sözleşme|kanun|akdi)|işe iade|işe başlatm|boşta geçen süre|kıdem tazminat|ihbar tazminat|fazla (?:mesai|çalışma)/u],
  ['Hukuk', /(?:asliye|sulh) hukuk|hukuk (?:dava|mahkeme|daire|yargıla|muhakeme)|(?:aile|tüketici|ticaret|kadastro) mahkeme|boşanma|nafaka|velayet|miras|tapu|alacak dava|tazminat dava|menfi tespit|itirazın iptali|(?<!\p{L})(?:kira|kiracı|kiralanan)|haksız fiil|(?<!\p{L})(?:hmk|tbk|tmk)(?!\p{L})/u],
];
/** Metnin kendi sözcüklerinden anlaşılan yargı kolları. */
export const branchSigns = (text: string): Own[] => {
  const value = flat(text);
  return signs.filter(([, sign]) => sign.test(value)).map(([branch]) => branch);
};
const civil: Own[] = ['Hukuk', 'İcra', 'İş'];
const criminalOrPublic = (used: Own[]) => used.includes('Ceza') || used.includes('İdare');
const kin = (a: Own, b: Own) => a === b || (civil.includes(a) && civil.includes(b));

// Konut ve çatılı işyeri kuralları bu kiralara uygulanmaz.
const otherRent = /ürün kira|hasılat|tarla|arazi|(?<!\p{L})arsa|araç|araba|otomobil|makine|ekipman|tekne|taşınır|çatısız|maden|ecrimisil|2886|hazine/u;
const official = /(?<!icra )(?<!\p{L})memur|657|kamu (?:görevli|personel)|gazeteci|basın iş|gemi adam|göreve iade|idare mahkeme|hakim(?:in|ler) yıllık/u;
const topics: Topic[] = [
  { topic: 'İtirazın iptali', branch: 'İcra', yes: /itirazın iptali/u, not: /marka|patent|yidk|idari|sınav|kambiyo|hakem heyeti/u, articles: ['2004:67'] },
  { topic: 'İtirazın kaldırılması', branch: 'İcra', yes: /itirazın (?:kesin (?:olarak )?)?kaldırılması/u, not: /geçici|kambiyo|iflas|(?<!\p{L})kira|tahliye|ipote[kğ]|rehn/u, articles: ['2004:68'] },
  { topic: 'İtirazın geçici kaldırılması', branch: 'İcra', yes: /itirazın geçici (?:olarak )?kaldırılması/u, not: /kambiyo|iflas|(?<!\p{L})kira|tahliye/u, articles: ['2004:68/a'] },
  { topic: 'Kira takibinde itirazın kaldırılması', branch: 'İcra', yes: /itirazın (?:kesin |geçici )?(?:olarak )?kaldırılması/u, also: /(?<!\p{L})kira/u, not: /tahliye (?:emr|taahhüd)|kambiyo|iflas/u, articles: ['2004:269/b', '2004:269/c'] },
  { topic: 'Tahliye emrine itirazın kaldırılması', branch: 'İcra', yes: /itirazın (?:kesin |geçici )?(?:olarak )?kaldırılması/u, also: /tahliye (?:emr|taahhüd)/u, not: /kambiyo|iflas/u, articles: ['2004:275'] },
  { topic: 'İcra memurunun işlemini şikâyet', branch: 'İcra', yes: /(?:icra|haciz)\p{L}*.{0,40}şikayet|şikayet.{0,30}icra (?:müdür|memur|daire)/u, not: /taahhüd|ihlal|karşılıksız|suç|savcı|ceza|nafaka|mal beyan|disiplin|kambiyo|bono|(?<!\p{L})çek(?!\p{L})|avukat|baro|polis|ihale|kıymet takdir|sıra cetvel|iflas/u, articles: ['2004:16'] },
  { topic: 'Kambiyo takibinde şikâyet', branch: 'İcra', yes: /kambiyo.{0,80}şikayet|şikayet.{0,80}kambiyo/u, not: /iflas|ceza|savcı|suç|karşılıksız/u, articles: ['2004:168', '2004:170/a'] },
  { topic: 'İhtiyati haciz', branch: 'İcra', yes: /ihtiyati haci?z/u, not: /itiraz|tamamla|infaz|icrası|uygulan|kaç gün|süre|vergi|6183|amme|istinaf|temyiz|kaldırıl/u, articles: ['2004:257'] },
  { topic: 'İhtiyati hacze itiraz', branch: 'İcra', yes: /ihtiyati haci?z.{0,60}itiraz|itiraz.{0,60}ihtiyati haci?z/u, not: /vergi|6183|amme/u, articles: ['2004:265'] },
  { topic: 'İhtiyati haczin uygulanması ve tamamlanması', branch: 'İcra', yes: /ihtiyati haci?z.{0,60}(?:tamamla|infaz|icrası|uygulan|kaç gün)/u, not: /itiraz|vergi|6183|amme/u, articles: ['2004:261', '2004:264'] },
  { topic: 'Kira artışı', branch: 'Hukuk', yes: /(?<!\p{L})kira.{0,35}(?:artış|artır|zamm|zam (?:oran|sınır))|kira bedelinin belirlenmesi/u, not: new RegExp(otherRent.source + '|uyarla', 'u'), articles: ['6098:344'] },
  { topic: 'Kira tespit davası', branch: 'Hukuk', yes: /kira (?:bedelinin |parasının )?(?:tespit|belirlenmesi dava)/u, not: otherRent, articles: ['6098:344', '6098:345'] },
  { topic: 'Kiracının temerrüdü', branch: 'Hukuk', yes: /kiracı\p{L}*.{0,30}temerrü|(?<!\p{L})kira(?:sını|yı| bedelini| borcunu)?.{0,15}(?:öde(?:n)?m(?:edi|ez|eme|ey?en|iyor|emiş)|ödememe)/u, not: /ürün kira|hasılat|ecrimisil|2886|hazine|kiraya verenin temerrü/u, articles: ['6098:315'] },
  { topic: 'Ürün kirasında kiracının temerrüdü', branch: 'Hukuk', yes: /(?:ürün|hasılat) kira.{0,60}(?:temerrü|ödenme|ödeme)|(?:temerrü|ödenme|ödeme).{0,60}(?:ürün|hasılat) kira/u, articles: ['6098:362'] },
  { topic: 'Kira süresinin uzaması ve bildirimle sona erme', branch: 'Hukuk', yes: /on yıllık uzama|uzama süresi|kira sözleşmesi\p{L}*.{0,30}(?:uzar|uzama|bildirimle|sona er)/u, not: new RegExp(otherRent.source + '|tutuk|dava|iş sözleşme', 'u'), articles: ['6098:347'] },
  { topic: 'Gereksinim nedeniyle tahliye', branch: 'Hukuk', yes: /(?:ihtiya[cç]|gereksinim)\p{L}*.{0,40}(?:kiracı|kiralanan|tahliye|(?<!\p{L})kira(?!\p{L}))|(?:kiracı|kiralanan|tahliye).{0,40}(?:ihtiya[cç]|gereksinim)/u, not: new RegExp(otherRent.source + '|kredi|lojman', 'u'), articles: ['6098:350', '6098:351'] },
  { topic: 'Tahliye taahhüdü ve iki haklı ihtar', branch: 'Hukuk', yes: /tahliye taahhüd|iki haklı ihtar/u, not: new RegExp(otherRent.source + '|tahliye emr|icra|takip|takib|lojman', 'u'), articles: ['6098:352'] },
  { topic: 'Tahliye emrine itiraz', branch: 'İcra', yes: /tahliye emr|tahliye taahhüd\p{L}*.{0,50}(?:icra|takip|takib)|(?:icra|takip|takib)\p{L}*.{0,50}tahliye taahhüd/u, articles: ['2004:272', '2004:274'] },
  // İtirazdan sonraki aşama: kiralayan icra mahkemesinden itirazın kaldırılmasını ister.
  { topic: 'Tahliye emrine itirazdan sonrası', branch: 'İcra', yes: /tahliye emr|tahliye taahhüd\p{L}*.{0,50}(?:icra|takip|takib)|(?:icra|takip|takib)\p{L}*.{0,50}tahliye taahhüd/u, also: /itiraz ed(?:il)?(?:ir|er|ince|ildi|ti)|itiraz(?:ı|ın|ımız|ımın)? üzerine|itiraz(?:dan|ımdan|ımızdan|ın)? (?:sonra|ardından)|sonrası|sonra ne|ne yap|nasıl ilerle/u, articles: ['2004:275'] },
  { topic: 'Haksız fiilde zamanaşımı', branch: 'Hukuk', yes: /haksız fiil\p{L}*.{0,40}zamanaşımı|zamanaşımı.{0,40}haksız fiil/u, not: /trafik|karayol|motorlu araç|idare|iş kazası|deniz|haksız rekabet/u, articles: ['6098:72'] },
  { topic: 'Sebepsiz zenginleşmede zamanaşımı', branch: 'Hukuk', yes: /sebepsiz zenginleşme\p{L}*.{0,40}zamanaşımı|zamanaşımı.{0,40}sebepsiz zenginleşme/u, articles: ['6098:82'] },
  { topic: 'Alacakta genel zamanaşımı', branch: 'Hukuk', yes: /(?:alaca[kğ]|genel|sözleşme)\p{L}*.{0,25}zamanaşımı/u, not: /ücret|kıdem|ihbar|izin|mesai|fazla çalışma|iş (?:sözleşme|akdi|kanun)|işçi|sebepsiz|haksız fiil|vergi|sgk|prim|sosyal güvenlik|amme|kamu alaca|(?<!\p{L})(?:çek|bono|poliçe|ilam|suç|ceza|dava zamanaşımı)|kambiyo|nafaka|sigorta|taşıma|navlun|ayıp|tüketici|idar|rücu|ilaml|kefal|tazminat/u, articles: ['6098:146', '6098:147'] },
  { topic: 'Ücret alacağında zamanaşımı', branch: 'İş', yes: /(?:ücret|fazla (?:çalışma|mesai))\p{L}*.{0,30}zamanaşımı/u, not: new RegExp(official.source + '|izin|vekalet|avukat|hekim|mimar|noter|eser|taşıma|sigorta|okul|kurs|kıdem|ihbar', 'u'), articles: ['4857:32'] },
  { topic: 'Kıdem, ihbar ve izin alacağında zamanaşımı', branch: 'İş', yes: /(?:kıdem|ihbar|kötüniyet) tazminat\p{L}*.{0,40}zamanaşımı|yıllık (?:ücretli )?izin\p{L}*.{0,40}zamanaşımı/u, not: official, articles: ['4857:ek-3'] },
  { topic: 'Fazla çalışma', branch: 'İş', yes: /fazla (?:çalışma|mesai)/u, not: official, articles: ['4857:41'] },
  { topic: 'İhbar süresi', branch: 'İş', yes: /ihbar (?:süre|tazminat)|bildirim süre\p{L}*.{0,30}(?:işçi|işveren|iş sözleşme)/u, not: new RegExp(official.source + '|zamanaşımı|belirli süreli|ayıp|muayene|satıcı|satım|tüketici|hasar|sigorta|suç|dava(?:nın|yı) ihbar|(?<!\\p{L})kira', 'u'), articles: ['4857:17'] },
  { topic: 'İşe iade', branch: 'İş', yes: /işe iade|işe başlatm|boşta geçen süre|kesinleş\p{L}* .{0,60}başvur\p{L}*.{0,20}işçi|işçi.{0,60}kesinleş\p{L}* .{0,60}başvur|(?:geçersiz fesih|feshin geçersizliği)/u, not: new RegExp(official.source + '|(?<!\\p{L})kira|ihraç', 'u'), articles: ['4857:18', '4857:20', '4857:21'] },
  { topic: 'İşçinin haklı nedenle feshi', branch: 'İş', yes: /işçi(?:nin| tarafından| olarak)?(?!\p{L}).{0,30}haklı (?:neden|sebep|sebeb)\p{L}*.{0,20}fes[ih]/u, not: new RegExp(official.source + '|işverenin .{0,40}haklı|işveren tarafından', 'u'), articles: ['4857:24'] },
  { topic: 'İşverenin haklı nedenle feshi', branch: 'İş', yes: /işveren(?:in| tarafından| olarak)?(?!\p{L}).{0,40}haklı (?:neden|sebep|sebeb)\p{L}*.{0,20}fes[ih]/u, not: new RegExp(official.source + '|işçi(?:nin| tarafından) .{0,40}haklı', 'u'), articles: ['4857:25'] },
  { topic: 'Yıllık izin', branch: 'İş', yes: /yıllık (?:ücretli )?izin/u, not: new RegExp(official.source + '|zamanaşımı', 'u'), articles: ['4857:53'] },
  { topic: 'İhtiyati tedbir', branch: 'Hukuk', yes: /ihtiyati tedbir/u, not: /itiraz|muhalefet|aykırı|uymama|uymayan|ihlal|tamamla|uygulan|kaç gün|dava aç|6284|idare/u, articles: ['6100:389'] },
  { topic: 'İhtiyati tedbire itiraz', branch: 'Hukuk', yes: /ihtiyati tedbir.{0,60}itiraz|itiraz.{0,60}ihtiyati tedbir/u, not: /6284|idare/u, articles: ['6100:394'] },
  { topic: 'İhtiyati tedbire aykırılık', branch: 'Hukuk', yes: /ihtiyati tedbir.{0,60}(?:muhalefet|aykırı|uymama|uymayan|ihlal)/u, not: /6284|idare/u, articles: ['6100:398'] },
  { topic: 'İhtiyati tedbirin uygulanması ve tamamlanması', branch: 'Hukuk', yes: /ihtiyati tedbir.{0,60}(?:tamamla|uygulan|kaç gün|dava aç)/u, not: /itiraz|6284|idare/u, articles: ['6100:393', '6100:397'] },
  { topic: 'Tutuklama', branch: 'Ceza', yes: /tutuklama (?:neden|karar|şart)/u, not: /itiraz|tazminat|haksız|tahliye|süre/u, articles: ['5271:100', '5271:101'] },
  { topic: 'Tutukluluğa itiraz', branch: 'Ceza', yes: /tutuk(?:lama|luluk|luluğ)\p{L}*.{0,40}itiraz|itiraz.{0,40}tutuk(?:lama|luluk|luluğ)/u, not: /tazminat/u, articles: ['5271:101', '5271:268'] },
  { topic: 'Tutuklunun salıverilme istemi', branch: 'Ceza', yes: /tutuk\p{L}*.{0,40}(?:tahliye|salıveril)|(?:tahliye|salıveril)\p{L}*.{0,40}tutuk/u, not: /tazminat|kiracı/u, articles: ['5271:104'] },
  { topic: 'Tutukluluk süresi', branch: 'Ceza', yes: /tutuklu(?:luk|lukta)? .{0,20}süre|tutuklama süre|azami tutuk/u, not: /itiraz|tazminat/u, articles: ['5271:102'] },
  { topic: 'Haksız tutuklama nedeniyle tazminat', branch: 'Ceza', yes: /(?:tutuk|gözaltı|yakala)\p{L}*.{0,40}tazminat|tazminat.{0,40}(?:tutuk|gözaltı)/u, articles: ['5271:141', '5271:142'] },
  { topic: 'Kovuşturmaya yer olmadığı kararına itiraz', branch: 'Ceza', yes: /kovuşturmaya yer olmadığı|takipsizlik/u, not: /icra|işlemden kaldır|hukuk|dava takip|disiplin|idari/u, articles: ['5271:173'] },
  { topic: 'İdari para cezasına itiraz', branch: 'Ceza', yes: /idari para ceza/u, not: /sgk|sosyal güvenlik|5510|prim|kurul|kurum|rekabet|spk|bddk|epdk|rtük|kvkk|(?<!\p{L})imar|gümrük|vergi|ödeme emr|idare mahkeme|danıştay|istinaf|temyiz|sulh ceza.{0,60}karar\p{L}*.{0,30}itiraz/u, articles: ['5326:27'] },
  { topic: 'Sulh ceza hâkimliğinin idari para cezası kararına itiraz', branch: 'Ceza', yes: /sulh ceza.{0,80}karar\p{L}*.{0,30}itiraz/u, also: /idari para ceza/u, articles: ['5326:29'] },
  { topic: 'Suçta şikâyet süresi', branch: 'Ceza', yes: /şikayet(?:e bağlı suç\p{L}*.{0,30})? süresi/u, also: /suç|hakaret|tehdit|yaralama|(?<!\p{L})tck|savcı|ceza/u, not: /icra|kambiyo|taahhüd|karşılıksız|(?<!\p{L})çek|disiplin|idari/u, articles: ['5237:73'] },
  { topic: 'Dava zamanaşımı', branch: 'Ceza', yes: /(?<!\p{L})dava zamanaşımı|(?:suç|(?<!\p{L})tck|ceza dava)\p{L}*.{0,30}zamanaşımı/u, not: /haksız fiil|tazminat|ceza zamanaşımı|disiplin|idari|vergi|alaca/u, articles: ['5237:66'] },
  { topic: 'İptal davası süresi', branch: 'İdare', yes: /iptal davas|(?:idari|idare|vergi|danıştay).{0,60}dava açma süre|dava açma süre.{0,60}(?:idar|vergi|danıştay)|idari işlem\p{L}*.{0,60}(?:iptal|dava)/u, not: /genel kurul|itirazın iptal|tasarruf|marka|patent|tapu|hakem|sözleşme|vasiyet|miras|sendika|kooperatif|dernek|anayasa|evlen|evlilik|şirket|(?<!\p{L})icra|haci?z|tam yargı|ivedi|acele kamulaştır|kamu ihale|özelleştirme/u, articles: ['2577:7', '2577:11'] },
  { topic: 'İvedi yargılama', branch: 'İdare', yes: /ivedi yargıla|(?:acele kamulaştır|kamu ihale|özelleştirme)\p{L}*.{0,60}(?:dava|iptal|süre)/u, articles: ['2577:20/a'] },
  { topic: 'Tam yargı davası', branch: 'İdare', yes: /tam yargı/u, not: /istinaf|temyiz/u, articles: ['2577:12', '2577:13'] },
  { topic: 'İdari işlemde yürütmenin durdurulması', branch: 'İdare', yes: /yürütme\p{L}* durdurul/u, not: /hakem|istinaf|temyiz/u, articles: ['2577:27'] },
  { topic: 'Boşanma sebepleri', branch: 'Hukuk', yes: /anlaşmalı boşan|çekişmeli boşan|boşanma (?:neden|sebep|sebeb|şart|dava)|evlilik birliğinin/u, not: /zamanaşımı|istinaf|temyiz|karar|yabancı|tazminat|nafaka/u, articles: ['4721:166'] },
  { topic: 'Boşanmada nafaka', branch: 'Hukuk', yes: /yoksulluk nafaka|nafaka\p{L}*.{0,30}(?:kaldırıl|artırıl|azaltıl)/u, not: /iştirak|yardım nafaka|icra|haci?z|zamanaşımı|istinaf|temyiz/u, articles: ['4721:175', '4721:176'] },
  { topic: 'Boşanmada tazminat', branch: 'Hukuk', yes: /boşanma\p{L}*.{0,40}tazminat|tazminat.{0,40}boşanma/u, not: /istinaf|temyiz/u, articles: ['4721:174', '4721:178'] },
  { topic: 'Mirasın reddi', branch: 'Hukuk', yes: /miras\p{L}* red|reddi miras|miras\p{L}*.{0,20}redded/u, not: /istinaf|temyiz/u, articles: ['4721:605', '4721:606', '4721:609'] },
  { topic: 'Tenkis davasında süre', branch: 'Hukuk', yes: /tenkis/u, not: /istinaf|temyiz|sözleşme|fatura/u, articles: ['4721:571'] },
  { topic: 'Genel kurul kararının iptali', branch: 'Hukuk', yes: /genel kurul\p{L}*.{0,40}iptal|iptal.{0,40}genel kurul/u, not: /dernek|kooperatif|kat malik|sendika|limited|site|apartman|istinaf|temyiz/u, articles: ['6102:445', '6102:446'] },
  { topic: 'Çekin ibraz süresi', branch: 'Hukuk', yes: /(?<!\p{L})çek\p{L}{0,4}(?!\p{L}).{0,30}ibraz/u, articles: ['6102:796'] },
  { topic: 'Çekte zamanaşımı', branch: 'Hukuk', yes: /(?<!\p{L})çek(?:te|in|e|ler\p{L}*)?(?!\p{L}).{0,30}zamanaşımı/u, not: /suç|ceza/u, articles: ['6102:814'] },
  { topic: 'Bonoda zamanaşımı', branch: 'Hukuk', yes: /(?<!\p{L})bono\p{L}{0,4}(?!\p{L}).{0,30}zamanaşımı/u, articles: ['6102:749', '6102:778'] },
  { topic: 'Ayıplı mal', branch: 'Hukuk', yes: /ayıplı (?:mal|ürün|eşya|telefon|araç)|tüketici\p{L}*.{0,40}ayıp|ayıp\p{L}*.{0,40}tüketici/u, not: /ticari|tacir|eser sözleşme|hakem heyeti/u, articles: ['6502:11', '6502:12'] },
  { topic: 'Mesafeli sözleşmede cayma', branch: 'Hukuk', yes: /mesafeli (?:satış|sözleşme)|internetten.{0,40}cayma|cayma hakkı.{0,40}internet/u, articles: ['6502:48'] },
  { topic: 'Tüketici hakem heyeti', branch: 'Hukuk', yes: /hakem heyeti/u, not: /spor|futbol|sigorta|istinaf|temyiz/u, articles: ['6502:68', '6502:70'] },
  { topic: 'Kira uyuşmazlığında arabuluculuk', branch: 'Hukuk', yes: /arabulu/u, also: /(?<!\p{L})kira|ortaklığın giderilmesi|kat mülkiyet|komşu/u, articles: ['6325:18/b', '6325:18/a'] },
  { topic: 'İş uyuşmazlığında arabuluculuk', branch: 'İş', yes: /arabulu/u, also: /işçi|işveren|işe iade|iş mahkeme|kıdem|ihbar|fazla (?:mesai|çalışma)/u, articles: ['7036:3'] },
  { topic: 'Ticari davada arabuluculuk', branch: 'Hukuk', yes: /arabulu/u, also: /ticari|tacir|ticaret/u, articles: ['6102:5/a', '6325:18/a'] },
  { topic: 'Tüketici uyuşmazlığında arabuluculuk', branch: 'Hukuk', yes: /arabulu/u, also: /tüketici/u, articles: ['6502:73/a'] },
];

const orderArticles: Record<string, string[]> = {
  [plainOrder]: ['2004:62', '2004:66'],
  [billOrder]: ['2004:168', '2004:169', '2004:170'],
  [openOrder]: ['2004:62', '2004:168'],
  [bankruptOrder]: ['2004:155', '2004:156'],
  [billBankruptOrder]: ['2004:171', '2004:172'],
  [rentOrder]: ['2004:269'],
  [pledgeOrder]: [],
};
const orderTopics: [string, string][] = [
  [plainOrder, 'İlamsız takipte ödeme emrine itiraz'],
  [billOrder, 'Kambiyo takibinde ödeme emrine itiraz'],
  [bankruptOrder, 'İflas yoluyla takipte ödeme emrine itiraz'],
  [billBankruptOrder, 'Kambiyo senedine dayanan iflas takibinde ödeme emrine itiraz'],
  [rentOrder, 'Kira takibinde ödeme emrine itiraz'],
];
export const topicList = [
  // Kaynak aramada "kira" yazan önce kira hükümlerini görür; takip maddeleri sonra gelir.
  ...[...topics].sort((a, b) => Number(a.branch === 'İcra') - Number(b.branch === 'İcra')).map(({ topic, articles }) => ({ topic, articles })),
  ...orderTopics.map(([kind, topic]) => ({ topic, articles: orderArticles[kind] })),
  { topic: 'Basit yargılamada cevap süresi', articles: ['6100:317'] },
  { topic: 'Cevap dilekçesi süresi', articles: ['6100:127'] },
  { topic: 'Hukuk davasında istinaf süresi', articles: ['6100:345'] },
  { topic: 'Hukuk davasında temyiz süresi', articles: ['6100:361'] },
  { topic: 'İstinaf dilekçesine cevap süresi', articles: ['6100:347'] },
  { topic: 'İcra mahkemesi kararında istinaf ve temyiz', articles: ['2004:363', '2004:364'] },
  { topic: 'Ceza davasında istinaf süresi', articles: ['5271:273'] },
  { topic: 'Ceza davasında temyiz süresi', articles: ['5271:291'] },
  { topic: 'Hükmün açıklanmasının geri bırakılması', articles: ['5271:231', '5271:geçici-6', '5271:272', '5271:286'] },
  { topic: 'Sulh ceza hâkimliği kararına itiraz', articles: ['5271:268'] },
  { topic: 'İcra mahkemesinin hapis kararına itiraz', articles: ['2004:353'] },
  { topic: 'Hakem kararının iptali', articles: ['6100:439'] },
  { topic: 'Yargılamanın yenilenmesi', articles: ['6100:375', '6100:377', '5271:311', '2577:53'] },
  { topic: 'İdari davada istinaf ve temyiz süresi', articles: ['2577:45', '2577:46'] },
  { topic: 'İdari davada savunma süresi', articles: ['2577:16'] },
];

/** Sorunun, yoksa belge başlığının, o da yoksa üyenin seçiminin gösterdiği yargı kolları. */
function usedBranches(question: string, doc: string, selected: Branch): { own: Own[]; used: Own[] } {
  const asked = branchSigns(question);
  const own = asked.length ? asked : branchSigns(doc.slice(0, 1500));
  return { own, used: own.length || selected === 'Otomatik' ? own : [selected] };
}
const appeal = /(?:istinaf|temyiz)\p{L}*/u;
const remedy = /istinaf|temyiz|itiraz|kanun yol|başvur|merci|nereye/u;
/**
 * Genel istinaf ve temyiz süresinin uygulanmadığı kararlar. null: konu bunlardan biri değil.
 * Boş liste: konu bunlardan biri, ancak metni sistemde yok; yanıtta bu açıkça yazılır.
 */
function specialArticles(value: string, used: Own[]): string[] | null {
  if (/hükmün açıklan|(?<!\p{L})hagb(?!\p{L})/u.test(value))
    return ['5271:231', '5271:geçici-6', ...(remedy.test(value) ? ['5271:272', ...(/süre|kaç gün|kaç hafta|ne zaman/u.test(value) ? ['5271:273'] : []), '5271:286'] : [])];
  if (/karar(?:ın)? düzelt(?:me|il)/u.test(value)) return [];
  if (/yargılamanın (?:iade|yenilen)/u.test(value)) {
    const own = [...(used.includes('Ceza') ? ['5271:311', '5271:318'] : []), ...(used.includes('İdare') ? ['2577:53'] : []), ...(used.some((item) => civil.includes(item)) ? ['6100:375', '6100:377'] : [])];
    return own.length ? own : ['6100:375', '6100:377', '5271:311', '2577:53'];
  }
  if (!remedy.test(value) && !/iptal/u.test(value)) return null;
  if (/hakem heyeti/u.test(value)) return /spor|futbol|sigorta/u.test(value) ? [] : appeal.test(value) ? ['6502:70'] : null;
  // Milletlerarası, spor ve sigorta tahkimi kendi kanunlarına bağlıdır.
  if (/(?<!\p{L})(?:hakem|tahkim)/u.test(value)) return /milletlerarası|4686|spor|futbol|sigorta/u.test(value) ? [] : ['6100:439'];
  if (/idari para ceza/u.test(value)) {
    if (!appeal.test(value)) return null;
    return /sgk|sosyal güvenlik|5510|kurul|kurum|rekabet|spk|bddk|epdk|rtük|kvkk|(?<!\p{L})imar|gümrük|vergi|idare mahkeme|danıştay/u.test(value) ? [] : ['5326:28', '5326:29'];
  }
  if (/icra ceza/u.test(value)) return ['2004:353'];
  if (/sulh ceza/u.test(value)) return ['5271:268'];
  return null;
}
/** Sorulan kanun yolunun metni sistemde yok. */
export const lawGap = (question: string) => specialArticles(flat(question), branchSigns(question))?.length === 0;
/** Kanun yolu ve cevap süresi yargı koluna göre değişir; kol belli değilse iki kolun maddesi birlikte verilir. */
function courtArticles(value: string, used: Own[]): string[] {
  const second = /istinaf/u.test(value);
  const third = /temyiz/u.test(value);
  const pick = (a: string, b: string) => [...(second ? [a] : []), ...(third ? [b] : [])];
  const special = specialArticles(value, used);
  if (special) return special;
  if (appeal.test(value)) {
    if (/(?:istinaf|temyiz)\p{L}* (?:dilekçesine |başvurusuna |istemine )?cevap/u.test(value)) return second && !third && used.length > 0 && !used.includes('Ceza') && !used.includes('İdare') ? ['6100:347'] : [];
    if (used.includes('İdare')) return /ivedi/u.test(value) ? ['2577:20/a'] : pick('2577:45', '2577:46');
    const timed = /süre|kaç gün|kaç hafta|ne zaman|son gün|gün içinde|hafta içinde/u.test(value);
    const crime = used.includes('Ceza');
    if (!timed && !crime) return [];
    const execution = /icra (?:mahkeme|hukuk)/u.test(value) || (used.length === 1 && used[0] === 'İcra' && !/icra|haci?z|ödeme emr|iflas/u.test(value));
    const law = [
      ...(crime ? pick('5271:273', '5271:291') : []),
      ...(execution ? pick('2004:363', '2004:364') : used.includes('Hukuk') || used.includes('İş') ? pick('6100:345', '6100:361') : []),
    ];
    return used.length ? law : [...pick('6100:345', '6100:361'), ...pick('5271:273', '5271:291')];
  }
  const answer = /cevap dilekçesi\p{L}*.{0,40}(?:süre|kaç gün|kaç hafta|ne zaman)|(?:süre|kaç gün)\p{L}*.{0,40}cevap dilekçesi|dava\p{L}*.{0,40}cevap (?:verme )?süre|basit yargılama.{0,60}cevap|cevap.{0,40}basit yargılama|yazılı yargılama.{0,60}cevap|^cevap (?:verme )?süresi/u;
  if (!answer.test(value) || /cevaba cevap|ikinci cevap|ihtarname|bilgi edinme|savcı/u.test(value)) return [];
  if (used.includes('İdare')) return ['2577:16'];
  if (used.includes('Ceza') || /icra (?:mahkeme|hukuk)/u.test(value) || (used.length === 1 && used[0] === 'İcra')) return [];
  if (/yazılı yargılama/u.test(value)) return ['6100:127'];
  // HMK m. 316: sulh hukuk, nafaka, velayet ve hizmet ilişkisi davaları basit yargılamadır.
  if (/basit yargılama|sulh hukuk|nafaka|velayet|vesayet|(?<!\p{L})kira/u.test(value) || used.includes('İş')) return ['6100:317'];
  return /ticaret|tüketici/u.test(value) ? ['6100:127', '6100:317'] : ['6100:127'];
}

function orders(question: string, doc: string) {
  const kinds = paymentOrders(question + '\n' + doc);
  const value = flat(question);
  // Ödeme emri belgesi varsa usul her görevde gereklidir; yalnız soru varsa itiraz veya süre sorulmuş olmalıdır.
  if (!doc && !/itiraz|süre|kaç gün|kaç günde|ne yap|nereye|merci|dilekçe/u.test(value)) return [];
  // İtirazın iptali ve kaldırılması, itiraz edildikten sonraki aşamadır.
  if (!doc && /itirazın (?:kesin |geçici )?(?:olarak )?(?:iptal|kaldır)/u.test(value)) return [];
  if (/tahliye (?:emr|taahhüd)/u.test(value) && !/ödeme emr/u.test(value)) return [];
  return kinds;
}
/** Takip türü kesin olan ödeme emrinde, başka usulün itiraz maddeleri belgeden de alınmaz. */
export function foreignArticles(question: string, doc = ''): string[] {
  const kinds = orders(question, doc);
  if (kinds.length !== 1 || kinds[0] === openOrder) return [];
  const own = orderArticles[kinds[0]] ?? [];
  return ['2004:62', '2004:66', '2004:155', '2004:168', '2004:169', '2004:170', '2004:172', '2004:269'].filter((key) => !own.includes(key));
}
/** "6098:344" biçiminde madde kimlikleri; takip türünün maddeleri önce gelir. */
export function topicArticles(question: string, doc = '', selected: Branch = 'Otomatik'): string[] {
  const { own, used } = usedBranches(question, doc, selected);
  const found = orders(question, doc).flatMap((kind) => orderArticles[kind] ?? []);
  for (const text of [question, doc.slice(0, 6000)]) {
    if (!text) continue;
    const value = flat(text);
    found.push(...courtArticles(value, used));
    for (const { yes, not, also, branch, articles } of topics) {
      if (!yes.test(value) || not?.test(value) || (also && !also.test(value))) continue;
      // Seçilen kol, sorunun kendi sözcükleri başka kolu göstermedikçe diğer usulün maddesini dışarıda bırakır.
      if (!own.length && selected !== 'Otomatik' && !kin(branch, selected)) continue;
      found.push(...articles);
    }
  }
  // Kanun yolu ve takip usulü sorusunda yalnız usulün maddesi gider; suçun veya sözleşmenin maddesi yer kaplamaz.
  const value = flat(question);
  // Kutuya yapıştırılan uzun metin de belge gibidir: onlarca konuya değinir, hangisinin sorulduğu anlaşılmaz.
  if (value.length <= 1500 && !appeal.test(value) && !orders(question, doc).length && specialArticles(value, used) === null) {
    found.push(...matching(commonTopics, value));
    // Gündelik sözcükler yan ayrıntıda da geçer: yalnız kısa soruda ve hukuk terimleri hiçbir konu göstermediğinde aranır.
    if (!found.length && value.length <= 600) found.push(...matching(dailyTopics, value));
  }
  return [...new Set(found)];
}
const matching = (list: Common[], value: string) => list.filter(([, yes, , not]) => yes.test(value) && !not?.test(value)).flatMap(([, , articles]) => articles);

export type Mediation = { law: string; cite: string; note: string; except: string };
const mediations: [law: string, cite: string, yes: RegExp, not: RegExp, rule: string, except: string][] = [
  ['7036:3', 'İş Mahkemeleri Kanunu m. 3', /işçi|işveren|işe iade|kıdem|ihbar tazminat|fazla (?:mesai|çalışma)/u, official, 'İşçi ve işveren alacağı, tazminatı ve işe iade davalarında', 'İş kazası veya meslek hastalığından doğan maddi ve manevi tazminat davaları bunun dışındadır.'],
  ['6325:18/b', 'HUAK m. 18/B', /(?<!\p{L})kira(?!z)|kiralanan|tahliye dava|(?:ihtiya[cç]|gereksinim)\p{L}*.{0,20}tahliye|ortaklığın giderilmesi|kat mülkiyet|komşu(?:luk)? hakk/u, /ilamsız|(?:icra|haciz) (?:takip|takib|yol)|tahliye emr|lojman/u, 'Kira ilişkisinden, ortaklığın giderilmesinden, kat mülkiyetinden ve komşu hakkından doğan davalarda', 'Kiralananın İİK’ya göre ilamsız icra yoluyla tahliyesi bunun dışındadır.'],
  ['6502:73/a', 'TKHK m. 73/A', /tüketici|ayıplı (?:mal|ürün|hizmet)/u, /(?!)/u, 'Tüketici mahkemesinde görülen davalarda', 'Tüketici hakem heyetinin görevindeki uyuşmazlıklar, heyet kararına itiraz, TKHK m. 73/6 ve m. 74 davaları ile taşınmazın aynından doğan uyuşmazlıklar bunun dışındadır.'],
  ['6102:5/a', 'TTK m. 5/A', /ticari (?:dava|alaca|satış|satım|iş)|tacir|ticaret mahkeme/u, /genel kurul|iflas/u, 'Konusu bir miktar para olan ticari alacak, tazminat, itirazın iptali, menfi tespit ve istirdat davalarında', 'Konusu para olmayan ticari davalar bunun dışındadır.'],
];
/** Dava şartı arabuluculuk. Kapsam ve istisnalar lib/mevzuat/data içindeki madde metinlerinden alınmıştır. */
export function mediation(question: string, doc = ''): Mediation[] {
  const value = flat(question + '\n' + doc.slice(0, 3000));
  if (!/dava|dilekçe|arabulu|işe iade|alaca[kğ]|tazminat|ilk adım|ne yap|nereye|tahliye|kira tespit/u.test(value)) return [];
  if (appeal.test(value) || /cevap dilekçe|itiraz|zamanaşımı/u.test(flat(question)) || criminalOrPublic(branchSigns(question)) || orders(question, doc).length) return [];
  if (/iş kazası|meslek hastalığı/u.test(value))
    return /arabulu|dava/u.test(value) ? [{ law: '7036:3', cite: 'İş Mahkemeleri Kanunu m. 3', except: '', note: 'İş kazası veya meslek hastalığından doğan maddi ve manevi tazminat davalarında arabuluculuk dava şartı değildir (İş Mahkemeleri Kanunu m. 3/3).' }] : [];
  return mediations.filter(([, , yes, not]) => yes.test(value) && !not.test(value)).slice(0, 1).map(([law, cite, , , rule, except]) => ({
    law, cite, except,
    note: rule + ' dava açılmadan önce arabulucuya başvurmak dava şartıdır (' + cite + '). ' + except + ' Dava açma adımlarını anlatıyorsan bunu ilk adım olarak ve istisnasıyla yaz.',
  }));
}

/** Sorudaki konuların adları; karar aramada arama terimi olur. Yalnız sabit adlar döner, soru metni dönmez. */
export const topicNames = (question: string) => {
  const value = flat(question);
  return topics.filter(({ yes, not, also }) => yes.test(value) && !not?.test(value) && (!also || also.test(value))).map(({ topic }) => topic);
};
export const orderCheck = 'Takip türünü ödeme emrinden kontrol edin.';
/** Modele giden usul notları: takip türü veya yargı kolu belli değilse iki yol ayrı ayrı yazılır. */
export function procedureNotes(question: string, doc = '', selected: Branch = 'Otomatik'): string[] {
  const kinds = orders(question, doc);
  const { own, used } = usedBranches(question, doc, selected);
  const notes: string[] = [];
  if (kinds.length > 1 || kinds[0] === openOrder)
    notes.push('Ödeme emrinin takip türü belli değil. İki süreyi de yaz: ilamsız takipte 7 gün ve icra dairesi (İİK m. 62), kambiyo takibinde 5 gün ve icra mahkemesi (İİK m. 168). Yanıtta aynen şu cümle bulunsun: ' + orderCheck);
  if (!used.length && appeal.test(flat(question)) && courtArticles(flat(question), used).length)
    notes.push('Yargı kolu belli değil. Hukuk ve ceza davası için süreyi ayrı ayrı yaz; idari davada istinaf ve temyiz süresinin otuz gün olduğunu (İYUK m. 45 ve 46) belirt.');
  if (used.includes('İdare')) notes.push('İdari yargıda HMK ve CMK sürelerini uygulama; İYUK’u esas al.');
  if (/karar(?:ın)? düzelt(?:me|il)/u.test(flat(question))) notes.push('Karar düzeltme: İYUK m. 54 yürürlükten kaldırılmıştır; HMK’da bu adla bir kanun yolu yoktur. Başka dayanak yazma.');
  if (lawGap(question)) notes.push('Sorulan kanun yolunun madde metni sistemde yok. Yanıtta aynen şu cümle bulunsun: ' + noLaw);
  notes.push(...mediation(question, doc).map(({ note }) => note));
  if (selected !== 'Otomatik') notes.push('Üyenin seçtiği yargı kolu: ' + selected + '.' + (own.length && !own.some((item) => kin(item, selected)) ? ' Soru ' + own[0] + ' yargısına ilişkin görünüyor; sorunun usulünü esas al.' : ''));
  return notes;
}
export const branchWarning = 'Seçtiğiniz yargı kolu';
/** Seçim sorunun diliyle çelişiyorsa yanıtın başına yazılan cümle. */
export function branchConflict(question: string, doc: string, selected: Branch): string | null {
  const { own } = usedBranches(question, doc, selected);
  if (selected === 'Otomatik' || !own.length || own.some((item) => kin(item, selected))) return null;
  return branchWarning + ' “' + selected + '”, ancak soru “' + own[0] + '” usulüne ilişkin görünüyor. Yanıt sorudaki usule göre hazırlandı.';
}
/** Çelişki cümlesini başa, takip türü uyarısını kısa cevabın sonuna ekler; model yazmışsa yinelenmez. */
export function withProcedure(answer: string, question: string, doc: string, selected: Branch): string {
  const kinds = orders(question, doc);
  let text = answer;
  if ((kinds.length > 1 || kinds[0] === openOrder) && !text.toLocaleLowerCase('tr-TR').includes('takip türünü ödeme emrinden kontrol edin')) {
    // Bölümlü yanıtta ilk bölümün sonuna girer; yoksa başka bölümün altında kalırdı.
    const next = text.search(/(?<=\S)\s*\n\n###\s/u);
    text = next > 0 ? text.slice(0, next).trimEnd() + '\n\n' + orderCheck + text.slice(next) : text.trimEnd() + '\n\n' + orderCheck;
  }
  if (lawGap(question) && !text.includes(noLaw)) text = text.trimEnd() + '\n\n' + noLaw;
  const conflict = branchConflict(question, doc, selected);
  return conflict ? conflict + '\n\n' + text : text;
}
