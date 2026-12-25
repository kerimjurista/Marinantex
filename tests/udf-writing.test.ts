import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSpeller, type HunspellModule } from '@/lib/udf/proofing/hunspell';
import { findMismatches } from '@/lib/udf/writing/consistency';
import { findIdioms, readIdioms } from '@/lib/udf/writing/idioms';
import { readability, readWriting, type Reader } from '@/lib/udf/writing/report';
import { MAX_REVIEW, parseReview, removal, reviewParts } from '@/lib/udf/writing/review';
import { readSentences } from '@/lib/udf/writing/sentences';
import { NOUN_ROWS, SHAPES, attach, synonyms } from '@/lib/udf/writing/synonyms';

const hints = (text: string, reader: Reader = 'court') => {
  const paragraphs = text.split('\n');
  return readWriting(paragraphs, reader).hints.map(({ kind, paragraph, from, to }) => `${kind}:${paragraphs[paragraph]!.slice(from, to)}`);
};
const long = (count: number) => `${Array.from({ length: count - 1 }, (_, at) => `söz${at}`).join(' ')} bitti.`;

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
    ['Davalı bir sürü borç bıraktı.', 'vague:bir sürü'],
    ['Talep haksızdır!', 'chatty:!'],
    ['Davalı telefonu açmıyo.', 'chatty:açmıyo'],
    ['Belgeleri yarın getiricem.', 'chatty:getiricem'],
    ['Müvekkil parayı yollamış.', 'chatty:yollamış'],
    ['Davalı bu parayı geçenlerde aldı.', 'vague:geçenlerde'],
    ['Davalı tam bir sorumsuzluk abidesidir.', 'harsh:sorumsuzluk abidesidir'],
    ['Zararın arttığını düşünüyoruz.', 'unsure:düşünüyoruz'],
  ])('%s', (text, expected) => expect(hints(text)).toEqual([expected]));

  it.each([
    'Sanık hakkında dolandırıcılık, iftira ve yalan tanıklık suçlarından dava açıldı.',
    'Tanık “sanırım saçma sapan konuştu!” demiştir.',
    'Yalancı tanık dinletildiği ileri sürülmüştür.',
    'Zamanaşımı her halde on yılda dolar.',
    'Temerrüt faizi ve feragat hükümleri saklıdır.',
    'Davalı 12.03.2026 günü bir miktar ödeme yaptı.',
    'Aracın direksiyonu ve fren fonksiyonu incelendi.',
    'Kral III. Murat dönemine ait ferman ayrı ayrı incelendi.',
    'Yargılama gideri 25.000 TL maddi tazminat, 25.000 TL manevi tazminat, 10.000 TL maddi tazminat, 5.000 TL manevi tazminat ve 1.000 TL tazminat üzerinden hesaplandı.',
  ])('gereksiz yere uyarmaz: %s', (text) => expect(hints(text)).toEqual([]));

  it('karşılığı kesin olan yere yazılacak sözü verir, emin olmadığına vermez', () => {
    const fixes = (text: string) => readWriting([text], 'court').hints.map(({ from, to, fix }) => [text.slice(from, to), fix]);
    expect(fixes('Açmıyo. Bi belge yok!')).toEqual([['Açmıyo', 'Açmıyor'], ['Bi', 'Bir'], ['!', '.']]);
    expect(fixes('Neden ödenmedi??')).toEqual([['??', '?']]);
    expect(fixes('Hayır! dedi ve gitti.')).toEqual([['!', undefined]]);
    expect(fixes('Belgeleri yarın getiricem.')).toEqual([['getiricem', undefined]]);
    expect(fixes('Müvekkil parayı yollamış.')).toEqual([['yollamış', undefined]]);
    expect(fixes('Davalının iddiası saçmadır.')).toEqual([['saçmadır', undefined]]);
  });

  it('başka sözlerle yinelenen düşünceyi ilk yeriyle gösterir', () => {
    const { hints: found } = readWriting(['Yazılımın ödeme ekranı çalışmamakta, sipariş kayıtları kaybolmaktadır.', 'Davalı ödeme yaptığını ileri sürmüştür.', 'Siparişlerin kayıtları kaybolmakta ve yazılımdaki ödeme ekranı çalışmamaktadır.'], 'court');
    expect(found).toMatchObject([{ kind: 'echo', paragraph: 2, other: { paragraph: 0 } }]);
  });

  it('azınlıkta kalan kişiyi gösterir', () => {
    expect(hints('Davanın kabulünü talep ederiz. Giderlerin yükletilmesini arz ederiz. Tanık dinletmek istiyorum.')).toEqual(['person:istiyorum']);
  });

  it('deyimi ekli biçiminde ve araya söz girince de tanır', () => {
    const list = readIdioms('gününü gün etmek\noralı olmamak\nkafa tutmak');
    const found = (text: string) => findIdioms(text, list).map(({ from, to }) => text.slice(from, to));
    expect(found('Davalı gününü gün ediyordu, polis de pek oralı bile olmamış.')).toEqual(['gününü gün ediyordu', 'oralı bile olmamış']);
    expect(found('Kafa, tutanakta yazılıdır.')).toEqual([]);
  });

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

describe('yapay zekâ incelemesi', () => {
  const text = 'Davalı “hasta” olduğunu uydurmuştur.\nPara 07.08.2026 günü gönderilmiştir. Zarar daha fazladır.';

  it('yalnız metinde geçen yerleri bir kez alır', () => {
    const answer = [
      'özet | Alacak davasıdır.',
      'sert | Davalı "hasta" olduğunu uydurmuştur | suçlayıcı | Davalı "hasta" olduğunu ileri sürmüştür',
      'sert | uydurmuştur | suçlayıcı | söylemiştir',
      '- konuşma | hiç yazılmamış söz | argo | başka söz',
      'belirsiz | 07.08.2026 günü | gelecekte | {{tarih}} günü',
      '**belirsiz** | Zarar daha fazladır. | tutar yok | Zarar 5.000 TL’dir.',
      'uzun | Para | uzun | kısa',
    ].join('\n');
    expect(parseReview(answer, text)).toEqual({
      summary: 'Alacak davasıdır.',
      dropped: 1,
      findings: [
        { title: 'Sert veya alaycı söz', quote: 'Davalı “hasta” olduğunu uydurmuştur', why: 'suçlayıcı', replacement: 'Davalı “hasta” olduğunu ileri sürmüştür' },
        // Metinde olmayan tutarı uyduran öneri gösterilmez.
        { title: 'Belirsiz veya dayanaksız', quote: 'Zarar daha fazladır.', why: 'tutar yok', replacement: null },
      ],
    });
  });

  it('çıkarma önerisini ve boş sonucu tanır', () => {
    expect(parseReview('özet | Kısa.\nkonuşma | daha | gereksiz | SİL', text).findings[0]!.replacement).toBe('');
    expect(parseReview('özet | Kısa.\nYOK', text)).toEqual({ summary: 'Kısa.', findings: [], dropped: 0 });
    expect(removal('Zarar daha fazladır.', 6, 10)).toEqual({ from: 6, to: 11 });
    expect(removal('Zarar daha', 6, 10)).toEqual({ from: 5, to: 10 });
  });

  it('uzun belgeyi paragrafları bölmeden parçalara ayırır', () => {
    const paragraph = `${'Davalı ödeme yapmadı. '.repeat(50)}`.trim();
    const parts = reviewParts([paragraph, '', paragraph, paragraph, paragraph.repeat(4)]);
    expect(parts.every((part) => part.length <= MAX_REVIEW)).toBe(true);
    expect(parts[0]).toBe(`${paragraph}\n${paragraph}`);
    expect(parts.join('').replace(/\s/g, '')).toHaveLength(`${paragraph.repeat(7)}`.replace(/\s/g, '').length);
  });
});
