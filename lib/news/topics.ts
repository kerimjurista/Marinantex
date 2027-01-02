import type { DashboardCaseLite, ImpactedCase, WorkspaceTag } from './types';

/** Türkçe harfleri sadeleştirir; anahtar sözcük listeleri bu biçimde yazılıdır. */
export const fold = (text: string) =>
  text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

export const WORKSPACE_LABELS: Record<WorkspaceTag, string> = {
  icra: 'İcra',
  is: 'İş',
  kira: 'Kira',
  ceza: 'Ceza',
  kvkk: 'KVKK',
  finans: 'Finans',
  eticaret: 'E-Ticaret',
  enerji: 'Enerji',
};

// Sözcük başında aranır: "kiraci" "kira" ile, "iscilik" "isci" ile eşleşir; "Kisin" "is" ile eşleşmez.
const KEYWORDS: Record<WorkspaceTag, string[]> = {
  icra: ['icra', 'haciz', 'haczi', 'takip talebi', 'iflas', 'konkordato'],
  is: ['is hukuku', 'is kanunu', 'is mahkemesi', 'is sozlesmesi', 'isci', 'isveren', 'kidem', 'fesih', 'feshi', 'ise iade'],
  kira: ['kira', 'tufe'],
  ceza: ['ceza', 'sorusturma', 'kovusturma'],
  kvkk: ['kvkk', 'kisisel veri', 'veri ihlali', 'acik riza'],
  finans: ['finans', 'banka', 'kredi', 'tcmb', 'spk', 'bddk', 'teminat mektubu'],
  eticaret: ['eticaret', 'e-ticaret', 'mesafeli satis', 'pazaryeri'],
  enerji: ['enerji', 'epdk', 'elektrik', 'dogalgaz'],
};
const RULES = (Object.entries(KEYWORDS) as Array<[WorkspaceTag, string[]]>).map(
  ([workspace, words]) => [workspace, new RegExp(`(?<![a-z0-9])(?:${words.join('|')})`)] as const,
);

export function workspacesOf(text: string): WorkspaceTag[] {
  // İdari para cezası ceza hukuku konusu değildir.
  const folded = fold(text).replace(/idari para ceza\p{L}*/gu, ' ');
  return RULES.filter(([, pattern]) => pattern.test(folded)).map(([workspace]) => workspace);
}

const COMMON = new Set(
  ('olan gibi hakkinda iliskin dair karar karari kararlari duyuru duyurusu kamuoyu kanun kanunu yonetmelik bildirimi turkiye genel sayili tarihli baskani baskanligi baskanligindan kurulu kurulundan uyeleri yapilan verilen edildi yayimlandi nedeniyle icin ' +
    'sayin yeni yili mesaji ilgili hakkina bulunma yasanan toplandi olusturdu gerceklestirildi duzenlendi basladi baslangictan paneli toplantisi sonuclari tarihinde donemi').split(' '),
);

/** Başlığın ayırt edici sözcükleri; Türkçe harfler korunur. */
export function tagsOf(title: string, workspaces: WorkspaceTag[]): string[] {
  const tags = workspaces.map((workspace) => WORKSPACE_LABELS[workspace]);
  const seen = tags.map(fold);
  for (const word of title.toLocaleLowerCase('tr-TR').match(/\p{L}{4,}/gu) ?? []) {
    const key = fold(word);
    // KVKK etiketi varken "veri" ve "ihlali" aynı şeyi söyler.
    if (workspaces.includes('kvkk') && /^(veri|ihlal)/.test(key)) continue;
    if (COMMON.has(key) || seen.some((tag) => key.startsWith(tag))) continue;
    seen.push(key);
    tags.push(word);
    if (tags.length >= workspaces.length + 4) break;
  }
  return tags.slice(0, 6);
}

/** Dosya yalnızca aynı hukuk alanındaysa ya da avukatın verdiği etiket haberde geçiyorsa önerilir. */
export function impactedCases(
  news: { title: string; summary: string; workspaces: WorkspaceTag[] },
  cases: DashboardCaseLite[],
): ImpactedCase[] {
  const text = ` ${fold(`${news.title} ${news.summary}`).replace(/[^a-z0-9]+/g, ' ')} `;
  return cases
    .map((item) => {
      const areas = workspacesOf(`${item.title} ${item.tags.join(' ')}`).filter((area) => news.workspaces.includes(area));
      const labels = item.tags.filter((tag) => {
        const key = fold(tag).replace(/[^a-z0-9]+/g, ' ').trim();
        return key.length >= 4 && text.includes(` ${key}`);
      });
      const reasons = [
        ...(areas.length ? [`çalışma alanı: ${areas.map((area) => WORKSPACE_LABELS[area]).join(', ')}`] : []),
        ...(labels.length ? [`etiket: ${labels.slice(0, 3).join(', ')}`] : []),
      ];
      return { id: item.id, title: item.title, reason: reasons.join(' | '), score: areas.length * 2 + labels.length * 3 };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ id, title, reason }) => ({ id, title, reason }));
}

/**
 * Takip sözcüğündeki her kelime haberde ek almış hâliyle de aranır: "kişisel veri ihlali", KVKK'nın
 * "Veri İhlali Bildirimi" başlıklı duyurularını da bulur.
 */
export function matchesKeyword(
  news: { title: string; summary: string; detailText: string; tags: string[]; workspaces: WorkspaceTag[] },
  keyword: string,
): boolean {
  const about = news.workspaces.includes('kvkk') ? 'kişisel veri' : '';
  const words = fold([news.title, news.summary, news.detailText, ...news.tags, about].join(' ')).match(/[a-z0-9]+/g) ?? [];
  const wanted = fold(keyword).match(/[a-z0-9]+/g) ?? [];
  // Uzak düşen kelimeler ilgisiz haber getirmesin diye hepsi en çok 12 kelimelik bir parçada geçmelidir; konu etiketi sayılır.
  const topic = fold(about).split(' ');
  const stem = (word: string) => (word.length > 5 ? word.slice(0, -1) : word);
  const rest = wanted.filter((word) => !topic.some((known) => known && known.startsWith(stem(word))));
  if (!rest.length) return wanted.length > 0;
  return words.some((word, at) => word.startsWith(stem(rest[0]!)) && rest.every((other) => words.slice(Math.max(0, at - 6), at + 7).some((near) => near.startsWith(stem(other)))));
}
