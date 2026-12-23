import { lowerSame, places } from './names';

// Kişi adı sayılmayan mahkeme, kurum, kanun ve hukuk ifadeleri.
export const courts =
  '(?:icra|asliye|sulh|ağır ceza|iş|aile|idare|vergi|tüketici|kadastro|fikri|bölge)(?: (?:hukuk|ceza|ticaret|adliye|idare|ve|sınai|haklar))*(?: (?:mahkeme|h[âa]kimli|müdürlü|daire|savcılı))\\p{L}*';
export const offices =
  '(?:büyükşehir )?belediye(?:si|sine|sinin|sinden|)|valiliği|kaymakamlığı|barosu|adliyesi|(?:il |ilçe )?emniyet müdürlüğü|cumhuriyet (?:baş)?savcılığı|defterdarlığı|ticaret (?:ve sanayi )?odası|ticaret sicili(?: müdürlüğü)?|tapu müdürlüğü|(?:\\d+\\. )?noterliği|bölge müdürlüğü|büyükşehir';
const publicBodies =
  '(?:sosyal güvenlik|gelir idaresi|rekabet|türk patent(?: ve marka)?|bilgi teknolojileri(?: ve iletişim)?|kişisel verileri koruma|sermaye piyasası|bankacılık düzenleme(?: ve denetleme)?|türkiye iş|kamu ihale|kamu denetçiliği|arabuluculuk daire) (?:kurumu|kurulu|başkanlığı)\\p{L}*|adli tıp kurumu\\p{L}*|(?:adalet|içişleri|hazine ve maliye|ticaret|çalışma ve sosyal güvenlik|sağlık|milli eğitim|çevre,? şehircilik(?: ve iklim değişikliği)?|sanayi ve teknoloji|ulaştırma(?: ve altyapı)?|tarım ve orman) bakanlığı\\p{L}*|avrupa insan hakları (?:mahkemesi|sözleşmesi)\\p{L}*|türkiye (?:cumhuriyeti|büyük millet meclisi|barolar birliği)\\p{L}*|(?:tüketici|ilçe tüketici|il tüketici) hakem heyet\\p{L}*';
const statutes =
  '(?:avukatlık|kooperatifler|tebligat|harçlar|noterlik|kat mülkiyeti|tapu|kadastro|çek|bankacılık|sigortacılık|deniz iş|basın(?: iş)?|fikir ve sanat eserleri|sınai mülkiyet|karayolları trafik|sosyal sigortalar ve genel sağlık sigortası|amme alacaklarının tahsil usulü hakkında|arabuluculuk|iş mahkemeleri|iş sağlığı ve güvenliği|imar|belediye|vergi usul|gelir vergisi|kurumlar vergisi|katma değer vergisi|damga vergisi|elektronik ticaret|türk medeni|türk borçlar|türk ceza|türk ticaret) kanun\\p{L}*';
// Ad veya soyadı da olabilen sözcükler (Eylül, Kasım, Özel) listeye alınmaz.
// Bu ifadeler kişi adı değildir. Küçük harfe çevrilir; böylece sunucudaki ad kuralına da takılmaz.
const words =
  '(?:ödeme|icra|tahliye) emr\\p{L}*|örnek no|vergi (?:no|numarası|dairesi|kimlik)\\p{L}*|h[âa]kimli\\p{L}*|takip\\p{L}*|vergi ceza\\p{L}*|ihbarname\\p{L}*|(?:idari )?para ceza\\p{L}*|idari yaptırım\\p{L}*|bilirkişi\\p{L}*|hakem heyet\\p{L}*|ihtiyati (?:haciz|haczi|tedbir)\\p{L}*|kambiyo senet\\p{L}*|türk lirası|karşı taraf\\p{L}*|itiraz eden\\p{L}*|vekil eden\\p{L}*|kiraya veren\\p{L}*|davacı\\p{L}*|davalı\\p{L}*|alacaklı\\p{L}*|borçlu\\p{L}*|kiracı\\p{L}*|kiralayan\\p{L}*|şüpheli\\p{L}*|sanık|sanığ\\p{L}*|müşteki\\p{L}*|mağdur\\p{L}*|tanık|tanığ\\p{L}*|işçi\\p{L}*|işveren\\p{L}*|kefil\\p{L}*|keşideci\\p{L}*|lehtar\\p{L}*|muhatap|vekil\\p{L}*|avukat\\p{L}*|sayın|taraf(?:lar)?\\p{L}*|konu(?:su)?|delil\\p{L}*|açıklama\\p{L}*|olay\\p{L}*|sonuç|netice|istem|talep\\p{L}*|ek(?:ler)?|tarih\\p{L}*|tebliğ\\p{L}*|karar(?:ı|ın)?|dosya\\p{L}*|esas|no|numara\\p{L}*|tutar\\p{L}*|toplam|bedel\\p{L}*|faiz\\p{L}*|borç|borcu|asıl|alacak|alacağı|takip|takibi|takibin|sözleşme\\p{L}*|fatura\\p{L}*|ek raporu|rapor\\p{L}*|mahkeme\\p{L}*|dilekçe\\p{L}*|itiraz\\p{L}*|cevap|dava|davası|hukuki|sebep\\p{L}*|neden\\p{L}*|tutanak|tutanağı|kira|cezası|kanun\\p{L}*|madde\\p{L}*|tl|telefon\\p{L}*|tel|gsm|cep|faks|adres\\p{L}*|e-posta|iban|tckn|kimlik|ad|adı|soyad|soyadı|unvan|unvanı|imza|sayfa|ayrıca|ancak|bunun|buna|bu|söz|öte|yandan|sonra|önce|daha|eğer|fakat|çünkü|dolayısıyla|nitekim|zira|her|tüm|bütün|ilgili|bay|bayan|av|dr|prof|doç|uzm|bey(?:e|i|in|den|de|le)?|hanım(?:a|ı|ın|dan|da|la)?|genel müdür\\p{L}*|genel kurul\\p{L}*|(?:genel|özel) hükümler|yönetim kurulu\\p{L}*|teslim|kabul|ödeme|ödemeler|ödenen|hesap|banka|vade|gecikme|temerrüt|ilamsız|ilamlı|haciz|noter|ihtarname|protokol|kat|daire|blok|kapıda|peşin|nakit|havale|adet|birim|fiyat\\p{L}*|kdv|ürün\\p{L}*|hizmet\\p{L}*|mal|sipariş\\p{L}*|irsaliye\\p{L}*|ile|ve|veya|için|göre';
// Soru başlıklarında sık geçen hukuk kavramları.
const concepts =
  'avrupa birliği\\p{L}*|avrupa konseyi\\p{L}*|(?:kıdem|ihbar|manevi|maddi|kötü niyet|kötüniyet|destekten yoksun kalma|işe başlatmama) tazminat\\p{L}*|tazminat\\p{L}*|aile konut\\p{L}*|şerh\\p{L}*|(?:anonim|limited|kollektif|komandit|adi) (?:şirket|ortaklı[kğ])\\p{L}*|şirket\\p{L}*|(?:medeni|ceza|idari|özel|kamu|borçlar|eşya|miras|aile|iş|ticaret|icra|vergi|tüketici|sigorta|anayasa|milletlerarası özel)(?: (?:ve iflas|muhakemesi|yargılama|usul[üu]?|genel))? hukuk\\p{L}*|hukuk\\p{L}*|(?:kasten|taksirle) (?:yaralama|öldürme)\\p{L}*|yaralama\\p{L}*|dolandırıcılı\\p{L}*|hırsızlı\\p{L}*|hakaret\\p{L}*|tehdit\\p{L}*|güveni kötüye kullanma\\p{L}*|suç\\p{L}*|(?:anlaşmalı|çekişmeli) boşanma\\p{L}*|boşanma\\p{L}*|velayet\\p{L}*|(?:iştirak|yoksulluk|tedbir) nafakası\\p{L}*|nafaka\\p{L}*|miras(?:çı|ın|ı)?\\p{L}*|tenkis|vasiyetname\\p{L}*|mal rejimi\\p{L}*|mal paylaşımı\\p{L}*|islah|ıslah|istinaf\\p{L}*|temyiz\\p{L}*|(?:zorunlu |dava şartı )?arabulucu\\p{L}*|uzlaştırma\\p{L}*|uzlaşma\\p{L}*|(?:hak düşürücü|zamanaşımı) süre\\p{L}*|zamanaşımı\\p{L}*|süre(?:si|ler)?\\p{L}*|işe iade\\p{L}*|yıllık izin|izin ücret\\p{L}*|fazla (?:mesai|çalışma)\\p{L}*|haklı (?:neden|fesih)\\p{L}*|geçerli (?:neden|fesih)\\p{L}*|fesih|feshi\\p{L}*|feshedilir|tahliye\\p{L}*|artış\\p{L}*|menfi tespit\\p{L}*|istirdat\\p{L}*|tespit\\p{L}*|tasarrufun iptali\\p{L}*|iptal\\p{L}*|ortaklığın giderilmesi\\p{L}*|kat karşılığı inşaat|(?:satış|eser|vekalet|vekâlet|hizmet|iş|kira) sözleşme\\p{L}*|ayıplı (?:mal|hizmet|ifa)\\p{L}*|cezai şart\\p{L}*|sebepsiz zenginleşme\\p{L}*|haksız (?:fiil|rekabet|fesih)\\p{L}*|görevli|yetkili|yetki\\p{L}*|görev\\p{L}*|usul\\p{L}*|nasıl|nedir|nelerdir|hangi|kimdir|neden|hakkında|kapsamında|uyarınca|başvuru\\p{L}*|bireysel başvuru\\p{L}*|ihtarname\\p{L}*|kişisel veri\\p{L}*';
export const known = new RegExp(
  '(?<![\\p{L}\\[-])(?:(?:(?:' + places + ')[ \\t]+)*(?:' + [publicBodies, statutes, courts, offices, concepts, words].join('|') + '))(?![\\p{L}-])',
  'gu',
);
export const placeBeforeCourt = new RegExp('(?<!\\p{L})(?:' + places + ')(?:[ \\t]+(?:' + places + '))*(?=[ \\t]+(?:\\d{1,2}\\.[ \\t]*)?(?:' + courts + '|' + offices + '))', 'gu');

/** Ad dizisinin başındaki taraf sıfatı veya genel sözcükler. */
export function leading(name: string) {
  let end = 0;
  for (const match of lowerSame(name).matchAll(known)) {
    if (name.slice(end, match.index).trim()) break;
    end = match.index! + match[0].length;
  }
  return name.slice(0, end + (/^\s*/.exec(name.slice(end))![0].length || 0));
}
