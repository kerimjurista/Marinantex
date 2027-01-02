import type { JSONContent } from '@tiptap/react';
import type { BrowserDocument } from './browser-documents';
import { answerToDocument } from './document-transfer';
import { petitionFromAnswer } from './petition-from-noblerai';
import { buildPetition } from './petitions';
import { isPetition, petitionContent } from './petition-layout';
import { answerBlocks, type Block } from '@/lib/hukuk-ai/draft';

type PartyRole = 'davaci' | 'davali' | 'sikayetci' | 'supheli' | 'magdur' | 'katilan' | 'vekil' | 'diger';
/** Eski Dilekçe Sihirbazı'nın tarayıcıda kalan formu. */
type WizardForm = {
  subject?: string;
  court_name?: string;
  parties?: { role: PartyRole; name: string; representative?: string }[];
  event_summary?: string;
  chronology?: { date?: string; event?: string; related_evidence?: string }[];
  legal_reasons?: string;
  requests?: string[];
  evidence?: string[];
  attachments?: string[];
  city?: string;
  signer_name?: string;
};

const TYPES: Record<string, string> = {
  'Dava Dilekcesi': 'Dava dilekçesi',
  'Cevap Dilekcesi': 'Cevap dilekçesi',
  'Sikayet Dilekcesi': 'Şikâyet dilekçesi',
  'Itiraz Dilekcesi': 'İtiraz dilekçesi',
  'Beyan Dilekcesi': 'Beyan dilekçesi',
  'Tespit Dilekcesi': 'Tespit dilekçesi',
};
const ROLES: Record<PartyRole, string> = {
  davaci: 'DAVACI', davali: 'DAVALI', sikayetci: 'ŞİKÂYETÇİ', supheli: 'ŞÜPHELİ', magdur: 'MAĞDUR', katilan: 'KATILAN', vekil: 'VEKİL', diger: 'DİĞER',
};
const LAWYER: [string, string] = ['VEKİLİ', 'Av. {{avukat}}'];
const list = (text: string) => text.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
/** Tek istek cümlenin içine gömülür; ayrı satırda kalsın diye boş ikinci istek eklenir. */
const requests = (items: string[]) => (items.length ? (items.length === 1 ? [...items, '{{diğer talep}}'] : items) : ['{{talep sonucu}}', '{{diğer talep}}']);

function parseDate(value: string): Date | null {
  const raw = value.trim();
  if (!raw) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const isoDate = new Date(`${raw}T00:00:00`);
    return Number.isNaN(isoDate.getTime()) ? null : isoDate;
  }

  const dotParts = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!dotParts) {
    return null;
  }

  const [, dd, mm, yyyy] = dotParts;
  const parsed = new Date(`${yyyy}-${mm}-${dd}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateForPetition(value: string): string {
  const parsed = parseDate(value);
  if (!parsed) {
    return value.trim() || 'belirtilmemiş';
  }

  const day = parsed.getDate().toString().padStart(2, '0');
  const month = (parsed.getMonth() + 1).toString().padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}.${month}.${year}`;
}

/** "Ankara 3. İş Mahkemesi" → "… MAHKEMESİ SAYIN HÂKİMLİĞİNE"; savcılık, müdürlük, daire ve kurul yalnız yönelme eki alır. */
export function authorityHeading(name: string): string {
  const upper = (name.trim() || 'belirtilmemiş').toLocaleUpperCase('tr-TR');
  if (/[IİUÜ]N[AE]$/u.test(upper)) return upper;
  if (/[IİUÜ]$/u.test(upper) && !upper.endsWith('MAHKEMESİ')) return upper + (/[IU]$/u.test(upper) ? 'NA' : 'NE');
  return /MAHKEME|ASLİYE|SULH|BELİRTİLMEMİŞ/u.test(upper) ? `${upper} SAYIN HÂKİMLİĞİNE` : upper;
}

const line = (text: string): Block => ({ kind: 'paragraph', runs: [{ text }] });
/** Noblerai yanıtından dilekçe: yanıt zaten dilekçeyse bütün bölümleriyle aktarılır; değilse bulunan bilgiler yerleşir, bulunmayanlar {{...}} olarak kalır. */
export function petitionFromNoblerai(answer: string, question: string): { name: string; content: JSONContent } {
  const fields = petitionFromAnswer(answer, question);
  const type = fields.petition_type ?? '';
  const name = TYPES[type] ?? 'Dilekçe';
  const written = answerBlocks(answer);
  if (isPetition(written)) return { name, content: petitionContent(written) };
  const [ours, theirs] = type === 'Sikayet Dilekcesi' ? ['ŞİKÂYETÇİ', 'ŞÜPHELİ'] : type === 'Cevap Dilekcesi' ? ['DAVALI', 'DAVACI'] : ['DAVACI', 'DAVALI'];
  const numbered = (items: string[]) => items.map((text, i) => `${i + 1}. ${text}`);
  return {
    name,
    content: petitionContent([
      fields.court_name ? `… ${authorityHeading(fields.court_name)}` : '{{MAHKEME}}',
      `${ours}: {{müvekkil}} (T.C. Kimlik No: {{müvekkil kimlik no}}), {{müvekkil adresi}}`,
      `${LAWYER[0]}: ${LAWYER[1]}`,
      `${theirs}: {{karşı taraf}}, {{karşı taraf adresi}}`,
      `KONU: ${fields.subject || '{{konu}}'}`,
      'AÇIKLAMALAR',
      ...numbered(fields.event_summary ? list(fields.event_summary) : ['{{açıklama}}']),
      'HUKUKİ NEDENLER',
      fields.legal_reasons ? list(fields.legal_reasons).join('; ') : '{{ilgili mevzuat}}',
      'DELİLLER',
      '1. {{deliller}}',
      'SONUÇ VE İSTEM',
      'Yukarıda açıklanan nedenlerle;',
      ...numbered(requests(fields.requests ?? [])),
      'karar verilmesini vekâleten arz ve talep ederiz.',
      '{{tarih}}',
      LAWYER[1],
      'EKLER',
      '1. {{ek}}',
    ].map(line)),
  };
}

function petitionFromForm(form: WizardForm): JSONContent {
  const facts = [
    ...list(form.event_summary ?? ''),
    ...(form.chronology ?? []).filter((item) => item.event?.trim()).map((item) =>
      [item.date && `${formatDateForPetition(item.date)}:`, item.event, item.related_evidence && `(Delil: ${item.related_evidence})`].filter(Boolean).join(' ')),
  ];
  const filled = (items?: string[]) => (items ?? []).map((item) => item.trim()).filter(Boolean);
  return buildPetition({
    to: form.court_name?.trim() ? authorityHeading(form.court_name) : '{{mahkeme}}',
    rows: [
      ...(form.parties ?? []).filter((party) => party.name?.trim()).map((party): [string, string] => [
        ROLES[party.role] ?? 'TARAF', party.name + (party.representative ? ` (Vekili: ${party.representative})` : ''),
      ]),
      ['KONU', form.subject?.trim() || '{{konu}}'],
    ],
    facts: facts.length ? facts : ['{{açıklama}}'],
    law: form.legal_reasons?.trim() || '{{ilgili mevzuat}}',
    evidence: filled(form.evidence).join('; ') || '{{deliller}}',
    asks: requests(filled(form.requests)),
    annexes: filled(form.attachments),
    signer: [form.city, form.signer_name].filter((part) => part?.trim()).join(', ') || undefined,
  });
}

export const wizardKey = (owner: string) => `petition-wizard:autosave:v2:${owner}`;

/** Eski Dilekçe Sihirbazı'nın tarayıcıda kalan taslağı: yazdığı metin ve doldurulan bilgiler ayrı belgeler olur. */
export function wizardDocuments(raw: string | null, now = new Date()): BrowserDocument[] {
  let saved: { documentTitle?: unknown; editableDraftText?: unknown; form?: unknown; savedAt?: unknown } | null;
  try {
    saved = JSON.parse(raw ?? 'null');
  } catch {
    return [];
  }
  if (!saved || typeof saved !== 'object') return [];
  const savedAt = typeof saved.savedAt === 'string' && Number.isFinite(Date.parse(saved.savedAt)) ? saved.savedAt : now.toISOString();
  const name = (typeof saved.documentTitle === 'string' && saved.documentTitle.trim()) || 'Dilekçe taslağı';
  const text = typeof saved.editableDraftText === 'string' ? saved.editableDraftText.trim() : '';
  const form = saved.form && typeof saved.form === 'object' ? (saved.form as WizardForm) : null;
  const written = form && [
    form.subject, form.court_name, form.event_summary, form.legal_reasons,
    ...(form.requests ?? []), ...(form.evidence ?? []), ...(form.attachments ?? []),
    ...(form.parties ?? []).map((party) => party?.name), ...(form.chronology ?? []).map((item) => item?.event),
  ].some((value) => typeof value === 'string' && value.trim());
  const result: BrowserDocument[] = [];
  if (text) result.push({ id: crypto.randomUUID(), name, savedAt, content: answerToDocument(text) });
  // Üretilen metinde numaralar maskeli olabilir; formdaki asılları ayrı belgede korunur.
  if (written) result.push({ id: crypto.randomUUID(), name: text ? `${name} (girilen bilgiler)` : name, savedAt, content: petitionFromForm(form) });
  return result;
}
