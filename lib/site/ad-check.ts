import { SITE_FIELDS, shows, type SiteDraft, type SiteField } from './draft';

/**
 * Reklam yasağına aykırı görünebilecek ifadeleri kurallarla arar; yapay zekâ kullanmaz, metin hiçbir yere gitmez.
 * Bir şey bulmaması metnin uygun olduğu anlamına gelmez, ekranda da böyle yazar.
 */
type Rule = { kind: string; advice: string; patterns: RegExp[] };
const word = (body: string) => new RegExp(`(?<![\\p{L}\\d])(?:${body})(?![\\p{L}\\d])`, 'gu');
/** Türkçe küçültmede büyük I, ı olur. */
const english = (body: string) => word(body.replace(/i/g, '[iı]'));
const stem = (body: string) => new RegExp(`(?<![\\p{L}\\d])(?:${body})\\p{L}*`, 'gu');

const RULES: Rule[] = [
  {
    kind: 'Uzmanlık iddiası',
    advice: 'Avukat uzman olduğunu söyleyemez. "Faaliyet alanlarım arasında" gibi bir anlatım kullanın.',
    patterns: [
      /(?<!\p{L})uzman(?!\s+(?:görüş|mütalaa|raporu|erbaş|çavuş|doktor|hekim|bilirkişi|kişi))(?:\p{L}*)/gu,
      word('(?:boşanma|ceza|iş|işçi|miras|kira|icra|gayrimenkul|tazminat|vergi|bilişim|sağlık|ticaret|aile|trafik|velayet|nafaka|idare|tüketici|malpraktis|göçmenlik|vatandaşlık) avukat(?:ı|ıyım|ıyız|ları|larıyız)'),
      stem('(?:alanında )?otoritey?(?:iz|im|si)'),
    ],
  },
  {
    kind: 'Övgü veya karşılaştırma',
    advice: 'Kendinizi öven ya da başka avukatlarla kıyaslayan sözü çıkarın.',
    patterns: [
      word('en (?:iyi|başarılı|deneyimli|tecrübeli|köklü|güvenilir|seçkin|büyük|çok tercih edilen|çok kazanan|etkili|hızlı)(?:si|leri|lerinden|sidir)?'),
      stem('rakipsiz|eşsiz|benzersiz|emsalsiz|kusursuz|mükemmel|prestijli|saygın|seçkin|öncü|ünlü'),
      word('(?:deneyimli|tecrübeli|başarılı|güçlü|dinamik|lider|profesyonel) (?:\\p{L}+ )?(?:avukat|kadro|ekip|büro|hukuk bürosu)\\p{L}*'),
      word('(?:bir|1) numara\\p{L}*'),
      word('\\d+ (?:yılı aşkın|yıllık|yıldır|yılın) (?:\\p{L}+ )?(?:tecrübe|deneyim|birikim)\\p{L}*'),
      word('(?:hızlı|etkin|etkili|kesin|en doğru|pratik)(?:,? (?:ve )?(?:hızlı|etkin|etkili|kesin|doğru|kalıcı))? (?:çözüm|sonuç)\\p{L}*'),
      word('en (?:etkin|etkili|hızlı|güçlü|doğru|üst) (?:şekilde|biçimde|düzeyde)'),
      word('(?:alanında|sektöründe|bölgenin|türkiye’?\'?nin) (?:lider|ilk|tek)\\p{L}*'),
    ],
  },
  {
    kind: 'Sonuç vaadi',
    advice: 'Davanın sonucuna ilişkin söz veya oran verilemez.',
    patterns: [
      word('dava\\p{L}* (?:kazan(?:ıyor|dır|dık|ma|ır)\\p{L}*)'),
      stem('kazandırıyor|kazandığımız|kazandığım'),
      word('(?:başarı|kazanma) oran\\p{L}*'),
      word('kazanılan (?:dava|dosya)\\p{L}*'),
      word('(?:kesin|garantili|yüzde yüz) (?:sonuç|çözüm|başarı)\\p{L}*'),
      /(?<!\p{L})garanti (?:ediyor|veriyor|ederiz|veririz|ediyoruz|veriyoruz)\p{L}*/gu,
      word('(?:sonuç|başarı|tahliye|beraat) garanti\\p{L}*'),
    ],
  },
  {
    kind: 'İş çağrısı',
    advice: 'Ziyaretçiyi aramaya çağıran veya ücretsiz hizmet duyuran sözü çıkarın. İletişim bilgileriniz sitede zaten görünür.',
    patterns: [
      word('(?:hemen|şimdi|bizi|beni) ara(?:yın|yınız|yabilirsiniz)'),
      word('(?:hemen|şimdi) (?:başvurun|danışın|yazın|ulaşın|iletişime geçin)(?:ız)?'),
      word('(?:bize|bana) (?:ulaşın|danışın|yazın|başvurun|ulaşabilirsiniz)(?:ız)?'),
      word('(?:bizimle|benimle) iletişime geç\\p{L}*'),
      word('(?:whatsapp|telefon|hattımız|numaramız)\\p{L}* (?:\\p{L}+ ){0,2}(?:yazın|ulaşın|arayın|danışın)(?:ız)?'),
      word('randevu al(?:ın|ınız|abilirsiniz)'),
      word('ücretsiz (?:\\p{L}+ )?(?:danış|görüşme|değerlendirme|analiz|destek|hukuki)\\p{L}*'),
      word('ilk (?:görüşme|danışma) (?:ücretsiz|bedava)\\p{L}*'),
      word('7\\s?/\\s?24'),
      word('(?:uygun|ekonomik|düşük|hesaplı) (?:fiyat|ücret)\\p{L}*'),
      word('(?:özel|büyük|yüzde \\d+|%\\s?\\d+) indirim\\p{L}*'),
      stem('kampanya|indirimli'),
    ],
  },
  {
    kind: 'Müvekkil bilgisi veya referans',
    advice: 'Müvekkil adı, sayısı, yorumu ve referans yazılamaz.',
    patterns: [
      stem('referanslar|referansımız|referansım'),
      word('müvekkil\\p{L}* (?:arasında|yorum\\p{L}*|görüşleri|memnuniyet\\p{L}*)'),
      word('(?:müvekkil|müşteri) (?:portföy|memnuniyet|yorum|liste)\\p{L}*'),
      stem('müşterilerimiz|müvekkillerimizden'),
      word('(?:şirket|kurum|firma|banka|marka|holding)\\p{L}* (?:danışmanlık|hizmet|avukatlık) (?:verdik|verdim|yaptık|yaptım)'),
      word('(?:danışmanlığını|vekilliğini|avukatlığını) (?:yaptığımız|yaptığım|üstlendiğimiz|üstlendiğim) (?:şirket|kurum|firma|kişi|marka|banka)\\p{L}*'),
    ],
  },
  {
    kind: 'Ödül veya dava sayısı',
    advice: 'Ödül, dava sayısı ve başarı sayacı yazılamaz.',
    patterns: [
      stem('ödüllü|ödülümüz|ödüllerimiz|ödülü'),
      /(?<![\p{L}\d])\d[\d.]*\s?(?:\+|’?'?(?:den|dan|ten|tan) fazla)\s?(?:başarılı |mutlu )?(?:dava|dosya|müvekkil)\p{L}*/gu,
      word('(?:binlerce|yüzlerce|onlarca|sayısız) (?:başarılı )?(?:dava|dosya|müvekkil)\\p{L}*'),
    ],
  },
  {
    kind: 'Arama sıralaması iddiası',
    advice: 'Arama motorunda öne çıkmaya yönelik söz yazılamaz.',
    patterns: [word('google\\p{L}*(?:[’\']\\p{L}+)? (?:\\p{L}+ )?(?:ilk|birinci|üst) (?:sıra|sayfa)\\p{L}*')],
  },
  {
    kind: 'İngilizce metinde övgü, uzmanlık veya sonuç iddiası',
    advice: 'Yasak İngilizce metin için de geçerlidir. Bu sözü çıkarın.',
    patterns: [
      english('(?:the )?(?:best|leading|top|premier|foremost|most (?:experienced|successful|trusted|respected)) (?:\\p{L}+ ){0,2}(?:lawyers?|attorneys?|law (?:firms?|offices?)|firms?|teams?)'),
      english('(?:we are|i am|our) (?:\\p{L}+ )?(?:experts?|specialists?)|speciali[sz](?:ed|es|ing) in|expert (?:lawyers?|attorneys?)'),
      english('award[- ]winning|success rate|guaranteed (?:results?|success)|free (?:initial )?consultation|call (?:us )?now|contact us (?:now|today)'),
      english('(?:our|my) (?:happy |satisfied )?clients (?:include|say)|testimonials?'),
    ],
  },
];

export type AdFinding = { found: string; kind: string; advice: string };

/** Büyük harf küçültülünce uzunluk değişmesin diye Türkçe harfler tek tek çevrilir; bulunan söz yazıldığı gibi gösterilir. */
const lower = (text: string) => [...text].map((letter) => { const small = letter.toLocaleLowerCase('tr'); return small.length === letter.length ? small : letter; }).join('');

export function checkText(text: string): AdFinding[] {
  const low = lower(text);
  const spans: (AdFinding & { from: number; to: number })[] = [];
  for (const { kind, advice, patterns } of RULES)
    for (const pattern of patterns)
      for (const match of low.matchAll(pattern)) {
        const from = match.index;
        const to = from + match[0].length;
        // Aynı söz iki kurala uyarsa bir kez gösterilir.
        if (!spans.some((span) => from < span.to && to > span.from)) spans.push({ from, to, found: text.slice(from, to).trim(), kind, advice });
      }
  return spans.sort((a, b) => a.from - b.from).map(({ found, kind, advice }) => ({ found, kind, advice }));
}

export type DraftFinding = AdFinding & { field: SiteField | 'name' | 'office' | 'en' | 'menu' | `x-${string}`; label: string };
/** Yalnız sitede görünecek metinlere bakar. */
export function checkDraft(draft: SiteDraft): DraftFinding[] {
  const texts: [DraftFinding['field'], string, string][] = [['name', 'Ad soyad', draft.name]];
  if (draft.kind === 'buro') texts.push(['office', 'Büro adı', draft.office]);
  for (const field of ['school', 'languages', 'city', 'about'] as const) if (shows(draft, field)) texts.push([field, SITE_FIELDS[field], draft[field]]);
  if (shows(draft, 'areas')) for (const { name, text } of draft.areas) texts.push(['areas', SITE_FIELDS.areas, `${name}\n${text}`]);
  if (shows(draft, 'career')) texts.push(['career', SITE_FIELDS.career, [draft.career, ...draft.jobs.flatMap((job) => [job.title, job.text])].join('\n')]);
  for (const extra of draft.extras) if (extra.on) texts.push([`x-${extra.id}`, extra.title || 'Eklediğiniz bölüm', `${extra.title}\n${extra.text}`]);
  for (const name of Object.values(draft.menu.names)) if (name) texts.push(['menu', 'Bölüm adı', name]);
  if (draft.en.on) texts.push(['en', 'İngilizce sürüm', [draft.en.about, draft.en.school, draft.en.languages, draft.en.career, ...draft.areas.flatMap((area) => [area.enName, area.enText])].join('\n')]);
  const seen = new Set<string>();
  return texts
    .flatMap(([field, label, text]) => checkText(text).map((finding) => ({ ...finding, field, label })))
    .filter(({ field, found }) => { const key = field + lower(found); return !seen.has(key) && Boolean(seen.add(key)); });
}
