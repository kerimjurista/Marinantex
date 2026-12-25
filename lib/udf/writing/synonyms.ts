/**
 * Birbirinin yerine kullanılabilen sözler. Hukuken ayrı anlam taşıyanlar ("fesih" ile "dönme", "kusur" ile "hata") bilerek yazılmadı.
 * "talep:taleb" ünlüyle başlayan ekten önceki biçimi, "usul~" son hecesi kalın yazılıp ince ek alan sözü gösterir.
 */
const NOUNS = `
talep:taleb, istem
neden, sebep:sebeb
sözleşme, mukavele, akit:akd
kanun, yasa
delil, kanıt
cevap:cevab, yanıt
süre, müddet
uyuşmazlık:uyuşmazlığ, anlaşmazlık:anlaşmazlığ, ihtilaf
olay, vakıa
durum, vaziyet
amaç:amac, gaye, maksat:maksad
sonuç:sonuc, netice
koşul, şart
belge, vesika
tutar, meblağ
yöntem, usul~
görev, vazife
yetki, salahiyet
hata, yanlışlık:yanlışlığ
tanık:tanığ, şahit:şahid
mirasçı, varis
mirasbırakan, muris
taşınmaz, gayrimenkul~
taşınır, menkul~
öneri, teklif
izin:izn, müsaade
kısım:kısm, bölüm
sorumluluk:sorumluluğ, mesuliyet
yükümlülük:yükümlülüğ, mükellefiyet
zorunluluk:zorunluluğ, mecburiyet
olanak:olanağ, imkân
gereksinim, ihtiyaç:ihtiyac
şüphe, kuşku
deneyim, tecrübe
başvuru, müracaat
ilke, prensip:prensib
özen, itina
inceleme, tetkik
denetim, kontrol~
belirti, emare
dayanak:dayanağ, mesnet:mesned
kişi, şahıs:şahs
zaman, vakit:vakt
yıl, sene
yarar, fayda
eksiklik:eksikliğ, noksanlık:noksanlığ
`;
/** Ek almadan kullanılan sözler. */
const FIXED = `
derhal, hemen, ivedilikle, gecikmeksizin
ayrıca, bunun yanında, bundan başka
ancak, fakat, ne var ki, bununla birlikte
bu nedenle, bu sebeple, bundan dolayı
çünkü, zira
örneğin, söz gelimi
yaklaşık, takriben
önemli, mühim
gerekli, lüzumlu
karşın, rağmen
uyarınca, gereğince
dolayısıyla, bu itibarla
tamamen, bütünüyle, tümüyle
çoğu kez, sıklıkla, çoğu zaman
sadece, yalnızca, yalnız
belirtilen, anılan, sözü edilen
yeniden, tekrar
yeterli, kâfi
geçerli, muteber
çeşitli, muhtelif
özellikle, bilhassa
genellikle, çoğunlukla
`;

type Noun = { word: string; soft: string; front: boolean };
const rows = (text: string) => text.trim().split('\n').map((row) => row.split(', '));
const FIXED_ROWS = rows(FIXED);
export const NOUN_ROWS: Noun[][] = rows(NOUNS).map((row) =>
  row.map((item) => {
    const [word, soft] = item.replace('~', '').split(':');
    return { word: word!, soft: soft ?? word!, front: item.endsWith('~') };
  }),
);

const VOWEL = /[aeıioöuüâîû]/;
const CASES = ['', 'I', 'A', 'DA', 'DAn', 'In', 'lA'];
/** Ekin soyut biçimi: I dar, A geniş ünlü, D ünsüz benzeşmesi; parantez içi yalnız ünlüden veya yalnız ünsüzden sonra yazılır. */
export const SHAPES = [
  ...['', '(y)I', '(s)I', '(y)A', 'DA', 'DAn', '(n)In', '(y)lA', 'DIr'],
  ...['nI', 'nA', 'ndA', 'ndAn', 'nIn', 'ylA', 'DIr'].map((rest) => `(s)I${rest}`),
  ...CASES.map((rest) => `(I)mIz${rest}`),
  ...[...CASES, 'InI', 'InA', 'IndA', 'IndAn', 'InIn', ...CASES.map((rest) => `ImIz${rest}`)].map((rest) => `lAr${rest}`),
];

export function attach({ word, soft, front }: Noun, shape: string): string {
  const endsInVowel = VOWEL.test(word.at(-1)!);
  const ending = shape.replace(/\((.)\)/, (_, letter: string) => ((letter === 'I') === endsInVowel ? '' : letter));
  const stem = /^[IA]/.test(ending) ? soft : word;
  let last = [...word].reverse().find((letter) => VOWEL.test(letter)) ?? 'a';
  if (front) last = 'oöuüû'.includes(last) ? 'ü' : 'i';
  return [...ending].reduce((text, letter) => {
    if (letter === 'D') return text + (/[fstkçşhp]$/.test(text) ? 't' : 'd');
    if (letter !== 'I' && letter !== 'A') return text + letter;
    const thin = 'eiöüî'.includes(last);
    last = letter === 'A' ? (thin ? 'e' : 'a') : 'oöuüû'.includes(last) ? (thin ? 'ü' : 'u') : thin ? 'i' : 'ı';
    return text + last;
  }, stem);
}

const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/[ \u00a0]+/g, ' ').trim();
const upper = (text: string) => text.toLocaleUpperCase('tr-TR');

/** Sözün yerine yazılabilecekler, aynı eklerle: "taleplerimizin" için "istemlerimizin". Bilinmeyen sözde boştur. */
export function synonyms(source: string): string[] {
  const text = lower(source);
  if (!text) return [];
  const found = FIXED_ROWS.find((row) => row.includes(text))?.filter((word) => word !== text) ?? [];
  for (const row of found.length ? [] : NOUN_ROWS) {
    for (const noun of row) {
      // "Talebi" hem belirtme hem iyelik olabilir; ünlüyle biten sözde ikisi ayrı yazılır.
      const shapes = SHAPES.filter((shape) => attach(noun, shape) === text);
      for (const shape of shapes) for (const other of row) if (other !== noun) found.push(attach(other, shape));
    }
  }
  const first = source.trim()[0]!;
  const loud = source.trim().length > 1 && source === upper(source);
  return [...new Set(found)].map((word) => (loud ? upper(word) : first === upper(first) ? upper(word[0]!) + word.slice(1) : word));
}
