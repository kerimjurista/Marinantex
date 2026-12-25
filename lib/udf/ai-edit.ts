import { blocked, sensitive } from '@/lib/hukuk-ai/context';
import { riskRanges } from '@/lib/hukuk-ai/redact';

const translation = (language: string) =>
  `Metni ${language} çevir ve yalnız çeviriyi döndür. Hukuki terimlerin o dildeki yerleşik karşılığını kullan, anlamı ve resmî üslubu koru. Kişi, kurum ve yer adlarını çevirme. Sayı ve tarihleri metindeki yazılışıyla bırak.`;

/** Editörde seçili metin üzerinde yapılan Noblerai işlemleri. */
export const AI_ACTIONS = {
  fix: {
    label: 'Yazımı ve noktalamayı düzelt',
    instruction: 'Yalnız yazım, noktalama ve dil bilgisi hatalarını düzelt. Doğru yazılmış sözcükleri, üslubu ve cümle sırasını değiştirme. Hata yoksa metni aynen döndür.',
  },
  formal: {
    label: 'Resmî dilekçe diline çevir',
    instruction: 'Metni mahkemeye sunulacak resmî, ölçülü ve saygılı dilekçe diline çevir. Anlamı, olayları ve talepleri değiştirme.',
  },
  simple: {
    label: 'Sadeleştir, daha anlaşılır yaz',
    instruction: 'Uzun ve dolambaçlı cümleleri böl, tekrarları at, metni daha anlaşılır yaz. Hukuki terimleri ve resmî üslubu koru.',
  },
  shorten: {
    label: 'Kısalt',
    instruction: 'Metni tekrarları ve gereksiz sözleri atarak yaklaşık yarı uzunluğa indir. Olay, tarih, tutar ve talepleri koru.',
  },
  expand: {
    label: 'Ayrıntılandır',
    instruction: 'Metindeki düşünceyi daha açık ve ayrıntılı anlat. Metinde olmayan olay, tarih, tutar, kişi veya delil ekleme. Bilgi eksikse {{eksik bilgi}} biçiminde boşluk bırak.',
  },
  add: {
    label: 'Bilgi ekle...',
    instruction:
      'istek alanında anlatılan bilgiyi, metnin hemen altına eklenecek yeni paragraf olarak yaz. Yalnız yeni paragrafı döndür, eldeki metni yineleme. Üslubu metne uydur. İstekte ve metinde olmayan olay, tarih, tutar, kişi veya delil uydurma, bunların yerine {{eksik bilgi}} biçiminde boşluk bırak.',
  },
  custom: {
    label: 'Ne yapılacağını yaz...',
    instruction: 'Metni istek alanında anlatıldığı gibi değiştir ve metnin yeni hâlini döndür. İstenmeyen yerleri olduğu gibi bırak. Bilgi eksikse uydurma, {{eksik bilgi}} biçiminde boşluk bırak.',
  },
  review: {
    label: 'Yapay zekâ ile incele',
    instruction:
      'Metni yeniden yazma, bir editör gibi oku. İlk satır özet | diye başlasın ve metnin en çok iki cümlelik özetini versin. Sonra düzeltilmesi gereken en çok 10 yeri, her biri bir satırda, tür | alıntı | neden | öneri biçiminde yaz. Türler: sert (küçük düşürücü veya alaycı söz), belirsiz (tarihi, tutarı, kişisi veya dayanağı eksik anlatım), konuşma (resmî yazıya uymayan söyleyiş), tekrar (önceki bir cümlenin düşüncesini yineleyen cümle), uyum (metnin gerisinden farklı kişi veya hitap), anlatım (anlamı bozan, çelişen veya eksik öğeli cümle). Alıntı metinden harfi harfine alınsın ve yalnız sorunlu sözü kapsasın, en çok 12 sözcük olsun. Neden en çok 10 sözcük olsun. Öneri alıntının yerine cümleye eksiksiz otursun, olayı ve iddianın yönünü değiştirmesin, yeni bilgi eklemesin; eksik bilgi yerine {{tarih}}, {{tutar}} gibi boşluk koy, çıkarılacaksa SİL yaz. Aynı yeri iki kez yazma, doğru yazılmış yeri ve yazılı tarihleri eleştirme. Bulgu yoksa özetten sonra YOK yaz.',
  },
  toEnglish: { label: 'İngilizceye çevir', instruction: translation('İngilizceye') },
  toGerman: { label: 'Almancaya çevir', instruction: translation('Almancaya') },
  toFrench: { label: 'Fransızcaya çevir', instruction: translation('Fransızcaya') },
  toRussian: { label: 'Rusçaya çevir', instruction: translation('Rusçaya') },
  toTurkish: { label: 'Türkçeye çevir', instruction: translation('Türkçeye') },
} as const;
export type AiAction = keyof typeof AI_ACTIONS;
export const AI_ACTION_IDS = Object.keys(AI_ACTIONS) as [AiAction, ...AiAction[]];
export const TRANSLATIONS = ['toEnglish', 'toGerman', 'toFrench', 'toRussian', 'toTurkish'] as const satisfies readonly AiAction[];
/** Metni kendi dilinde düzelten işlemler. */
export const EDIT_ACTION_IDS = AI_ACTION_IDS.filter((action) => action !== 'review' && !(TRANSLATIONS as readonly AiAction[]).includes(action));

/** Yanıt sınırına sığmayan uzunlukta metin gönderilmez. */
export const MAX_PASSAGE = 6000;
export const MAX_REQUEST = 1000;
export const MAX_AROUND = 2000;

export const needsRequest = (action: AiAction) => action === 'add' || action === 'custom';

/** Belgedeki yazı dışı öğeler (satır sonu, sekme, görsel) bu aralıktaki işaretlerle taşınır. */
export const OBJECT = /[\uE000-\uF8FF]/gu;

export type Hidden = { text: string; values: Map<string, string> };

const TAG = /\[(?:KİŞİ|BİLGİ|İŞARET)\d+\]/gu;

/** Sunucunun yaptığı denetimin aynısı; "…" gibi işaretlerin biçim farkı kişisel bilgi sayılmaz. */
export function revealsDetails(text: string): boolean {
  const clean = text.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g, '');
  return blocked(clean) || sensitive(clean);
}

/**
 * Kişi ve kimlik bilgilerinin yerine numaralı etiket koyar. Etiketlerin karşılığı yalnız bu
 * tarayıcıda kalır ve yanıt gelince yerine yazılır. Aynı bilgi her yerde aynı etiketi alır.
 */
export function hideDetails(texts: string[]): { texts: string[]; values: Map<string, string> } {
  const tags = new Map<string, string>();
  const tagFor = (value: string, kind: string) => {
    const known = tags.get(value);
    if (known) return known;
    const tag = `[${kind}${tags.size + 1}]`;
    tags.set(value, tag);
    return tag;
  };
  const hidden = texts.map((source) => {
    let text = source.replace(OBJECT, (mark) => tagFor(mark, 'İŞARET'));
    // Bir bilgi gizlenince yanındaki sözcükler yeni bir ad dizisi oluşturabilir.
    for (let round = 0; round < 6; round += 1) {
      const found = riskRanges(text);
      if (!found.length) break;
      for (const { start, end, kind } of found.reverse()) {
        const replaced = text
          .slice(start, end)
          // Paragraf sınırları ve önceki etiketler olduğu gibi kalır.
          .split(/(\n+|\[(?:KİŞİ|BİLGİ|İŞARET)\d+\])/u)
          .map((part, index) => {
            const core = part.trim();
            return index % 2 || !core ? part : part.replace(core, () => tagFor(core, kind === 'party' ? 'KİŞİ' : 'BİLGİ'));
          })
          .join('');
        text = text.slice(0, start) + replaced + text.slice(end);
      }
    }
    return text;
  });
  return { texts: hidden, values: new Map([...tags].map(([value, tag]) => [tag, value])) };
}

export function restoreDetails(text: string, values: Map<string, string>): string {
  return text.replace(TAG, (tag) => values.get(tag) ?? tag);
}

/** Yanıttaki başlık işareti, kalın yıldızı ve çevreleyen tırnak belgeye girmesin. */
export function cleanAnswer(answer: string): string[] {
  const lines = answer
    .replace(/^\s*```\w*\s*$/gm, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const [only] = lines;
  if (lines.length === 1 && only) return [only.replace(/^["“](.*)["”]$/u, (whole, inner: string) => (/["“”]/.test(inner) ? whole : inner))];
  return lines;
}

const numbers = (text: string) => new Set(text.match(/\d+(?:[.,/]\d+)*/g) ?? []);

/** Kabul etmeden önce bakılması gereken farklar: değişen sayılar ve kaybolan bilgiler. */
export function passageWarnings(before: string, after: string, values: Map<string, string>, adds: boolean): string[] {
  const old = numbers(before);
  const next = numbers(after);
  const list = (items: string[]) => items.slice(0, 8).join(', ') + (items.length > 8 ? ' ve diğerleri' : '');
  const added = [...next].filter((number) => !old.has(number));
  const lost = adds ? [] : [...old].filter((number) => !next.has(number));
  const missing = adds ? [] : [...values.values()].filter((value) => !/^[\uE000-\uF8FF]$/u.test(value) && !/^[\d\s.,/]+$/.test(value) && before.includes(value) && !after.includes(value));
  return [
    ...(added.length ? [`Metinde olmayan sayı eklendi: ${list(added)}`] : []),
    ...(lost.length ? [`Şu sayılar çıktı: ${list(lost)}`] : []),
    ...(missing.length ? [`Şu ifadeler çıktı: ${list(missing)}`] : []),
    ...(after.search(TAG) >= 0 ? ['Köşeli parantezli bir etiket kaldı, elle düzeltin.'] : []),
  ];
}
