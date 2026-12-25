import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSpeller, type HunspellModule } from '@/lib/udf/proofing/hunspell';
import { findMismatches } from '@/lib/udf/writing/consistency';
import { readability, readWriting, type Reader } from '@/lib/udf/writing/report';
import { readSentences } from '@/lib/udf/writing/sentences';
import { NOUN_ROWS, SHAPES, attach, synonyms } from '@/lib/udf/writing/synonyms';

const hints = (text: string, reader: Reader = 'court') => {
  const paragraphs = text.split('\n');
  return readWriting(paragraphs, reader).hints.map(({ kind, paragraph, from, to }) => `${kind}:${paragraphs[paragraph]!.slice(from, to)}`);
};
const long = (count: number) => `${Array.from({ length: count - 1 }, () => 'söz').join(' ')} bitti.`;

describe('cümleler', () => {
  it('kısaltma, tarih, daire numarası ve boş bırakılan yerde cümle bitirmez', () => {
    const text = 'Av. Ali Kaya 12.05.2021 tarihinde T.C. Yargıtay 3. Hukuk Dairesine başvurdu. ... 1. İcra Dairesi yazdı. “Ödedim.” Dedi!';
    expect(readSentences([text]).map(({ from, to }) => text.slice(from, to))).toEqual([
      'Av. Ali Kaya 12.05.2021 tarihinde T.C. Yargıtay 3. Hukuk Dairesine başvurdu.',
      '... 1. İcra Dairesi yazdı.',
      '“Ödedim.”',
      'Dedi!',
    ]);
  });
});

describe('yazı özeti', () => {
  it('sözcükleri sayar, başlıkları cümle ortalamasına katmaz', () => {
    const { stats } = readWriting(['ANKARA ASLİYE HUKUK MAHKEMESİNE', 'DAVACI : Ali Kaya', 'Davalı borcunu ödemedi. İhtar da sonuç vermedi.'], 'court');
    expect(stats).toMatchObject({ words: 14, sentences: 1, average: 4, longest: 4, ease: null });
  });

  it('Ateşman aralıklarını kullanır', () => {
    expect([[1.5, 5], [2.5, 8], [2.6, 12], [2.8, 18], [3.2, 30]].map(([syllables, words]) => readability(syllables!, words!))).toEqual(['veryEasy', 'easy', 'medium', 'hard', 'veryHard']);
  });

  it('uzun cümle sınırı okuyana göre değişir', () => {
    expect(hints(long(40))).toEqual([]);
    expect(hints(long(40), 'client')).toHaveLength(1);
    expect(hints(long(51))).toHaveLength(1);
  });

  it.each([
    ['Davalının iddiası saçmadır.', 'harsh:saçmadır'],
    ['Davalının iddiası saçma sapan.', 'harsh:saçma sapan'],
    ['Sanırım ödeme yapılmadı.', 'unsure:Sanırım'],
    ['Davalı bir sürü borç bıraktı.', 'chatty:bir sürü'],
    ['Talep haksızdır!', 'chatty:!'],
  ])('%s', (text, expected) => expect(hints(text)).toEqual([expected]));

  it.each([
    'Sanık hakkında dolandırıcılık, iftira ve yalan tanıklık suçlarından dava açıldı.',
    'Tanık “sanırım saçma sapan konuştu!” demiştir.',
    'Yalancı tanık dinletildiği ileri sürülmüştür.',
    'Zamanaşımı her halde on yılda dolar.',
    'Temerrüt faizi ve feragat hükümleri saklıdır.',
  ])('gereksiz yere uyarmaz: %s', (text) => expect(hints(text)).toEqual([]));

  it('müvekkil yazısında terimi bir kez açıklar', () => {
    expect(hints('Temerrüt tarihi ayrıca bildirildi. Temerrüde düşen borçlu öder.', 'client')).toEqual(['jargon:Temerrüt']);
  });

  it('üç cümle aynı sözle başlarsa söyler', () => {
    expect(hints('Müvekkil borcu tamamen ödedi. Müvekkil malı teslim etti.')).toEqual([]);
    expect(hints('Müvekkil borcu tamamen ödedi. Müvekkil malı teslim etti.\nMüvekkil ihtar da çekti.')).toHaveLength(3);
  });
});

describe('tutarlılık', () => {
  const unified = (text: string, pick = 0) =>
    findMismatches([text]).map(({ variants, rewrite }) =>
      variants
        .flatMap((variant) => variant.places)
        .sort((a, b) => b.from - a.from)
        .reduce((next, { from, to }) => next.slice(0, from) + rewrite(next.slice(from, to), variants[pick]!) + next.slice(to), text),
    );
  it.each([
    ['12.05.2021 ve 13.05.2021 ile 1/6/2021', '12.05.2021 ve 13.05.2021 ile 1.6.2021'],
    ['5.000 TL, 1.250.000,50 TL ve 12500 TL', '5.000 TL, 1.250.000,50 TL ve 12.500 TL'],
    ['TBK m. 49, m. 50 ve md. 51', 'TBK m. 49, m. 50 ve m. 51'],
    ['vekâletname, Vekâlet ve VEKALET', 'vekâletname, Vekâlet ve VEKÂLET'],
    ['Davacı Ali Yılmaz ile Yılmaz’ın kardeşi Can Yilmaz ve CAN YILMAZ', 'Davacı Ali Yılmaz ile Yılmaz’ın kardeşi Can Yılmaz ve CAN YILMAZ'],
  ])('%s', (text, expected) => expect(unified(text)).toEqual([expected]));

  it('az kullanılan biçim de seçilebilir', () => {
    expect(unified('12.05.2021 ve 13.05.2021 ile 01/06/2021', 1)).toEqual(['12/05/2021 ve 13/05/2021 ile 01/06/2021']);
  });

  it.each([
    'Hala hayatta olan hala oğlu hâlâ gelmedi. Kar yağdı, kâr etti.',
    'Dava tarihi 12.05.2021, esas 2020/123, daire 5/6 pay, 0532.123.45.67',
    'Hasan Yılmaz ile Hakan Yılmaz ve “Can Yilmaz” yazısı',
    '2021 yılında 5.000 TL ödendi, sicil no 123456.',
  ])('gereksiz yere uyarmaz: %s', (text) => expect(findMismatches([text])).toEqual([]));
});

describe('eş anlamlılar', () => {
  it.each([
    ['taleplerimizin', 'istemlerimizin'],
    ['TALEBİNİ', 'İSTEMİNİ'],
    ['Sözleşmenin', 'Mukavelenin,Akdin'],
    ['usulünü', 'yöntemini'],
    ['izni', 'müsaadeyi,müsaadesi'],
    ['Bu nedenle', 'Bu sebeple,Bundan dolayı'],
    ['fesih', ''],
    ['sebepsiz', ''],
    ['', ''],
  ])('%s', (word, expected) => expect(synonyms(word).join()).toBe(expected));

  it('ekli bütün biçimler sözlükte vardır', async () => {
    const folder = `${process.cwd()}/public/yazim`;
    const engine = (await import(/* @vite-ignore */ pathToFileURL(`${folder}/hunspell.js`).href)) as { default: () => Promise<HunspellModule> };
    const unpack = (name: string) => new Uint8Array(gunzipSync(readFileSync(`${folder}/${name}.gz`)));
    const { spell } = createSpeller(await engine.default(), unpack('tr.aff'), unpack('tr.dic'));
    const wrong = NOUN_ROWS.flat().flatMap((noun) => SHAPES.map((shape) => attach(noun, shape)).filter((word) => !spell(word)));
    expect(wrong).toEqual([]);
  }, 30_000);
});
