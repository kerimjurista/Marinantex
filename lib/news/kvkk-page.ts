const clean = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();

/** KVKK sayfasının yalnız haber bölümü; yan sütundaki başka duyurular ve menü habere karışmaz. */
export function kvkkArticle(html: string) {
  const start = html.search(/<div\b[^>]*class="news__detail-article\b/i);
  if (start < 0) return html;
  const end = html.indexOf('sidebar-widget', start);
  return html.slice(start, end < 0 ? undefined : end);
}

/**
 * Veri ihlali duyurusunun bildirime dayanan maddeleri. Her duyuruda aynı olan kanun metni yerine
 * ihlalin tarihi, kapsamı ve etkilenen kişi sayısı gösterilir. Maddeler kaynaktaki sözleriyle kalır.
 */
export function breachNotice(html: string): { summary: string; detailText: string } | null {
  const list = /veri ihlal[iı]? bildiriminde özetle[\s\S]{0,80}?<ul\b[^>]*>([\s\S]*?)<\/ul>/iu.exec(kvkkArticle(html));
  if (!list) return null;
  const facts = [...list[1]!.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => clean(match[1]!).replace(/[,;.\s]+$/u, ''))
    // İletişim satırı haber değildir. Yalnız "…başladığı", "…olduğu" gibi biten maddeler cümleye çevrilir.
    .filter((fact) => fact.length >= 15 && !/@|\d{3} \d{2} \d{2}|ulaşabileceği/u.test(fact) && /(?:[ıiuü])$/u.test(fact))
    .map((fact) => `${fact} bildirildi.`);
  if (!facts.length) return null;
  const count = facts.slice(1).find((fact) => /kişi sayısı/iu.test(fact));
  const lead = count ? [facts[0]!, count] : [facts[0]!];
  return { summary: lead.join(' '), detailText: facts.filter((fact) => !lead.includes(fact)).join(' ') };
}
