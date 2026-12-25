import type { JSONContent } from '@tiptap/react';
import { authorityHeading, formatDateForPetition } from '@/lib/petition-wizard/engine';
import { petitionFromAnswer } from '@/lib/petition-wizard/from-noblerai';
import type { PetitionGenerateInput, PetitionPartyRole } from '@/lib/petition-wizard/types';
import type { BrowserDocument } from './browser-documents';
import { answerToDocument } from './document-transfer';
import { buildPetition } from './petitions';

const TYPES: Record<string, string> = {
  'Dava Dilekcesi': 'Dava dilekçesi',
  'Cevap Dilekcesi': 'Cevap dilekçesi',
  'Sikayet Dilekcesi': 'Şikâyet dilekçesi',
  'Itiraz Dilekcesi': 'İtiraz dilekçesi',
  'Beyan Dilekcesi': 'Beyan dilekçesi',
  'Tespit Dilekcesi': 'Tespit dilekçesi',
};
const ROLES: Record<PetitionPartyRole, string> = {
  davaci: 'DAVACI', davali: 'DAVALI', sikayetci: 'ŞİKÂYETÇİ', supheli: 'ŞÜPHELİ', magdur: 'MAĞDUR', katilan: 'KATILAN', vekil: 'VEKİL', diger: 'DİĞER',
};
const LAWYER: [string, string] = ['VEKİLİ', 'Av. {{avukat}}'];
const list = (text: string) => text.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
/** Tek istek cümlenin içine gömülür; ayrı satırda kalsın diye boş ikinci istek eklenir. */
const requests = (items: string[]) => (items.length ? (items.length === 1 ? [...items, '{{diğer talep}}'] : items) : ['{{talep sonucu}}', '{{diğer talep}}']);

/** Noblerai yanıtından dilekçe: yanıtta bulunan bölümler yerleşir, bulunmayanlar {{...}} olarak kalır. */
export function petitionFromNoblerai(answer: string, question: string): { name: string; content: JSONContent } {
  const fields = petitionFromAnswer(answer, question);
  const type = fields.petition_type ?? '';
  const [ours, theirs] = type === 'Sikayet Dilekcesi' ? ['ŞİKÂYETÇİ', 'ŞÜPHELİ'] : type === 'Cevap Dilekcesi' ? ['DAVALI', 'DAVACI'] : ['DAVACI', 'DAVALI'];
  return {
    name: TYPES[type] ?? 'Dilekçe',
    content: buildPetition({
      to: fields.court_name ? authorityHeading(fields.court_name) : '{{mahkeme}}',
      rows: [
        [ours, '{{müvekkil}} (T.C. Kimlik No: {{müvekkil kimlik no}}), {{müvekkil adresi}}'],
        LAWYER,
        [theirs, '{{karşı taraf}}, {{karşı taraf adresi}}'],
        ['KONU', fields.subject || '{{konu}}'],
      ],
      facts: fields.event_summary ? list(fields.event_summary) : ['{{açıklama}}'],
      law: fields.legal_reasons ? list(fields.legal_reasons).join('; ') : '{{ilgili mevzuat}}',
      evidence: '{{deliller}}',
      asks: requests(fields.requests ?? []),
      annexes: ['{{ek}}'],
    }),
  };
}

function petitionFromForm(form: Partial<PetitionGenerateInput>): JSONContent {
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
  const form = saved.form && typeof saved.form === 'object' ? (saved.form as Partial<PetitionGenerateInput>) : null;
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
