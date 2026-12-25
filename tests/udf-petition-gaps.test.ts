import { expect, it } from 'vitest';
import { hasGaps } from '@/lib/udf/gaps';
import { petitionFromNoblerai, wizardDocuments } from '@/lib/udf/petition-draft';
import { PETITIONS } from '@/lib/udf/petitions';
import { readPersonalization } from '@/lib/personalization/settings';
import { personalNav } from '@/components/layout/workspace-nav';

const text = (node: { text?: string; content?: unknown[] }): string => (node.text ?? '') + (node.content ?? []).map((item) => text(item as never)).join('\n');

it('hazır dilekçelerin hepsinde doldurulacak alan bulur', () => {
  expect(PETITIONS.every((item) => hasGaps(item.content))).toBe(true);
  expect(hasGaps({ type: 'doc', content: [{ type: 'text', text: 'düz metin' }] })).toBe(false);
});

it('Noblerai yanıtını dilekçeye yerleştirir, bilinmeyeni alan olarak bırakır', () => {
  const { name, content } = petitionFromNoblerai('Kiracı kirayı ödememiştir. Tahliye davası Sulh Hukuk Mahkemesi önünde açılır.', 'Kiracının tahliyesi için dava dilekçesi hazırla');
  const written = text(content);
  expect(name).toBe('Dava dilekçesi');
  expect(written).toContain('SULH HUKUK MAHKEMESİ SAYIN HÂKİMLİĞİNE');
  expect(written).toContain('Kiracı kirayı ödememiştir.');
  expect(written).toContain('{{müvekkil}}');
});

it('eski sihirbaz taslağını metni ve girilen bilgileriyle taşır', () => {
  const form = { subject: 'Alacak', petition_type: 'Dava Dilekcesi', court_name: 'Ankara 1. İş Mahkemesi', parties: [{ role: 'davaci', name: 'Örnek Kişi' }], event_summary: 'Ücret ödenmedi.', requests: ['Alacağın tahsili'], evidence: [], attachments: [], chronology: [{ date: '2025-01-02', event: 'Fesih' }] };
  const docs = wizardDocuments(JSON.stringify({ documentTitle: 'Alacak davası', editableDraftText: 'Yazdığım metin', form, savedAt: '2026-01-01T00:00:00.000Z' }));
  expect(docs.map((item) => item.name)).toEqual(['Alacak davası', 'Alacak davası (girilen bilgiler)']);
  expect(text(docs[0].content)).toContain('Yazdığım metin');
  for (const part of ['ANKARA 1. İŞ MAHKEMESİ', 'Örnek Kişi', 'Ücret ödenmedi.', '02.01.2025', 'Alacağın tahsili']) expect(text(docs[1].content)).toContain(part);
  expect(wizardDocuments(null)).toEqual([]);
  expect(wizardDocuments('{bozuk')).toEqual([]);
  expect(wizardDocuments(JSON.stringify({ form: { parties: [{ role: 'davaci', name: '' }] } }))).toEqual([]);
});

it('kaldırılan bölüm ve sayfa eski ayarlarda durursa diğer seçimler korunur', () => {
  expect(readPersonalization({ hiddenWidgets: ['attention', 'calendar', 'quick', 'cases'] }).hiddenWidgets).toEqual(['calendar']);
  expect(personalNav({ pinned: ['/tools/dilekce-sihirbazi'], hidden: [] })[0]).toMatchObject({ label: 'Sabitlediklerim', items: [{ href: '/tools/udf' }] });
});
