import { answerSections, readReview, structuredReview } from '@/lib/hukuk-ai/review';
import { citations } from '@/lib/hukuk-ai/markdown';
import { modes } from '@/lib/hukuk-ai/context';
import { stripNotices, unverified } from '@/lib/hukuk-ai/guard';
import type { PetitionGenerateInput } from './types';

// Aktarım yalnız sekme oturumunda (sessionStorage) tutulur; yanıt metni URL'ye yazılmaz.
export const transferKey = 'lex.transfer.wizard';
export type Transfer = { id: string; text: string; title: string; at: number };
export function readTransfer(raw: string | null, id: string | null): Transfer | null {
  try {
    const item = JSON.parse(raw || 'null');
    return item && id && item.id === id && typeof item.text === 'string' && item.text.trim() &&
      typeof item.title === 'string' && Number.isFinite(item.at) ? item : null;
  } catch {
    return null;
  }
}

type Fields = Partial<Pick<PetitionGenerateInput,
  'petition_type' | 'subject' | 'court_name' | 'event_summary' | 'legal_reasons' | 'requests'>>;
export const transferLabels: Record<keyof Fields, string> = {
  petition_type: 'Dilekçe türü',
  subject: 'Konu',
  court_name: 'Mahkeme adı',
  event_summary: 'Açıklamalar',
  legal_reasons: 'Hukuki sebepler',
  requests: 'Talepler',
};

const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const plain = (text: string) =>
  text
    .replaceAll(unverified, '(doğrulanmadı — resmî kaynaktan teyit edin)')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
const items = (text: string) =>
  plain(text).split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);

// Aktarılan yanıtın tamamı, sohbetteki bölüm adlarıyla düz metin olarak.
export function transferText(text: string): string {
  const body = stripNotices(text).body;
  if (!structuredReview(body)) return plain(body);
  const [analysis, dates, risks, missing, law, rulings] = readReview(body);
  const parts = [analysis, [law, rulings].filter(Boolean).join('\n'), risks, [missing, dates].filter(Boolean).join('\n')];
  return answerSections.map((name, i) => parts[i] && name + '\n' + plain(parts[i]).replace(/^[-*]\s+/gm, '• ')).filter(Boolean).join('\n\n');
}

function petitionType(text: string): string {
  const q = lower(text);
  if (/cevap dilekçe/u.test(q)) return 'Cevap Dilekcesi';
  if (/itiraz dilekçe|(?:cezasına|emrine|kararına|karara) itiraz/u.test(q)) return 'Itiraz Dilekcesi';
  if (/ş[iî]k[aâ]yet dilekçe|suç duyurusu/u.test(q)) return 'Sikayet Dilekcesi';
  if (/beyan dilekçe/u.test(q)) return 'Beyan Dilekcesi';
  if (/tespit dilekçe|tespit(?:i)? davası/u.test(q)) return 'Tespit Dilekcesi';
  if (/dava dilekçe|(?<!\p{L})dava(?:sı|sını|yı)? aç|(?<!\p{L})davası/u.test(q)) return 'Dava Dilekcesi';
  return '';
}

const courts = [
  'Sulh Hukuk Mahkemesi', 'Asliye Hukuk Mahkemesi', 'Asliye Ticaret Mahkemesi', 'Asliye Ceza Mahkemesi',
  'Ağır Ceza Mahkemesi', 'Sulh Ceza Hâkimliği', 'İcra Hukuk Mahkemesi', 'İcra Ceza Mahkemesi', 'İş Mahkemesi',
  'Aile Mahkemesi', 'Tüketici Mahkemesi', 'İdare Mahkemesi', 'Vergi Mahkemesi', 'Kadastro Mahkemesi',
];
// Birden fazla mahkeme geçiyorsa hangisinin görevli olduğu metinden anlaşılamaz; alan boş kalır.
function courtName(text: string): string {
  const q = lower(text).replaceAll('hakimli', 'hâkimli');
  const found = courts.filter((name) =>
    new RegExp('(?<!\\p{L})' + lower(name).replace(/(?:si|ği)$/u, ''), 'u').test(q));
  return found.length === 1 ? found[0] : '';
}

function subjectOf(question: string, summary: string): string {
  const asked = (modes as readonly string[]).includes(question.trim()) ? '' : question.trim();
  const cut = asked
    .replace(/\s*(?:(?:için|hakkında|konulu|ilişkin)\s+(?:bana\s+)?(?:bir\s+)?(?:(?:cevap|itiraz|ş[iî]k[aâ]yet|beyan|tespit)\s+)?)?(?:bir\s+)?(?:dava\s+)?dilekçe(?:si|sini|yi)?(?:\s+taslağı(?:nı)?)?\s+(?:hazırla|yaz|oluştur)\p{L}*[.!?\s]*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const value = cut || asked || summary.split(/(?<=[.!?])\s/)[0] || '';
  return clip(value.charAt(0).toLocaleUpperCase('tr-TR') + value.slice(1), 150);
}

// "Sonraki adım" çoğunlukla eksik bilgi listesidir. Dilekçenin istem bölümüne yalnız talep niteliğindeki satırlar girer.
const request =
  /(?:karar verilmesi|hükmedilmesi|talep edilmesi|tahliyesi|tahsili|ödenmesi|ödetilmesi|tazmini|iptali|tespiti|feshi|iadesi|kaldırılması|durdurulması|reddi|kabulü|yükletilmesi|uyarlanması|boşanma)(?:n[ei])?(?:\s+(?:talep|isteyin|istenmesi)\p{L}*(?:\s+ed\p{L}+)?)?[.;]?$/iu;

const draftHeading =
  /^(taraflar|(?:dava\s+)?konu(?:su)?|açıklamalar|hukuk[iî] (?:sebepler|nedenler)|deliller|sonuç ve (?:talep|istem)|ekler)\s*(?::\s*(.*))?$/iu;
function readDraft(text: string) {
  const parts: Record<string, string[]> = { head: [] };
  let current = 'head';
  for (const line of plain(text).split('\n')) {
    const m = lower(line.trim()).match(draftHeading);
    if (m && (m[2] !== undefined || line.trim() === line.trim().toLocaleUpperCase('tr-TR'))) {
      const name = m[1];
      current = name.includes('konu') ? 'subject' : name.startsWith('açık') ? 'facts' : name.startsWith('hukuk') ? 'legal'
        : name.startsWith('sonuç') ? 'requests' : 'other';
      const rest = line.trim().slice(line.trim().indexOf(':') + 1).trim();
      parts[current] ??= [];
      if (m[2] && rest) parts[current].push(rest);
    } else (parts[current] ??= []).push(line);
  }
  const get = (key: string) => (parts[key] ?? []).join('\n').trim();
  return parts.facts ? { head: get('head'), subject: get('subject'), facts: get('facts'), legal: get('legal'), requests: get('requests') } : null;
}

export function petitionFromAnswer(text: string, question: string): Fields {
  const body = stripNotices(text).body;
  const draft = structuredReview(text) ? null : readDraft(body);
  const [analysis, dates, , missing, law, rulings] = readReview(body);
  const facts = plain(draft ? draft.facts : analysis);
  const legal = draft?.legal || [law, rulings].filter(Boolean).join('\n');
  const requests = (draft ? items(draft.requests) : items([missing, dates].join('\n')).filter((line) => request.test(line)))
    .filter((line) => line.length >= 10).map((line) => clip(line, 1200)).slice(0, 40);
  const all: Fields = {
    petition_type: petitionType(question) || petitionType(draft ? '' : analysis) || (draft && /davacı/u.test(lower(body)) ? 'Dava Dilekcesi' : ''),
    subject: draft?.subject ? clip(draft.subject.replace(/\s+/g, ' '), 300) : subjectOf(question, facts),
    court_name: courtName(question) || courtName(draft ? draft.head : analysis),
    event_summary: clip(facts, 12000),
    legal_reasons: clip(items(legal).join('\n') || citations(body).map((c) => c.label).join('\n'), 5000),
    requests,
  };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value.length)) as Fields;
}
