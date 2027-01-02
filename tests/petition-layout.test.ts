import { expect, describe, it } from 'vitest';
import type { JSONContent } from '@tiptap/react';
import { answerBlocks, editorContent } from '@/lib/hukuk-ai/draft';
import { isPetition, petitionContent } from '@/lib/udf/petition-layout';
import { petitionFromNoblerai } from '@/lib/udf/petition-draft';
import { docModelToEditorJson, exportUdfFromEditorJson, importUdfArchive } from '@/apps/web/lib/editor/udf';

// Noblerai'nin gerçek çıktılarındaki dört yazım biçimi: satır içi ve ayrı satırda konu, tireli ve numaralı delil, bitişik kapanış.
const suit = `**Bu davada arabuluculuk dava şartıdır (İş Mahkemeleri Kanunu m. 3). Son tutanağı almadan dava açmayın.**

… İŞ MAHKEMESİNE

TARAFLAR
DAVACI: [AD SOYAD] ([KİMLİK NUMARASI]), [ADRES]
VEKİLİ: [AVUKAT AD SOYAD], [ADRES]
DAVALI: [UNVAN], [ADRES]
DAVA DEĞERİ: [TUTAR] TL

KONU
Kıdem tazminatı ile ücret alacaklarının tahsili talebidir.

AÇIKLAMALAR
1. Davacı [AD SOYAD], davalıya ait işyerinde çalışmıştır.

2. Davacının **iki aylık** ücreti ödenmemiştir (4857 sayılı İş Kanunu m. 32).

HUKUKİ SEBEPLER
4857 sayılı İş Kanunu m. 24, 32.

DELİLLER
- Ücret bordroları
- Arabuluculuk son tutanağı [TARİH / NUMARA]

SONUÇ VE TALEP
Yukarıda açıklanan nedenlerle;
1. [TUTAR] TL kıdem tazminatının davalıdan tahsiline,
2. [TUTAR] TL ücret alacağının davalıdan tahsiline,
3. Yargılama giderleri ve vekâlet ücretinin davalıya yükletilmesine karar verilmesini vekâleten talep ederim.

Tarih: [TARİH]
DAVACI VEKİLİ
[AVUKAT AD SOYAD]
İmza

EKLER:
1. Arabuluculuk son tutanağı [TARİH / NUMARA]
2. Vekâletname sureti`;
const text = (node: JSONContent): string => (node.text ?? '') + (node.content ?? []).map(text).join(node.type === 'paragraph' ? '' : '\n');
const at = (doc: JSONContent, part: string) => doc.content!.find((node) => text(node).includes(part))!;
const points = (value: unknown) => parseFloat(String(value ?? 0));

describe('dilekçe düzeni', () => {
  const doc = petitionContent(answerBlocks(suit));
  it('makam ortalı ve kalındır, üstündeki uyarı belgeye girmez', () => {
    expect(text(doc.content![0])).toBe('{{yer}} İŞ MAHKEMESİNE');
    expect(doc.content![0].attrs).toMatchObject({ textAlign: 'center' });
    expect(text(doc)).not.toContain('dava açmayın');
    expect(text(doc)).not.toContain('TARAFLAR');
  });
  it('taraf satırları aynı sütunda başlar ve dosyadan dolan alanları kullanır', () => {
    const rows = ['DAVACI', 'VEKİLİ', 'DAVALI', 'DAVA DEĞERİ', 'KONU'].map((label) => doc.content!.find((node) => text(node).startsWith(label + '\t'))!);
    expect(new Set(rows.map((row) => row.attrs!.tabStops)).size).toBe(1);
    expect(rows.map(text)).toEqual([
      'DAVACI\t: {{müvekkil}} ({{müvekkil kimlik no}}), {{müvekkil adresi}}',
      'VEKİLİ\t: Av. {{avukat}}, {{avukat adresi}}',
      'DAVALI\t: {{karşı taraf}}, {{karşı taraf adresi}}',
      'DAVA DEĞERİ\t: {{dava değeri}} TL',
      'KONU\t: Kıdem tazminatı ile ücret alacaklarının tahsili talebidir.',
    ]);
    for (const row of rows) expect(points(row.attrs!.marginBottom)).toBeGreaterThan(0);
  });
  it('bölüm başlıklarının üstünde ve altında boşluk vardır, boş paragraf yoktur', () => {
    for (const name of ['AÇIKLAMALAR', 'HUKUKİ SEBEPLER', 'DELİLLER', 'SONUÇ VE TALEP', 'EKLER']) {
      const heading = doc.content!.find((node) => text(node) === name)!;
      expect(points(heading.attrs!.marginTop)).toBeGreaterThan(10);
      expect(points(heading.attrs!.marginBottom)).toBeGreaterThan(5);
      expect(heading.content![0].marks).toEqual([{ type: 'bold' }]);
    }
    expect(doc.content!.every((node) => text(node).trim())).toBe(true);
  });
  it('açıklamalar tek numaralı listedir, satır içi kalın yazı korunur', () => {
    const list = at(doc, 'işyerinde çalışmıştır');
    expect(list.type).toBe('orderedList');
    expect(list.content).toHaveLength(2);
    expect(text(list)).toContain('Davacı {{müvekkil}}, davalıya');
    expect(JSON.stringify(list)).toContain('{"type":"text","text":"iki aylık","marks":[{"type":"bold"}]}');
  });
  it('deliller numaralanır, iki ayrı tutar ayrı sorulur, kapanış istemden ayrılır', () => {
    expect(at(doc, 'Ücret bordroları').type).toBe('orderedList');
    const asks = at(doc, 'kıdem tazminatının');
    expect(text(asks)).toContain('{{tutar}} TL kıdem');
    expect(text(asks)).toContain('{{tutar 2}} TL ücret');
    expect(text(asks.content![2])).toBe('Yargılama giderleri ve vekâlet ücretinin davalıya yükletilmesine,');
    expect(at(doc, 'karar verilmesini vekâleten').type).toBe('paragraph');
  });
  it('imza sağdadır, ekler en sondadır', () => {
    for (const part of ['{{tarih}}', 'DAVACI VEKİLİ', 'Av. {{avukat}}', '(İmza)']) {
      const node = doc.content!.findLast((item) => text(item).trim() === part)!;
      expect(points(node.attrs!.marginLeft)).toBeGreaterThan(300);
    }
    expect(text(doc.content!.at(-1)!)).toContain('Vekâletname sureti');
  });
  it('yanıttaki hiçbir bilgi kaybolmaz', () => {
    const written = text(doc);
    for (const part of ['4857 sayılı İş Kanunu m. 24, 32.', 'Ücret bordroları', 'Yukarıda açıklanan nedenlerle;', 'Vekâletname sureti', 'm. 32)']) expect(written).toContain(part);
  });
  it('“Dilekçe olarak hazırla” aynı belgeyi verir', () => {
    expect(petitionFromNoblerai(suit, 'Kıdem tazminatı için dava dilekçesi hazırla')).toEqual({ name: 'Dava dilekçesi', content: doc });
  });
  it('UDF dosyasına yazılıp geri açılınca düzen bozulmaz', async () => {
    const result = exportUdfFromEditorJson(doc);
    const back = docModelToEditorJson((await importUdfArchive(result.archive)).docModel);
    expect(result.warnings).toEqual([]);
    expect(text(back).replace(/\s+/g, ' ')).toBe(text(doc).replace(/\s+/g, ' '));
    for (const part of ['İŞ MAHKEMESİNE', 'DAVACI\t', 'AÇIKLAMALAR', 'Av. {{avukat}}'])
      for (const key of ['marginTop', 'marginBottom', 'marginLeft', 'textIndent'])
        expect([part, key, Math.round(points(at(back, part).attrs![key]))]).toEqual([part, key, Math.round(points(at(doc, part).attrs![key]))]);
    expect(['İŞ MAHKEMESİNE', '(İmza)'].map((part) => at(back, part).attrs!.textAlign)).toEqual(['center', 'center']);
  });
});

it('maske etiketleri boşluğa çevrilmez', () => {
  const doc = petitionContent(answerBlocks(suit.replace('DAVACI: [AD SOYAD]', 'DAVACI: [KİŞİ-1]')));
  expect(text(doc)).toContain('DAVACI\t: [KİŞİ-1] ({{müvekkil kimlik no}})');
});
it('dilekçe olmayan yanıt dilekçe sayılmaz; başlık, liste ve paragraf aralıklı yazılır', () => {
  const blocks = answerBlocks('## Konu\nKira artışı.\n- Birinci\n- İkinci\n\n1. Adım\n2. Adım');
  expect(isPetition(blocks)).toBe(false);
  const doc = editorContent(blocks);
  expect(doc.content.map((node) => node.type)).toEqual(['paragraph', 'paragraph', 'bulletList', 'orderedList']);
  expect(doc.content[1].attrs!.marginBottom).toBeTruthy();
});
