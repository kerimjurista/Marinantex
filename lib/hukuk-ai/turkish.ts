// Türkçe sözlük: cümle başındaki "Traktör", "Kasap", "Yayla" gibi sözcüklerin ad sanılmaması için.
let words: Set<string> | null = null;
let loading: Promise<boolean> | null = null;

/** Liste ayrı parçada durur. İnmezse maskeleme eski, daha çekingen hâliyle çalışır. */
export function loadWords(): Promise<boolean> {
  loading ??= import('./turkish-words').then(
    (file) => {
      words = new Set(file.default.split(/\s+/).filter(Boolean));
      return true;
    },
    () => {
      loading = null;
      return false;
    },
  );
  return loading;
}
export const wordsReady = () => !!words;

const ending =
  /^(?:l[iu]|s[iu]z|l[iu][kg]|[cs][iu]|[cs][iu]l[iu][kg]|s[iu]zl[iu][kg]|l[iu]l[iu][kg])?(?:l[ae]r)?(?:[iu]?m|[iu]n|[iu]?m[iu]z|[iu]?n[iu]z|s?[iu]|l[ae]r[iu])?(?:n?[iu]n|[yn]?[ae]|[yn]?[iu]|n?[dt][ae]n?|y?l[ae])?$/;
const hard: Record<string, string> = { b: 'p', d: 't', g: 'k' };
/** value: fold() ile sadeleştirilmiş sözcük. Liste yüklenmemişse false döner. */
export function isWord(value: string) {
  if (!words) return false;
  if (words.has(value)) return true;
  // "yıkılır", "bozulur": edilgen fiil.
  if (/[bcdfghklmnprstvyz](?:[iu]l|t[iu]r)[iu]r$/.test(value)) return true;
  for (let size = value.length - 1; size > 3; size--) {
    const stem = value.slice(0, size);
    const rest = value.slice(size);
    // Kaynaştırma harfi yalnız ünlüden sonra gelir: "Eylülsu", "eylül" sözcüğünün eki değildir.
    if (!ending.test(rest) || (/^(?:s[iu](?!z)|y[iuae]|n[iu]n)/.test(rest) && !/[aeiou]$/.test(stem))) continue;
    if (words.has(stem) || (/^[aeiu]/.test(rest) && hard[stem.at(-1)!] && words.has(stem.slice(0, -1) + hard[stem.at(-1)!]))) return true;
  }
  return false;
}

// Cümlenin yüklemi bir kişinin yaptığı iş mi? "Yayla kirayı ödemedi" / "Yayla evi satılır mı?"
const act =
  /(?:^| )(?:ode|ver|gel|git|gid|bosalt|imzala|dolandir|et|ed|kac|al|sat|vur|dov|yarala|oldur|calis|ayril|basvur|iste|ist|soyle|yap|birak|terk|cal|kullan|ugra|devret|devred|kirala|bosan|evlen|ara|yaz|getir|gotur|gonder|ol)(?:[aeiu]?m[aeiu]|[iu]?)(?:di|du|ti|tu|dim|dum|diler|dular|yor|yorlar|yordu|mis|mus|misti|mez|maz|ecek|acak|eyecek|ayacak)(?: |$)/;
const object =
  /^(?:(?:kira|para|borc|nafaka|ev|araba|arac|aracim|tapu|senet|cek|sozlesme|durusma|mahkeme|is|maas|ucret|aidat|miras|emanet|telefon|dukkan|daire|arsa|tarla|hisse|alacag|alacak|mal|dava|itiraz|kabul|inkar|ifade|imza|velayet|bosanma|cocuk|esya|altin|anahtar|depozito|fatura|sirket|tazminat|avans|destek)(?:[iu]?m|[iu]?n|s[iu]n|l[ae]r|l[ae]r[iu]m|[iu]m[iu]z)?(?:[iu]|[yn][iu]|[yn]?[ae]|[dt][ae]n?|n[dt][ae]n?)?|bana|beni|benden|bende|benimle|bize|bizi|bizden|bizimle|ona|onu|ile|hic|hala|henuz|kimse|dun|bugun|tehdit|hakaret|iade|teslim|terk|sikayet)$/;
/**
 * Hem ad hem sözcük olabilen sözcük burada kişi gibi mi kullanılmış?
 * rest: sözcükten sonraki, aynı cümlede kalan sadeleştirilmiş metin.
 */
export function usedAsPerson(rest: string) {
  // "Güneş’in borcu": kesme işareti yalnız özel adlarda kullanılır.
  if (/^['’]\p{L}/u.test(rest)) return true;
  const text = rest.replace(/^[ \t]+/, '').split(/[.!?;:\n]/)[0].replace(/[^\p{L}\d ]+/gu, ' ').replace(/ +/g, ' ').trim();
  if (!text) return false;
  const next = text.split(' ')[0];
  return (object.test(next) && act.test(text)) || act.test(next) || /^(?:bana|beni|benden|benimle|bize|bizi|bizden|bizimle|ile|adli|isimli)$/.test(next);
}
