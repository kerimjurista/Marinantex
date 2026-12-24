/**
 * Yapay zekâ yazısında sık görülen işaretleri arar. Metin tarayıcıdan çıkmaz, yapay zekâ kullanılmaz.
 * Sonuç bir kanıt değildir: insan da bu sözleri kullanır, düzeltilmiş yapay zekâ metni de hiç iz taşımayabilir.
 * İşaretlerin kaynağı Vikipedi'nin "Signs of AI writing" listesidir; sözler Türkçe karşılıklarına uyarlandı.
 */
export type AiSignKind = 'leftover' | 'markup' | 'blank' | 'contrast' | 'emphasis' | 'filler' | 'opening' | 'vague' | 'triple' | 'manner' | 'dash' | 'linkers' | 'labels' | 'rhythm' | 'emoji';
/** `paragraph` ve aralık, verilen paragraf listesine göredir. */
export type AiSign = { kind: AiSignKind; paragraph: number; from: number; to: number };
export type AiLevel = 'short' | 'none' | 'some' | 'strong' | 'certain';
export type AiReport = { level: AiLevel; words: number; signs: AiSign[] };

export const AI_SIGNS: Record<AiSignKind, { title: string; why: string; advice: string; weight: number }> = {
  leftover: { title: 'Sohbet robotundan kalan söz', why: 'Bu söz veya işaret metnin değil, robotun yanıtının parçasıdır.', advice: 'Belgeden silin.', weight: 0 },
  markup: { title: 'Markdown işareti', why: 'Yıldız ve kare işaretleri, sohbet robotundan yapıştırılan metinde biçim yerine kalır.', advice: 'İşaretleri silin.', weight: 1.5 },
  blank: { title: 'Doldurulmamış alan', why: 'Köşeli ayraç içindeki yer, hazır taslaktan kalmış görünüyor.', advice: 'Gerçek bilgiyi yazın.', weight: 1 },
  contrast: { title: '“Yalnızca … değil, aynı zamanda …”', why: 'Yapay zekânın en çok yinelediği cümle kalıbıdır.', advice: 'Asıl söylemek istediğinizi düz cümleyle yazın.', weight: 2.5 },
  emphasis: { title: 'İçi boş vurgu', why: 'Önemli olduğunu söylüyor ama nedenini göstermiyor.', advice: 'Cümleyi çıkarın veya somut bir olgu yazın.', weight: 1.6 },
  filler: { title: 'Dolgu giriş sözü', why: 'Cümleye bilgi katmayan, yapay zekânın sık kullandığı bir giriş.', advice: 'Sözü silin, cümleye doğrudan başlayın.', weight: 1.6 },
  opening: { title: 'Genel geçer giriş', why: 'Konuya girmeden çağdan veya değişen dünyadan söz ediyor.', advice: 'İlk cümlede olayı veya soruyu söyleyin.', weight: 2.2 },
  vague: { title: 'Kaynağı belirsiz dayanak', why: 'Kimin söylediği belli değil.', advice: 'Kararın, kitabın veya kişinin adını yazın.', weight: 1.4 },
  triple: { title: 'Üçlü sıralama', why: 'Üç benzer niteliği art arda dizmek yapay zekâda alışkanlıktır.', advice: 'Yalnız gerekeni bırakın.', weight: 1 },
  manner: { title: '“… bir şekilde” yinelemesi', why: 'Aynı kalıp kısa aralıklarla yineleniyor.', advice: '“Doğru bir şekilde” yerine “doğru” yazın.', weight: 0.7 },
  dash: { title: 'Uzun tire', why: 'Türkçede ara söz için çoğu kez virgül veya ayraç kullanılır; yapay zekâ uzun tireyi sever.', advice: 'Virgül veya ayraç kullanın.', weight: 1 },
  linkers: { title: 'Her cümlede bağlayıcı söz', why: 'Cümlelerin çoğu “ayrıca, bu bağlamda, öte yandan” gibi sözlerle başlıyor.', advice: 'Bağlantı zaten açıksa bu sözleri silin.', weight: 0.8 },
  labels: { title: 'Başlıklı madde dizisi', why: 'Art arda “Başlık: açıklama” satırları sohbet robotu yanıtlarının yaygın biçimidir.', advice: 'Düz paragraf yazmayı deneyin.', weight: 0.8 },
  rhythm: { title: 'Hep aynı uzunlukta cümleler', why: 'İnsan yazısında kısa ve uzun cümleler karışıktır.', advice: 'Bazı cümleleri kısaltın veya birleştirin.', weight: 1 },
  emoji: { title: 'Emoji', why: 'Hukuki metinde beklenmez, sohbet robotları başlık ve maddelere ekler.', advice: 'Silin.', weight: 1.5 },
};

const S = '(?<![\\p{L}\\p{N}])';
const find = (body: string) => new RegExp(S + body, 'gu');
/** Bütün kalıplar küçük harfe çevrilmiş metinde aranır. */
const PHRASES: Array<[AiSignKind, RegExp]> = [
  ['leftover', /(?:oaicite|contentreference|turn\d+(?:search|view|news)\d+|utm_source=(?:chatgpt|openai|copilot)[\w.]*|【\d+†[^】]*】|\[cite(?:_start|:[^\]]*)?\])/gu],
  ['markup', /\*\*[^*\n]+\*\*|^#{1,5} (?=\p{L})|^```.*/gu],
  ['leftover', /^(?:elbette|tabii ki|tabii|kesinlikle|memnuniyetle|harika(?: bir soru)?)!/gu],
  ['leftover', /^(?:elbette[!,.]? )?(?:işte|aşağıda) [^.!?\n]{0,60}(?:taslağı|taslağınız|taslak|örneği|dilekçeniz|metniniz|metin|versiyonu|hâli|hali)[^.!?\n]{0,20}:$/gu],
  ['leftover', find('umarım [^.!?\\n]{0,50}(?:yardımcı ol|işinize yara|faydalı ol)\\p{L}*')],
  ['leftover', find('bir yapay zek[aâ] (?:dil )?(?:modeli|asistanı)(?: olarak)?')],
  ['leftover', find('(?:isterseniz|dilerseniz|arzu ederseniz|istersen)[^.!?\\n]{0,90}(?:yapabilirim|hazırlayabilirim|uyarlayabilirim|ekleyebilirim|düzenleyebilirim|kısaltabilirim|yazabilirim|bana bildir\\p{L}*|bana söyle\\p{L}*)')],
  ['leftover', find('(?:son )?bilgi (?:güncelleme|kesim) tarihim\\p{L}*')],
  ['blank', /\[(?:[^\]\n]{0,30} )?(?:ad|adı|adınız|isim|soyad|soyadı|soyadınız|tarih|tarihi|adres|adresi|tutar|miktar|numarası|no|şehir|mahkeme|il|ilçe|unvan|unvanı|imza)(?:\/[^\]\n]{1,20})?\]/gu],

  ['contrast', find('(?:yalnızca|yalnız|sadece|salt)(?=\\s)[^.!?\\n]{2,110}?(?:değil(?:dir)?|kalma(?:z|yıp|makta(?:dır)?|mış(?:tır)?|dı))[,;]?\\s[^.!?\\n]{0,40}?(?:aynı zamanda|bunun yanı sıra|bunun ötesinde)')],
  ['contrast', find('(?:mesele|konu|sorun|amaç|asıl mesele)(?: ise)? (?:yalnızca |sadece )?[^.!?;\\n]{3,60} değil(?:dir)?[;,–—:] ')],
  ['contrast', find('(?:yalnızca|sadece) [^.!?;\\n]{3,80} değil(?:dir)?; ')],

  ['emphasis', find('(?:önemli|kritik|hayati|merkezi|belirleyici|kilit|büyük) (?:bir )?rol oyna\\p{L}*')],
  ['emphasis', find('(?:büyük|kritik|hayati|özel|ayrı bir) (?:bir )?önem (?:taşı|arz et|arz ed)\\p{L}*')],
  ['emphasis', find('(?:hayati|kritik|büyük) (?:bir )?öneme sahip\\p{L}*')],
  ['emphasis', find('(?:önemini|gerekliliğini) (?:bir kez daha )?(?:vurgula|gözler önüne ser|ortaya koy)\\p{L}*')],
  ['emphasis', find('(?:bir )?dönüm noktası\\p{L}*')],
  ['emphasis', find('(?:vazgeçilmez|ayrılmaz) (?:bir )?(?:parça|unsur|araç|rol)\\p{L}*')],
  ['emphasis', find('temel taş(?:ı|ları)\\p{L}*')],
  ['emphasis', find('gözler önüne ser\\p{L}*')],
  ['emphasis', find('yeni bir (?:boyut|ivme|soluk) kazan\\p{L}*')],
  ['emphasis', find('(?:çok boyutlu|bütüncül) bir (?:yaklaşım|bakış)\\p{L}*')],
  ['emphasis', find('bir (?:köprü|iletişim köprüsü|yol haritası|pusula)\\p{L}*')],
  ['emphasis', find('kapı(?:sını|larını) arala\\p{L}*')],
  ['emphasis', find('(?:umut verici|dikkat çekici) (?:bir )\\p{L}+')],
  ['emphasis', find('(?:önemli|kritik|büyük|anlamlı) (?:bir )?(?:katkı(?:lar)? s(?:ağla|un)|avantaj(?:lar)? s(?:ağla|un)|adım(?:dır|ı temsil)|güvence niteliği)\\p{L}*')],
  ['emphasis', find('(?:kültürünün|anlayışının|ilkesinin|değerlerin(?:in)?|yaklaşımının) (?:bir )?(?:yansıması|göstergesi)\\p{L}*')],
  ['emphasis', find('(?:en )?(?:kritik|hassas|önemli) (?:ve en \\p{L}+ )?(?:konularından|boyutlarından|unsurlarından|aşamalarından|adımlarından) biri\\p{L}*')],
  ['emphasis', find('(?:başarının|başarılı [^.!?\\n]{2,30}) anahtarı\\p{L}*')],
  ['emphasis', find('(?:adaletin|hakkaniyetin) (?:tesis edilmesi|sağlanması|tecelli etmesi) adına')],

  ['filler', find('(?:unutulmamalıdır|unutmamak gerekir|unutulmaması gerekir|belirtmek gerekir|belirtmekte fayda var(?:dır)?|vurgulamak gerekir|altını çizmek gerekir|söylemek mümkündür|ifade etmek gerekir|önemle belirtmek gerekir) ki')],
  ['filler', find('önemli olduğunu belirtmek gerekir')],
  ['filler', find('(?:kısacası|özetle|özetlemek gerekirse|sonuç olarak),')],
  ['filler', find('bu (?:yazıda|makalede|rehberde|içerikte)[^.!?\\n]{3,140}(?:ele alacağız|inceleyeceğiz|değineceğiz|açıklayacağız)')],
  ['filler', find('peki,? [^.!?\\n]{3,80}\\?')],
  ['filler', find('(?:derinlemesine|detaylı bir şekilde|kapsamlı bir şekilde|bütüncül bir (?:yaklaşımla|bakış açısıyla)) (?:incele|ele al|değerlendir)\\p{L}*')],
  ['opening', find('(?:günümüzün|günümüz|çağımızın) (?:[^.!?\\n]{0,40})(?:dünyasında|çağında|koşullarında|ortamında)')],
  ['opening', find('(?:hızla (?:değişen|gelişen|dijitalleşen)|(?:baş döndürücü|büyük) bir hızla (?:geliş|değiş)\\p{L}*|dijital çağ\\p{L}*|her zamankinden daha \\p{L}+)')],
  ['vague', find('(?:(?:bazı |birçok |pek çok )?uzman(?:lar|lara göre|ların)|araştırmalar (?:da )?göster\\p{L}*|yapılan (?:birçok )?çalışmalar göster\\p{L}*|birçok kaynak\\p{L}*|genel kabul gören görüşe göre)(?!\\p{L})')],
  ['triple', find('\\p{L}{3,}, \\p{L}{3,} ve \\p{L}{3,} (?:bir )?(?:şekilde|biçimde|yapı|yaklaşım|süreç|ortam|çözüm|hizmet|sistem|yürütül|destek)\\p{L}*')],
  ['triple', find('(\\p{L}{3,}) [^\\s,.]+, \\1 [^\\s,.]+ ve \\1 [^\\s,.]+')],
  ['manner', find('\\p{L}{3,} bir (?:şekilde|biçimde)')],
  ['dash', /(?<=[\p{L}\p{N}”"’)] ?)—(?= ?\p{L})/gu],
  ['emoji', /\p{Emoji_Presentation}/gu],
];
const LINKERS = /^(?:ayrıca|bunun yanı sıra|bunun yanında|öte yandan|diğer yandan|bu bağlamda|bu doğrultuda|bu noktada|bu çerçevede|bu kapsamda|bununla birlikte|dolayısıyla|öncelikle|özellikle|ardından|son olarak|üstelik|dahası|nitekim|sonuç olarak|kısacası|özetle)(?:,| (?=\p{L}))/u;

/** Kısaltma ve tarih noktaları cümle bitirmez. */
const SENTENCE = /[^.!?\n]+(?:[.!?](?!\s+\p{Lu}|\s*$)[^.!?\n]*)*[.!?]*/gu;
const countWords = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}'’./-]*/gu)?.length ?? 0;
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
/** Kısa metinde işaret saymak yanıltır. */
export const MIN_WORDS = 60;
const WINDOW = 150;
const SOME = 2;
const STRONG = 4;

type Sentence = { paragraph: number; from: number; to: number; words: number };
function readSentences(paragraphs: readonly string[]): Sentence[] {
  return paragraphs.flatMap((text, paragraph) =>
    [...text.matchAll(SENTENCE)].flatMap(({ index, 0: raw }) => {
      const from = index + (raw.length - raw.trimStart().length);
      const words = countWords(raw);
      return words >= 3 ? [{ paragraph, from, to: index + raw.trimEnd().length, words }] : [];
    }),
  );
}

/** "**Taraf bilgileri:** Kiracının..." veya "Kira bedeli: Bedelin miktarı..." satırı; "DAVACI :" gibi dilekçe başlıkları sayılmaz. */
const LABEL = /^\s*(?:[-•*▪]\s*|\d{1,2}[.)]\s*)?\*{0,2}(\p{Lu}[\p{L} ’']{3,45}):\*{0,2}\s+\p{Lu}\p{L}*(?:\s+\S+){4,}/u;
function readLabels(paragraphs: readonly string[]): AiSign[] {
  const signs: AiSign[] = [];
  let run: AiSign[] = [];
  const close = () => {
    if (run.length >= 3) signs.push(...run);
    run = [];
  };
  paragraphs.forEach((text, paragraph) => {
    if (!text.trim()) return;
    const label = LABEL.exec(text)?.[1];
    if (label && label !== label.toLocaleUpperCase('tr-TR')) {
      const from = text.indexOf(label);
      run.push({ kind: 'labels', paragraph, from, to: from + label.length + 1 });
    } else close();
  });
  close();
  return signs;
}

function readPhrases(paragraphs: readonly string[]): AiSign[] {
  return paragraphs.flatMap((source, paragraph) => {
    const text = lower(source);
    const found: AiSign[] = [];
    for (const [kind, pattern] of PHRASES) {
      for (const { index, 0: part } of text.matchAll(pattern)) {
        const from = index;
        const to = index + part.trimEnd().length;
        if (to > from && !found.some((other) => from < other.to && other.from < to)) found.push({ kind, paragraph, from, to });
      }
    }
    return found;
  });
}

/** Cümlelerin en az üçte biri bağlayıcı sözle başlıyorsa hepsi işarettir. */
function readLinkers(paragraphs: readonly string[], sentences: Sentence[]): AiSign[] {
  const found = sentences.flatMap(({ paragraph, from, to }): AiSign[] => {
    const match = LINKERS.exec(lower(paragraphs[paragraph]!.slice(from, to)));
    return match ? [{ kind: 'linkers', paragraph, from, to: from + match[0].trimEnd().length }] : [];
  });
  return found.length >= 3 && found.length / sentences.length >= 0.3 ? found : [];
}

function readRhythm(sentences: Sentence[]): AiSign[] {
  if (sentences.length < 8) return [];
  const mean = sentences.reduce((sum, item) => sum + item.words, 0) / sentences.length;
  const spread = Math.sqrt(sentences.reduce((sum, item) => sum + (item.words - mean) ** 2, 0) / sentences.length) / mean;
  const [first] = sentences;
  return mean >= 9 && spread < 0.3 && first ? [{ kind: 'rhythm', paragraph: first.paragraph, from: first.from, to: first.to }] : [];
}

/** Aynı türden işaret yinelendikçe daha az sayılır; tek bir alışkanlık metni işaretli göstermez. */
function score(signs: readonly AiSign[]): { points: number; kinds: number } {
  const counts = new Map<AiSignKind, number>();
  signs.forEach(({ kind }) => counts.set(kind, (counts.get(kind) ?? 0) + 1));
  let points = 0;
  counts.forEach((count, kind) => {
    points += AI_SIGNS[kind].weight * Math.min(count, 1 + Math.log2(count));
  });
  return { points, kinds: counts.size };
}

export function findAiSigns(paragraphs: readonly string[]): AiReport {
  const sizes = paragraphs.map(countWords);
  const words = sizes.reduce((sum, size) => sum + size, 0);
  const sentences = readSentences(paragraphs);
  const phrases = readPhrases(paragraphs);
  const taken = (sign: AiSign) => phrases.some((other) => other.paragraph === sign.paragraph && sign.from < other.to && other.from < sign.to);
  const signs = [...phrases, ...readLabels(paragraphs), ...readLinkers(paragraphs, sentences).filter((sign) => !taken(sign)), ...readRhythm(sentences)];
  const manner = signs.filter((sign) => sign.kind === 'manner');
  // "Açık bir şekilde" tek başına olağandır; sık yinelenirse işarettir.
  const kept = manner.length >= 3 && manner.length / Math.max(words, WINDOW) >= 1 / 120 ? signs : signs.filter((sign) => sign.kind !== 'manner');
  kept.sort((a, b) => a.paragraph - b.paragraph || a.from - b.from);

  if (kept.some((sign) => sign.kind === 'leftover')) return { level: 'certain', words, signs: kept };
  if (words < MIN_WORDS) return { level: 'short', words, signs: kept };

  // Uzun belgeye yapıştırılmış bir bölüm kaybolmasın diye en yoğun yer ölçülür.
  let top = { points: 0, kinds: 0 };
  for (let start = 0; start < paragraphs.length; start += 1) {
    let size = 0;
    let end = start;
    while (end < paragraphs.length && size < WINDOW) size += sizes[end++]!;
    const part = score(kept.filter((sign) => sign.paragraph >= start && sign.paragraph < end));
    const points = (part.points * WINDOW) / Math.max(size, WINDOW);
    if (points > top.points) top = { points, kinds: part.kinds };
    if (end === paragraphs.length) break;
  }
  const level = top.points >= STRONG && top.kinds >= 2 ? 'strong' : top.points >= SOME ? 'some' : 'none';
  return { level, words, signs: kept };
}
