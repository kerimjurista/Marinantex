import { mediation } from '@/lib/mevzuat/topics';

const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i').replaceAll('â', 'a').replaceAll('î', 'i').replaceAll('û', 'u');
const names = 'TARAFLAR|DAVACI|DAVALI|KONU|DAVA KONUSU|AÇIKLAMALAR|HUKUK[İI] (?:SEBEPLER|NEDENLER|DAYANAK)|DEL[İI]LLER|HUKUK[İI] DEL[İI]LLER|SONUÇ(?: VE (?:TALEP|[İI]STEM))?|[İI]STEM SONUCU|TAR[İI]H|[İI]MZA|EKLER|EK';
const heading = new RegExp('^[\\s#>*_]*(' + names + ')(?!\\p{L})[\\s*_]*(?::[\\s*_]*(.*))?$', 'u');
type Section = { name: string; from: number; to: number };
/** Dilekçenin büyük harfle yazılmış bölümleri; satır aralığıyla. */
function sections(lines: string[]): Section[] {
  const found = lines.flatMap((line, at) => {
    const name = heading.exec(line)?.[1];
    return name ? [{ name, from: at, to: lines.length }] : [];
  });
  return found.map((item, i) => ({ ...item, to: found[i + 1]?.from ?? lines.length }));
}
const body = (lines: string[], section?: Section) => (section ? lines.slice(section.from, section.to).join('\n').replace(new RegExp('^[\\s#>*_]*(?:' + names + ')', 'u'), '') : '');

// [ad, KONU'daki yazımı, SONUÇ VE TALEP'te aranan yazım]
const claims: [string, RegExp, RegExp][] = [
  ['tahliye', /tahliye/u, /tahliye|boşaltıl/u],
  ['kira bedelinin tespiti', /kira (?:bedel|para)\p{L}* .{0,20}(?:tespit|belirlen|uyarla)|kira tespit/u, /tespit|belirlen|uyarla/u],
  ['kira alacağı', /kira (?:alaca|borc)|kira bedel\p{L}* .{0,15}(?:tahsil|öden)/u, /kira|alaca|tahsil|öden/u],
  ['işe iade', /işe iade|feshin geçersiz/u, /işe iade|feshin geçersiz/u],
  ['kıdem tazminatı', /kıdem/u, /kıdem/u],
  ['ihbar tazminatı', /ihbar tazminat/u, /ihbar/u],
  ['fazla çalışma ücreti', /fazla (?:çalışma|mesai)/u, /fazla (?:çalışma|mesai)/u],
  ['yıllık izin ücreti', /yıllık (?:ücretli )?izin/u, /yıllık (?:ücretli )?izin|izin ücret/u],
  ['maddi tazminat', /maddi (?:ve manevi )?tazminat/u, /maddi/u],
  ['manevi tazminat', /manevi tazminat/u, /manevi/u],
  ['boşanma', /boşanma/u, /boşanma/u],
  ['velayet', /velayet/u, /velayet/u],
  ['nafaka', /nafaka/u, /nafaka/u],
  ['itirazın iptali', /itirazın iptali/u, /itiraz\p{L}*.{0,40}iptal|iptal\p{L}*.{0,40}itiraz/u],
  ['itirazın kaldırılması', /itirazın.{0,25}kaldırılması/u, /itiraz\p{L}*.{0,40}kaldırıl/u],
  ['icra inkâr tazminatı', /inkar tazminat/u, /inkar/u],
  ['menfi tespit', /menfi tespit|borçlu olmadığ/u, /menfi|borçlu olma/u],
  ['istirdat', /istirdat/u, /istirdat|iade|geri (?:al|ver)/u],
  ['tapu iptali ve tescil', /tapu iptal/u, /tapu|tescil/u],
  ['ortaklığın giderilmesi', /ortaklığın giderilmesi/u, /ortaklı|satış|taksim/u],
  ['işlemin iptali', /işlem\p{L}* iptal/u, /iptal/u],
  ['yürütmenin durdurulması', /yürütme\p{L}* durdur/u, /yürütme\p{L}* .{0,15}durdur/u],
  ['ihtiyati tedbir', /ihtiyati tedbir/u, /tedbir/u],
  ['ihtiyati haciz', /ihtiyati haci?z/u, /ihtiyati haci?z/u],
  ['faiz', /faiz/u, /faiz/u],
  ['alacak', /alaca[kğ]/u, /alaca[kğ]|tahsil|öden|\[tutar|(?<!\p{L})tl(?!\p{L})/u],
];
/** KONU'da istenip SONUÇ VE TALEP'te bulunmayan talepler. Bölümlerden biri yoksa karşılaştırma yapılmaz. */
export function missingClaims(answer: string): string[] {
  const lines = answer.split('\n');
  const parts = sections(lines);
  const subject = lower(body(lines, parts.find(({ name }) => /KONU/u.test(name))));
  const result = lower(body(lines, parts.find(({ name }) => /^SONUÇ|[İI]STEM SONUCU/u.test(name))));
  if (!subject.trim() || !result.trim() || /cevap|istinaf|temyiz/u.test(subject)) return [];
  return claims.filter(([, asked, wanted]) => asked.test(subject) && !wanted.test(result)).map(([name]) => name);
}

export const mediationRecord = 'Arabuluculuk son tutanağı [TARİH / NUMARA]';
const record = /son tutana/iu;
/** Dava şartı arabuluculukta açıklama paragrafı, delil ve ek satırı taslakta yoksa eklenir. */
function withMediation(answer: string, question: string, doc: string): string {
  const start = answer.split('\n');
  const parts = sections(start);
  const subject = body(start, parts.find(({ name }) => /KONU/u.test(name)));
  const explanations = parts.find(({ name }) => name === 'AÇIKLAMALAR');
  // Yalnız dava dilekçesi: cevap, istinaf, itiraz ve başvuru dilekçelerinde dava şartı eklenmez.
  if (!explanations || !/DAVACI/u.test(answer) || /cevap|istinaf|temyiz|itiraz(?!ın)|icra (?:daire|müdür)/u.test(lower(subject))) return answer;
  const [rule] = mediation(question + '\nDava dilekçesi. ' + subject, doc);
  if (!rule?.except) return answer;
  const lines = [...start];
  const add = (name: RegExp, text: (own: string[]) => string, known: RegExp, missing?: string) => {
    const part = sections(lines).filter((item) => name.test(item.name)).at(-1);
    if (!part) return missing ? void lines.push('', '**' + missing + '**', text([])) : undefined;
    const own = lines.slice(part.from, part.to);
    if (known.test(own.join('\n'))) return;
    let at = part.to;
    while (at > part.from + 1 && !lines[at - 1].trim()) at--;
    lines.splice(at, 0, text(own));
  };
  add(/^AÇIKLAMALAR$/u, (own) => {
    const last = Math.max(0, ...own.map((line) => Number(/^[\s*_]*(\d{1,2})[.)]/u.exec(line)?.[1] ?? 0)));
    return (last ? last + 1 + '. ' : '') + 'Dava şartı olan arabuluculuk süreci tamamlanmış, taraflar anlaşamamıştır. Arabuluculuk son tutanağı [TARİH / NUMARA] dilekçe ekindedir (' + rule.cite + ').';
  }, /arabulucu/iu);
  add(/DEL[İI]LLER/u, () => '- ' + mediationRecord, record);
  add(/^EK(?:LER)?$/u, () => '- ' + mediationRecord, record, 'EKLER');
  return '**Bu davada arabuluculuk dava şartıdır (' + rule.cite + '). Son tutanağı almadan dava açmayın. ' + rule.except + '**\n\n' + lines.join('\n');
}

/** SONUÇ VE TALEP'te "en yüksek faiz" istenirken KONU'da kalan "yasal faiz" sözü çelişkidir; KONU'da yalnız "faiz" kalır. */
function sameInterest(answer: string): string {
  const lines = answer.split('\n');
  const parts = sections(lines);
  const result = lower(body(lines, parts.find(({ name }) => /^SONUÇ|[İI]STEM SONUCU/u.test(name))));
  const subject = parts.find(({ name }) => /KONU/u.test(name));
  if (!subject || !/en yüksek.{0,25}faiz/u.test(result) || /yasal faiz/u.test(result)) return answer;
  return lines.map((line, at) => (at >= subject.from && at < subject.to ? line.replace(/yasal (?=faiz)/giu, '') : line)).join('\n');
}

/** Dava dilekçesi taslağının son denetimi: arabuluculuk kaydı ve KONU ile SONUÇ VE TALEP uyumu. */
export function checkPetition(answer: string, task: string, question: string, doc: string): string {
  if (!['petition', 'objection'].includes(task) || !answer.trim()) return answer;
  const text = sameInterest(task === 'petition' ? withMediation(answer, question, doc) : answer);
  const missing = missingClaims(text);
  return missing.length ? '**KONU bölümünde yazan ancak SONUÇ VE TALEP bölümünde bulunmayan talep: ' + missing.join(', ') + '. Taslağı kullanmadan önce tamamlayın.**\n\n' + text : text;
}
