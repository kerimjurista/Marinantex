import { beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ rejected: [] as string[], calls: 0, run: (_: string[]): unknown => ({ ozetler: [] }) }));
vi.mock('next/cache', () => ({ unstable_cache: (run: () => unknown) => run }));
vi.mock('@/lib/config/env.server', () => ({ serverEnv: { GOOGLE_GENERATIVE_AI_API_KEY: 'deneme' } }));
vi.mock('@/lib/ai/model-provider', () => ({ LEGAL_MODEL_ID: 'm', resolveLegalModelWithFallback: async () => ({ model: {} }) }));
vi.mock('ai', async (original) => ({
  ...(await original<typeof import('ai')>()),
  generateObject: async ({ messages }: { messages: Array<{ content: Array<{ type: string; text?: string }> }> }) => {
    const checked = messages[0]!.content.flatMap((part) => (part.text?.includes('Denetlenecek özet:') ? [/^id: (\S+)/.exec(part.text)![1]!] : []));
    if (checked.length) return { object: { sonuclar: checked.map((id) => ({ id, gerekce: '', uygun: !ai.rejected.includes(id) })) } };
    ai.calls += 1;
    return { object: await ai.run(messages[0]!.content.flatMap((part) => /^id: (\S+)/.exec(part.text ?? '')?.[1] ?? [])) };
  },
}));
import { gazetteDateAllowed, loadGazetteDay, loadGazetteExcerpts, loadGazetteSummaries } from '@/lib/news/gazette';
import { decodeGazette, gazetteExcerpt, gazetteNumber, headlineSupported, parseGazetteIssue, usableHeadline, usableSummary } from '@/lib/news/gazette-parse';

const DAY = '2027-01-02';
const link = (file: string, title: string) => `<p><a href="${file}" style="x">––&nbsp;&nbsp; ${title}</a></p>`;
const head = (text: string) => `<b><u><font>${text}</font></u></b>`;
const page = (body: string) => `<html><head><title>T.C.</title></head><p>2 Ocak 2027 Tarihli ve 33478 Sayılı Resmî\n Gazete</p><a href="20270102.pdf"><img></a>${body}`;
const INDEX = page(
  head('YÜRÜTME \n VE İDARE BÖLÜMÜ') + head('YÖNETMELİK') + link('20270102-1.htm', 'Deneme Yönetmeliği') +
  head('ATAMA KARARLARI') + link('20270102-2.pdf', 'Atamalar Hakkında Karar') +
  head('TEBLİĞ') + link('20270102-3.pdf', 'Temerrüt Faiz Oranı') +
  head('YARGI BÖLÜMÜ') + head('YARGITAY KARARI') + link('20270102-4.htm', 'Yargıtay 3. Hukuk Dairesine Ait Karar') +
  head('İLÂN BÖLÜMÜ') + link('20270102-9.htm', 'a - Yargı İlânları') + '<a href="http://www.resmigazete.gov.tr/main.aspx?home=x">b - İlân</a>',
);
const ITEM = '<p>MADDE 1- (1) Bu Yönetmeliğin amacı; 250 liralık deneme ücretini düzenlemektir.</p><p>MADDE 2- (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.</p>';

/** Node 1254 yazamaz; testte geçen Türkçe harfler tek tek kodlanır. */
const MAP: Record<string, number> = { ğ: 0xf0, Ğ: 0xd0, ı: 0xfd, İ: 0xdd, ş: 0xfe, Ş: 0xde, '–': 0x96, '“': 0x93, '”': 0x94, '’': 0x92 };
const bytes = (text: string) => Uint8Array.from([...text].map((letter) => MAP[letter] ?? letter.charCodeAt(0)));
let site: Record<string, string | number> = {};
beforeEach(() => {
  ai.calls = 0;
  ai.rejected = [];
  ai.run = () => ({ ozetler: [] });
  site = { '20270102.htm': INDEX, '20270102-1.htm': ITEM, '20270102-3.pdf': 'pdf', '20270102-4.htm': '<p>Davacı Ali Veli ile davalı arasındaki dava</p>' };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const entry = site[String(url).split('/').at(-1)!] ?? 404;
    return typeof entry === 'number' ? new Response('', { status: entry }) : new Response(bytes(entry));
  }));
});

describe('kısa başlık', () => {
  it('Türkçe harfsiz ve uydurma kısaltmalı başlığı atar', () => {
    expect(usableHeadline('Gec odemelerde temerrut faizi yuzde 41 oldu', null)).toBeNull();
    expect(usableHeadline('TOBAK seçim yönetmeliği değişti', 'TOBB seçim yönetmeliği')).toBeNull();
    expect(usableHeadline('TOBB seçim yönetmeliği değişti.', 'TOBB seçim yönetmeliği')).toBe('TOBB seçim yönetmeliği değişti');
  });
  it('özette ve resmî başlıkta geçmeyen sonucu söyleyen başlığı kabul etmez', () => {
    const title = 'Kamu Kurum ve Kuruluşlarının Ürettikleri Bazı Mal ve Hizmetlerden Ücretsiz veya İndirimli Olarak Faydalanacakların Tespitine İlişkin Karar';
    const summary = '1 Ocak 2027 günü Marmaray ve İZBAN raylı sistem hattı seferlerinden yararlanacak olanlar 4736 sayılı Kanunun 1 inci maddesinden muaftır.';
    expect(headlineSupported('Bazı raylı sistem hatları ücretsiz ve indirimli seyahatten muaf tutuldu', summary, title)).toBe(false);
    expect(headlineSupported('Geç ödemelerde temerrüt faizi yüzde 41 oldu', 'Geç ödemeler için temerrüt faiz oranı yüzde 41,00 olarak belirlenmiştir.', 'Tebliğ')).toBe(true);
  });
  it('noktayla yazılan kuruşu düzeltir', () => {
    expect(usableSummary('Asgari tutar 2.190.00 lira, faiz oranı yüzde 41.00 olarak belirlendi.', null)).toBe('Asgari tutar 2.190,00 lira, faiz oranı yüzde 41,00 olarak belirlendi.');
  });
  it('ikinci denetimden geçmeyen özet gösterilmez', async () => {
    ai.run = () => ({ ozetler: [{ id: '20270102-3', baslik: 'Ücretsiz seyahat kaldırıldı', ozet: 'Ücretsiz seyahat hakkı yılbaşından başlayarak bütün hatlarda kaldırılmıştır.' }] });
    const day = (await loadGazetteDay(DAY))!;
    expect(Object.keys(await loadGazetteSummaries(day))).toEqual(['20270102-3']);
    ai.rejected = ['20270102-3'];
    expect(await loadGazetteSummaries(day)).toEqual({});
  });
  it('özelleştirme ilanı özetlenmez; alıcıların adı geçer', async () => {
    site['20270102.htm'] = page(head('TEBLİĞ') + link('20270102-3.pdf', 'Özelleştirme İdaresi Başkanlığının Kararı'));
    expect(await loadGazetteSummaries((await loadGazetteDay(DAY))!)).toEqual({});
    expect(ai.calls).toBe(0);
  });
});

describe('özetteki sayılar', () => {
  const source = 'Bu Tebliğ 1/1/2027 tarihinde yürürlüğe girer. Tutar 2.190,00 TL, oran yüzde 41,5 olarak uygulanır.';
  it.each(['Tebliğ 1 Ocak 2027 tarihinde yürürlüğe girer, kalan hükümler aynıdır.', 'Yeni tutar 2190 TL oldu ve 01.01.2027 gününden başlayarak uygulanır.'])('aynı sayının başka yazılışını kabul eder: %s', (text) => {
    expect(usableSummary(text, source)).toBe(text);
  });
  it.each(['Yeni tutar 21.900 TL oldu ve yılbaşından başlayarak uygulanır.', 'Oran yüzde 41 oldu ve bundan sonra böyle uygulanacağı yazıldı.', 'Tebliğ 1 Ocak 2026 tarihinde yürürlüğe girer, kalanı aynıdır.'])('belgede olmayan sayıyı atar: %s', (text) => {
    expect(usableSummary(text, source)).toBeNull();
  });
});

describe('site yanıtsız kalırsa', () => {
  it('bir kez daha dener; ikincisi de düşerse hata verir', async () => {
    const answer = vi.mocked(fetch).getMockImplementation()!;
    const drop = (times: number) => {
      let left = times;
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (String(url).endsWith('20270102.htm') && left-- > 0) throw new TypeError('fetch failed');
        return answer(url);
      }));
    };
    drop(1);
    expect((await loadGazetteDay(DAY))!.issues[0]!.items).toHaveLength(4);
    drop(2);
    await expect(loadGazetteDay(DAY)).rejects.toThrow('fetch failed');
  });
});

describe('gün sayfası', () => {
  const issue = parseGazetteIssue(INDEX, DAY, '20270102');
  it('başlıkları türüyle okur, ilan bölümünü almaz', () => {
    expect(issue.items.map((item) => [item.id, item.label, item.title])).toEqual([
      ['20270102-1', 'Yönetmelik', 'Deneme Yönetmeliği'],
      ['20270102-2', 'Seçim ve atama', 'Atamalar Hakkında Karar'],
      ['20270102-3', 'Tebliğ', 'Temerrüt Faiz Oranı'],
      ['20270102-4', 'Yargıtay', 'Yargıtay 3. Hukuk Dairesine Ait Karar'],
    ]);
    expect(issue.items[0]!.url).toBe('https://www.resmigazete.gov.tr/eskiler/2027/01/20270102-1.htm');
    expect(gazetteNumber(INDEX)).toBe('33478');
  });
  it('bölünmüş bağlantıyı birleştirir, kanun numarasını ayırır, başka siteye gitmez', () => {
    const split = parseGazetteIssue(page(head('KANUN') + '<a href="20270102M1-1.htm">7600</a> <a href="20270102M1-1.htm">Bütçe Kanunu</a><a href="https://kotu.example/20270102M1-2.htm">Sahte</a><a href="javascript:alert(1)">x</a>'), DAY, '20270102M1');
    expect(split.items.map((item) => item.title)).toEqual(['Bütçe Kanunu (Kanun No: 7600)']);
    expect(split.name).toBe('Mükerrer sayı');
  });
  it('eski Türkçe kodlamayı bozmaz', () => expect(decodeGazette(bytes('Değişiklik Şırnak İlı “x”'))).toBe('Değişiklik Şırnak İlı “x”'));
  it('üye seçimini yargı kararı saymaz', () => {
    const [item] = parseGazetteIssue(page(head('ANAYASA MAHKEMESİ ÜYELİĞİNE SEÇME KARARI') + link('20270102-1.pdf', 'Anayasa Mahkemesi Üyeliğine Ali VELİ’nin Seçilmesine Dair Karar')), DAY, '20270102').items;
    expect(item!.kind).toBe('atama');
  });
  it('bozuk karakter kodu sayfayı düşürmez', () => expect(() => parseGazetteIssue(page('&#9999999;&#x110000;' + head('KANUN')), DAY, '20270102')).not.toThrow());
});

describe('metinden alıntı', () => {
  const effective = (last: string) => gazetteExcerpt('<p>MADDE 1- Deneme maddesinin yeterince uzun metni burada.</p>' + last)?.effective;
  it('maddenin kendi sözünü ve yürürlüğünü verir', () => expect(gazetteExcerpt(ITEM)).toEqual({ text: 'Bu Yönetmeliğin amacı; 250 liralık deneme ücretini düzenlemektir.', origin: 'metin', effective: 'Yayımlandığı gün' }));
  it('tek tarihi yazar, birden çok tarihte metne yönlendirir', () => {
    expect(effective('<p>MADDE 2- Bu Tebliğ 1/1/ 2027 tarihinde yürürlüğe girer.</p>')).toBe('1/1/2027');
    expect(effective('<p>MADDE 2- Bu Yönetmelik yayımı tarihinden bir ay sonra yürürlüğe girer.</p>')).toBe('Yayımından bir ay sonra');
    expect(effective('<p>MADDE 2- Bu Yönetmeliğin;</p><p>a) 1 inci maddesi 1/1/2028 tarihinde,</p><p>b) Diğer hükümleri yayımı tarihinde,</p><p>yürürlüğe girer.</p>')).toBe('Farklı tarihlerde, metne bakın');
    expect(effective('<p>MADDE 2- Bu Yönetmelik 1/9/2026 tarihinden geçerli olmak üzere yayımı tarihinde yürürlüğe girer.</p>')).toBe('Özel düzenleme var, metne bakın');
    expect(effective('')).toBeNull();
  });
});

describe('yapay zekâ özeti elenir', () => {
  const source = 'Oran yüzde 41,00 ve tutar 2.190,00 Türk lirasıdır. 1/1/2027';
  it('metinde geçmeyen sayı varsa atılır', () => {
    expect(usableSummary('Geç ödemede uygulanacak oran yüzde 41,00 olarak belirlendi.', source)).not.toBeNull();
    expect(usableSummary('Geç ödemede uygulanacak oran yüzde 45,00 olarak belirlendi.', source)).toBeNull();
  });
  it('kişi adı ve kimlik numarası taşıyan özet atılır', () => {
    expect(usableSummary('Mahkeme, davacı Ali Veli lehine karar vererek hükmü bozdu.', null)).toBeNull();
    expect(usableSummary('Karar 12345678901 numaralı kişi hakkında verilmiştir, bozuldu.', null)).toBeNull();
    expect(usableSummary('Mahkeme, davacının yaşam hakkının ihlal edildiğine karar verdi.', null)).not.toBeNull();
  });
});

describe('yükleme', () => {
  it('yalnız son 14 günü açar', () => {
    expect(gazetteDateAllowed('2027-01-02', DAY)).toBe(true);
    for (const date of ['2027-01-03', '2026-12-19', '2026-02-31', '../x', '2027-1-2']) expect(gazetteDateAllowed(date, DAY)).toBe(false);
  });
  it('mükerrer sayıyı ekler; olmayan gün null, site hatası hata olur', async () => {
    site['20270102M1.htm'] = page(head('KANUN') + link('20270102M1-1.htm', '7600 Bütçe Kanunu'));
    expect((await loadGazetteDay(DAY))!.issues.map((issue) => issue.id)).toEqual(['20270102', '20270102M1']);
    expect(await loadGazetteDay('2027-01-01')).toBeNull();
    site['20270101.htm'] = '<html><head><title>T.C. Resmî Gazete</title></head>1 Ocak 2027 CUMA</html>';
    expect(await loadGazetteDay('2027-01-01')).toBeNull();
    site['20270101.htm'] = '<html><title>T.C. Resmî Gazete</title><div data-x="20270101-1.htm">Yeni düzen</div></html>';
    await expect(loadGazetteDay('2027-01-01')).rejects.toThrow('gazette_unreadable');
    site['20270101.htm'] = 503;
    await expect(loadGazetteDay('2027-01-01')).rejects.toThrow();
    site['20270101.htm'] = '<html>Bakım çalışması</html>';
    await expect(loadGazetteDay('2027-01-01')).rejects.toThrow('gazette_unreadable');
  });
  it('mahkeme kararından ve atamadan alıntı yapmaz', async () => {
    expect(Object.keys(await loadGazetteExcerpts((await loadGazetteDay(DAY))!))).toEqual(['20270102-1']);
  });
  it('atamayı modele göndermez, uydurma sayılı özeti ve bilinmeyen kimliği atar', async () => {
    const sent: string[][] = [];
    ai.run = (ids) => {
      sent.push([...ids].sort());
      return { ozetler: [
        { id: '20270102-1', baslik: 'Deneme ücreti değişti', ozet: 'Yönetmelik deneme ücretini 999 lira olarak yeniden belirliyor.' },
        { id: '20270102-3', baslik: 'Temerrüt faizi yüzde 41 oldu.', ozet: 'Geç ödemede uygulanacak temerrüt faizi yüzde 41 olarak belirlendi.' },
        { id: 'baska', baslik: 'Sahipsiz başlık', ozet: 'Bu özet hiçbir belgeye ait değildir ve gösterilmemelidir.' },
      ] };
    };
    const notes = await loadGazetteSummaries((await loadGazetteDay(DAY))!);
    // Elenenler bir kez daha istenir; atama hiç gitmez.
    expect(sent).toEqual([['20270102-1', '20270102-3', '20270102-4'], ['20270102-1', '20270102-4']]);
    expect(Object.keys(notes)).toEqual(['20270102-3']);
    expect(notes['20270102-3']!.headline).toBe('Temerrüt faizi yüzde 41 oldu');
  });
  it('metinde olmayan sayı taşıyan kısa başlık atılır, özet kalır', async () => {
    ai.run = () => ({ ozetler: [{ id: '20270102-1', baslik: 'Deneme ücreti 999 lira oldu', ozet: 'Yönetmelik, deneme ücretini 250 lira olarak yeniden düzenliyor.' }] });
    const notes = await loadGazetteSummaries((await loadGazetteDay(DAY))!);
    expect(notes['20270102-1']!.headline).toBeUndefined();
    expect(notes['20270102-1']!.text).toContain('250');
  });
  it('model hata verirse bölüm özetsiz kalır, hata vermez', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    ai.run = () => { throw new Error('quota'); };
    const day = (await loadGazetteDay(DAY))!;
    expect(await loadGazetteSummaries(day)).toEqual({});
    expect(ai.calls).toBe(1);
  });
  it('belge indirilemezse eksik sonucu kalıcı saymaz', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const day = (await loadGazetteDay(DAY))!;
    site['20270102-3.pdf'] = 503;
    expect(await loadGazetteSummaries(day)).toEqual({});
    expect(ai.calls).toBe(0);
  });
});
