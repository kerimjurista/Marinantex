import { hideQuotes } from '../proofing/style';
import { maskProtected, sameCase } from '../proofing/punctuation';
import { formalForm } from '../proofing/speech';
import { lower } from './sentences';

export type PatternKind = 'harsh' | 'unsure' | 'chatty' | 'vague';
export type Match = { kind: PatternKind; from: number; to: number; advice?: string; /** Emin olunan karşılık; tek tıkla yerine yazılabilir. */ fix?: string };

const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}])';
/** Boşluk her türlü boşluktur; sonu "*" olan söz ek alarak sürer. */
const compile = (text: string) =>
  new RegExp(
    `${START}(?:${text
      .trim()
      .split(/\s*[\n|]\s*/)
      .filter(Boolean)
      .map((item) => item.replace(/\*/g, '\\p{L}*').replace(/ /g, '[ \\u00a0]+'))
      .join('|')})${END}`,
    'gu',
  );
type Rule = { kind: PatternKind; pattern: RegExp; advice?: string; /** Yanlış eşleşmeyi eler. */ keep?: (found: string, text: string, at: number) => boolean };
const rule = (kind: PatternKind, text: string, advice?: string, keep?: Rule['keep']): Rule => ({ kind, pattern: compile(text), advice, keep });

/** Suç ve kurum adları ("dolandırıcılık", "iftira suçu", "yalan tanıklık") davanın konusudur, burada yer almaz. */
const HARSH: Rule[] = [
  rule('harsh', 'yalancının teki|yalancılı* bilinen|yalancı(dır|lar|sın*)?', 'gerçeğe aykırı beyanda bulunan', (_, text, at) => !/^yalancı (?:tanı|şahi)/.test(text.slice(at))),
  rule('harsh', 'yalan söyle*|yalan dolan*|yalana sarıl*|yalana başvur*|yalandan ibaret*|(?:baştan (?:sona|aşağı)|tamamen|külliyen|düpedüz|kuyruklu) (?:yalan|uydurma)*|palavra*|martaval*|maval*|uydurmasyon*|uydurduğu masal*|masal(?:dan|lar)? (?:anlat|öte|ibaret|gibi)*|hikâye anlat*|hikaye anlat*', 'gerçeği yansıtmayan'),
  rule('harsh', 'saçma sapan|saçma(?:dır|lı*)?|saçmala*|abuk sabuk|ipe sapa gelme*|zırva*|safsata*|hezeyan*|herze*|deli saçması*|akıl dışı*|akla ziyan|akıl almaz|akla zarar|aklını yitir*|akıl tutulması*', 'dayanaksız'),
  rule('harsh', 'gülünç*|komik(?:tir|çe|leş*)?|komedi*|trajikomik*|güldürür|güldürmekte*|gülüp geç*|(?:çocuk*|karga*|herkes*|bizi) güldür*|dalga geç*|alay eder*|maskara*|soytarı*|şaklaban*|palyaço*|şarlatan*', 'inandırıcı olmayan'),
  rule('harsh', 'vurdumduymaz*|beleşçi*|kafasından (?:uydur|yaz|senaryo|at)*|bahane(?:dir|den ibaret*)|ucuz (?:bir )?bahane*|hayırsız*|bencil*|sorumsuzca*|derebey*|ukala*|kibirli*|kendini beğenmiş*|terbiye(?:den)? (?:yoksun|nasip|denen)*|baştan savma*|ahlaksız*|ahlaktan yoksun*|ahlaki çöküntü*|namussuz*|şerefsiz*|haysiyetsiz*|onursuz*|karaktersiz*|kişiliksiz*|vicdansız*|insafsız*|merhametsiz*|utanmaz*|utanma duygu*|utanmadan|utanç verici*|yüzsüz*|arsız*|pişkin*|küstah*|terbiyesiz*|edepsiz*|hadsiz*|haddini bil*|saygısızca*|görgüsüz*|kaba saba|nankör*|kalleş*|hain(?:ce|dir|ler)?|alçak(?:ça|tır|lar|lı*)|adi (?:insan|herif)*|rezil*|rezalet*|kepaze*|pespaye*|iğrenç*|mide bulandır*|tiksin*|ikiyüzlü*|iki yüzlü*|sinsi*|kurnaz*|uyanık geçin*|fırsatçı*|açgözlü*|aç gözlü*|doymak bilme*|gözü doyma*|asalak*|parazit*|sülük gibi'),
  rule('harsh', 'sahtekâr*|sahtekar*|düzenbaz*|üçkâğıt*|üçkağıt*|hilekâr*|hilebaz*|madrabaz*|dümen çevir*|katakulli*|tezgâh kur*|çevirdiği dolap*|dolap çevir*|ayak oyun*|ali cengiz*|oyuna getir*|ayakta uyut*|kandırıkçı*|göz boya*|kılıf (?:uydur|bul)*', 'gerçeği gizlemeye yönelik'),
  rule('harsh', 'aptal*|ahmak*|salak*|gerizekâlı*|geri zekâlı*|geri zekalı*|gerizekalı*|budala*|embesil*|cahil(?:ce|dir|ler|li*)|kara cahil*|akılsız*|beyinsiz*|kafasız*|kıt akıllı*|deli gibi|manyak*|ruh hastası*|psikopat*|hasta ruhlu*|beceriksiz*|işe yaramaz*|zavallı*'),
  rule('harsh', '(?:insan|avukat|adam|hukukçu|tanık|bilirkişi) (?:müsvedde|bozuntu|kılıklı)*|sözde (?:avukat|hukukçu|uzman|bilirkişi|tanık|delil)*|güya|sözüm ona|bu (?:herif|zat|mahluk|yaratık|kadın bozuntusu)*|herif*|herifçioğl*|it kopuk*|köpek gibi|hayvan gibi|domuz gibi|eşkıya*|haydut*|soysuz*|serseri*|çapulcu*'),
  rule('harsh', 'nasibini alma*|yoksun bir (?:zihniyet|anlayış)*|cebini (?:doldur|düşün)*|cebe indir*|ceplerine indir*|gözünü (?:para|hırs) bürü*|para hırs*|çıkar peşinde*|babasının (?:çiftli|mal|tapulu)*|kendini (?:kral|padişah|ağa|bir şey) san*|kral san*|gözlerini (?:kapat|yum)*|kör (?:ve|mü|kesil)*|işine gelen*|işine gelmey*|karnımız tok*|karnı tok*|pes doğrusu|pes artık|ibretlik*|ibret verici*|skandal*|fecaat*|ayıptır|ayıp etmi*|yazıklar olsun|yazık ki|hangi yüzle|ne yüzle|utanma* (?:kalma|yok)*|insanlıktan (?:nasib|çık)*|insanlık dışı*|insanlığa sığma*|vicdana sığma*|kan emici*|kan emen*|bu kadarı(?:na|nı)? (?:da )?(?:pes|görülmemi|fazla)*|yüzü kızarma*|yüz karası*|akıl hocalı*|şov yap*|tiyatro (?:oyna|çevir)*|timsah gözyaş*|ağlama numara*|numara yap*|hor gör*|aşağıla*|tersleyen|tersleyip|terslem*'),
];

const UNSURE: Rule[] = [
  // Kişinin kendi kestirimi: hangi fiille söylenirse söylensin birinci kişi ekiyle tanınır.
  rule('unsure', '(?:sanı|zannedi|tahmin edi|umu|varsayı|düşünü|hissedi|sezinli|inanı)y?(?:yor|or)(?:um|uz|dum|duk)|sanır(?:ım|ız|sam|sak)|zannedersem|zannımca|umarım|umarız|diye umu*|galiba|heralde|sanki|muhtemelen|büyük (?:ihtimalle|olasılıkla)|belki(?: de)?|kim bilir|bence|bana (?:kalırsa|göre)|bize (?:kalırsa|göre)|kanımca|kanaatimce ama|aklımda kaldığı kadarıyla|hatırladığım kadarıyla|yanılmıyorsam|yanılmıyorsak|yanlış hatırla*|bildiğim kadarıyla|bildiğimiz kadarıyla|duyduğum* kadarıyla|gibi (?:görünü|geliyo|geldi|duruyo|hissed)*|olsa gerek*|olabilir de olmayabilir de|öyle ya da böyle|orasını bile*'),
  rule('unsure', '(?:öyle )?anlaşılıyor ki|anlaşılan o ki|(?:büyük )?(?:bir )?(?:ihtimal|olasılık)(?=\\s+(?!dahil|dâhil|hesab|içinde|dışı)\\p{L})|(?:ihtimal|olasılık|tahmin|zann|fikr|kanı|görüş)(?:im|ım|ımız|imiz)(?:ce|ca)|tahminimce|tahminimizce|tahminen|muamma*|meçhul*|kimse bilm*|sanılır ki|demek ki|her ne hikmetse|(?:tam |pek )?emin değil*|bilemiyor*|bilemem*|bilmiyor(?:um|uz)|kestiremiyor*|garanti (?:veremem|veremeyiz|edemem|edemeyiz)*|(?:bir )?fikrimiz yok|(?:bir )?fikrim yok|bir şey diyeme*'),
];

/** Cümlede rakam yoksa tarih, süre ve tutar eksiktir. */
const VAGUE: Rule[] = [
  rule('vague', 'uzunca (?:bir )?(?:süre|zaman|müddet)*|(?:bir|hayli) (?:müddet|zaman)|müsait (?:bir )?(?:vakit|vakt|zaman)*|münasip bir (?:zaman|vakit|vakt)*|(?:çok|epey|hayli) (?:sonra|önce)|bir vakitler|ertesi (?:gün|hafta|ay|yıl)(?=\\s+(?:falan|filan))|günlerden bir gün|kaç (?:aydır|gündür|yıldır|zamandır|senedir)|(?:aylar|yıllar|günler|haftalar|seneler)(?:dır|dir|ca|ce)|geçenlerde|geçen(?:lerde)? bir gün|bir ara(?:lar)?|bir gün(?! (?:bile|içinde|önce|sonra|süre))|bir süre (?:önce|sonra|geç)*|uzun (?:süre|zaman)(?:dır|dan beri)|uzun (?:süre|zaman) önce|(?:geçen|o|bu) (?:yıl|sene|ay|hafta)(?:ın|nin)? (?:başların|ortaların|sonların)*(?: doğru)?|yaza doğru|kışa doğru|bir zamanlar|zamanında (?:bir|çok)|vakti zamanında|yakın(?:da|larda| zamanda)|ileride bir|en kısa (?:zamanda|sürede)|bir an önce|ilk fırsatta|(?:birkaç|bir iki|üç beş) (?:gün|hafta|ay|yıl|sene|kez|kere|defa)*', 'tarih veya süre yazın'),
  rule('vague', 'arada sırada|arada bir|ara sıra|zaman zaman|bazen|kimi zaman|birkaç (?:kişi|müşteri|tanık|komşu|arkadaş|işçi|insan)*|haddi hesabı*|doğru düzgün|ciddi (?:anlamda|ölçüde|şekilde)|önemli ölçüde|büyük oranda|(?:başka )?(?:birçok|bir çok|pek çok|çok sayıda|çeşitli|kimi) (?:kişi|insan|kimse|müşteri|yer|kez|kere|defa|firma)*|bir miktar*|biraz para*|(?:hayli|epey|epeyce|bayağı|baya|oldukça|çok) (?:yüksek|para|zarar|masraf|borç|fazla|büyük (?:zarar|bir zarar|para))*|hayli|epey|epeyce|aşağı yukarı|kabaca|az çok|şu kadar|ciddi (?:miktar|tutar|rakam|para|zarar)*|yüklü (?:miktar|para|bir para)*|dünyanın parası*|tonla*|bir ton(?! (?:ağırlı|yük))|bir dünya (?:para|borç|masraf)|bir sürü|bir yığın|birtakım*|bazı (?:kişi|kimse|insan|yer|belge|ödeme|evrak)*|şu bu|falan* filan*|falan|filan|vesaire|ve benzeri şeyler|bir şeyler*|sağa sola|öteki beriki|bir yerler*|birileri*', 'kim, ne kadar veya hangisi olduğunu yazın'),
];

const CHATTY: Rule[] = [
  // Konuşmada yutulan ekler: "açmıyo", "gidicem", "vericez", "yazıcam", "napıyosun".
  rule('chatty', '\\p{L}{2,}(?<!s|ks)[ıiuü]yo(?:lar|m|n|z|sun|sunuz|du|muş)?|\\p{L}{2,}(?:[ıiuü]c[ae]|[ae]c[ae])(?:m|z|n|ksın|kmış)(?<!patlıcan|babacan|afacan|heyecan)|di[iy]?l|deil|diyo*|bi|bişe*|napı*|napa*|napt*|nası|nerde|burda|şurda|orda|ordan|burdan|şöyle ki ya|heralde|herkez|yaa+|valla*|vallaha|vallahi|billahi|ya(?= (?:işte|da ?ne|sen|siz|hallet))|hallederiz|hallederim|inşallah|maşallah|allah aşkına|allah için|allah bilir'),
  rule('chatty', 'ya kardeşim|uğraştırma*|tüy(?:dü|erdi|müş)*|kardeşim|arkadaşım|hadi|haydi|billa|velhasıl*|lafın kısası|açıkçası|doğrusu|ne yazık|şok ol*|şoke ol*|yeter artık|bu iş bizde|o iş bizde|adamlar|herifler|takmıyor*|takmaz*|takma(?:dı|mış|yın)*|umursa*|iplem*|hani|neyse(?! ki)|tamam mı|he mi|di mi|değil mi ama|abi|abla|kanka|hocam|canım|öptüm|kolay gelsin|selamlar|görüşürüz|merak etme*|boş ver*|boşver*|acayip*|şahane*|süper|müthiş*|berbat*|felaket bir|kafa* (?:boz|ütüle|patlat)*|kafayı (?:boz|ye|tak)*|kafasına göre|laf (?:anlat|sok|ebe|ol)*|lafı (?:dolandır|uzat)*|laf|kazık (?:at|ye)*|kazıkla*|sıkıntı yok|sorun yok|bunald*|canım(?:ız)? (?:çık|sıkıl)*|canımıza tak*|bıkt*|illallah*|patladı(?:k|m)|ne desek boş*|um(?:u)?r(?:unda|umda|umuzda)*|bakmışız|bir baktı*|(?:tak|çat|pat|pat diye|küt) diye|habire|ha bire|ha bugün ha yarın|arayıp sorma*|kapı* (?:gidiyor|dayan)*|işin içinden çık*|baş(?:ımı|ımızı) (?:ağrıt|belaya|yak|şişir)*|göz göre göre|resmen (?:ben|biz|kandır|dalga|soy)*|kafadan'),
];

export const HEARSAY = '“-mıştır” veya “-dı”';
/** Sözün kendisine değil kuruluşuna bakan kurallar; sözlükte olmayan söyleyişleri de yakalar. */
const SHAPES: Rule[] = [
  // "sorumsuzluk abidesi", "bu kadar bencil insan", "tam bir komedi örneği"
  rule('harsh', '\\p{L}{4,} (?:abide|timsal|numune|kumkuma|şampiyon|uzmanı kesil)*|(?:bu kadar|böylesine|böylesi|bu denli|bunca) \\p{L}{4,} (?:insan|adam|kadın|kişi|avukat|tip|anlayış)*|bu (?:tipler|adamlar|güruh|zümre)(?:in|ın|e|a|i|ı)?|\\p{L}{4,} denen şey*'),
  // Bitirme eki olmayan "-mış": "yollamış.", "geleceklermiş." Resmî anlatım "-mıştır" veya "-dı" ister.
  { kind: 'chatty', pattern: /(?<!\p{L})(?!(?:alt|yet|gü|geç|ye|kü)m[ıiuü]ş)\p{L}{2,}m[ıiuü]ş(?:l[ae]r)?(?=[ \u00a0]*[.!…]+["”’)]*(?:\s|$))/gu, advice: HEARSAY },
];
/** Yinelenince alay veya sıradan söz olmayan ikilemeler. */
const PLAIN_PAIRS = new Set('adına ayrı tek teker sık yavaş açık adım ağır yer zaman kat tane sıra bölüm kısım madde satır grup parça gün hafta ay yıl kelimesi kendi çeşit başka uzun tekrar peş ard birer ikişer üçer beşer onar değişik derece aşama fasıl bent sayfa dosya cümle sözcük kelime harf kuruş kalem kapı ev sokak saat dakika hızlı usul usulca olmaz için evet hayır'.split(' '));
const PAIR = /(?<!\p{L})(\p{L}{3,})[ \u00a0]+\1(?!\p{L})/gu;

const LETTERS = /(\p{L})\1{2,}/gu;
const MARKS = /[!?]{2,}|(?<=\p{L}[^\n.?]*)[!](?=\s|$)/gu;
const SMILE = /(?<![\p{L}\p{N}])[:;]-?[)(DPp](?![\p{L}\p{N}])|[\u{1F300}-\u{1FAFF}]|[☹☺❤]/gu;

/** "Roma III" ve "www" üç harf yinelemesi değildir. */
const stretched = (text: string) => !/^[ıivxlcwm]+$/.test(text);
const NUMBER = /\p{N}|(?<!\p{L})(?:iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|yüz|bin|milyon)(?!\p{L})/u;

/** Söz kalıpları; tırnak içi başkasının sözüdür, bakılmaz. Çakışanların uzunu kalır. */
export function matchPatterns(source: string): Match[] {
  const visible = hideQuotes(maskProtected(source));
  const text = lower(visible);
  const found: Match[] = [];
  for (const { kind, pattern, advice, keep } of [...HARSH, ...UNSURE, ...VAGUE, ...CHATTY, ...SHAPES]) {
    for (const { index, 0: part } of text.matchAll(pattern)) {
      if (!part.trim() || (keep && !keep(part, text, index))) continue;
      if (kind === 'vague' && NUMBER.test(sentenceAt(text, index))) continue;
      const formal = advice || kind !== 'chatty' ? undefined : formalForm(part.trimEnd());
      const to = index + part.trimEnd().length;
      found.push({ kind, from: index, to, advice: advice ?? formal, ...(formal ? { fix: sameCase(source.slice(index, to), formal) } : {}) });
    }
  }
  for (const { index, 0: part, 1: word } of text.matchAll(PAIR)) if (!PLAIN_PAIRS.has(word!)) found.push({ kind: 'chatty', from: index, to: index + part.length });
  for (const { index, 0: part } of text.matchAll(LETTERS)) if (stretched(wordAt(text, index))) found.push({ kind: 'chatty', from: index, to: index + part.length });
  for (const { index, 0: part } of visible.matchAll(MARKS)) {
    if (!/\p{Ll}/u.test(visible)) continue;
    const asked = part.includes('?');
    // Cümle küçük harfle sürüyorsa ("Hayır! dedi") nokta konamaz.
    const ends = /^["”’)]*\s*(?:$|[\p{Lu}\p{N}“"(])/u.test(visible.slice(index + part.length));
    found.push({ kind: 'chatty', from: index, to: index + part.length, advice: asked ? 'tek işaret' : 'nokta', ...(asked ? { fix: '?' } : ends ? { fix: '.' } : {}) });
  }
  for (const { index, 0: part } of visible.matchAll(SMILE)) found.push({ kind: 'chatty', from: index, to: index + part.length });
  const kept: Match[] = [];
  for (const item of found.sort((a, b) => b.to - b.from - (a.to - a.from))) if (!kept.some((other) => item.from < other.to && other.from < item.to)) kept.push(item);
  return kept.sort((a, b) => a.from - b.from);
}

const wordAt = (text: string, at: number) => /[\p{L}]*$/u.exec(text.slice(0, at))![0] + /^[\p{L}]*/u.exec(text.slice(at))![0];
function sentenceAt(text: string, at: number): string {
  const start = Math.max(text.lastIndexOf('. ', at), text.lastIndexOf('\n', at)) + 1;
  const end = text.slice(at).search(/[.!?](?:\s|$)/);
  return text.slice(start, end < 0 ? undefined : at + end);
}
