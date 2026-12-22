import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientCases } from '@/components/dashboard/client-case-select';
import { blocked, context, modes, privacyRanges, sanitize, sensitive, system } from '@/lib/hukuk-ai/context';
import { blockText, createDraft } from '@/lib/hukuk-ai/draft';
import { renderAnswer } from '@/lib/hukuk-ai/markdown';
import { groundPetition } from '@/lib/hukuk-ai/petition-guard';
import { emptyVault, guessKind, linkTag, maskRest, maskSelection, maskSummary, maskText, openTag, vaultAfter, type Vault } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { checkMark, restoreHtml, restoreReport, restoreText } from '@/lib/hukuk-ai/restore';
import { fitSuffix } from '@/lib/hukuk-ai/suffix';
import { groundTags, tagsIn } from '@/lib/hukuk-ai/tags';

// Bütün kişi, şirket, numara ve olaylar kurgusaldır.
const raw = `İSTANBUL ANADOLU 5. İCRA DAİRESİ
ÖDEME EMRİ
Takip dosyası: 2026/4321 Esas
Alacaklı: Ahmet Kurgusal
T.C. kimlik no: 10000000146
Borçlu: ZEYNEP HAYALİ
Adres: Örnek Mahallesi Deneme Sokağı No: 3 Kadıköy/İstanbul
Telefon 0555 123 45 67, e-posta zeynep@example.com
IBAN: TR12 0001 0012 3456 7890 1234 56
Takip tutarı 48.500,00 TL
Borç, Kurgu Yapı Sanayi ve Ticaret Limited Şirketi ile 12.03.2026 tarihli sözleşmeye dayanır.
Ahmet Kurgusal'ın alacağı, Zeynep Hayali tarafından ödenmemiştir. AHMET KURGUSAL ihtar çekti. Kurgusal'a yanıt verilmedi.
Türk Borçlar Kanunu m. 117 ve İcra ve İflas Kanunu madde 62.`;
const secrets = ['Ahmet', 'AHMET', 'Kurgusal', 'KURGUSAL', 'Zeynep', 'ZEYNEP', 'Hayali', 'HAYALİ', '10000000146', 'Örnek Mahallesi', '0555', '123 45 67', 'zeynep@', 'TR12', 'Kurgu Yapı', '2026/4321'];
const mask = (text: string, vault: Vault = emptyVault()) => maskText(text, vault);
const tagOf = (vault: Vault, value: string) => vault.entities.find((entity) => entity.value === value)?.tag;
const people = (...values: string[]): Vault => ({ ...emptyVault(), entities: values.map((value, i) => ({ tag: '[KİŞİ-' + (i + 1) + ']', kind: 'KİŞİ' as const, key: value, value })) });
const accepted = (text: string) => sanitize(text) === text && !sensitive(text) && !blocked(text);
afterEach(() => vi.unstubAllGlobals());

describe('M0 küçük işler', () => {
  it('yalnız çalışma dallarının yayını kapalı', () => {
    expect(JSON.parse(readFileSync('vercel.json', 'utf8')).git.deploymentEnabled).toEqual({ 'codex/*': false, 'claude/*': false });
  });
  it('mesaj formunda yalnız müvekkile bağlı ve erişilebilen dosyalar gelir', async () => {
    const calls: string[] = [];
    const request = async (url: string) => {
      calls.push(url);
      if (url.includes('/clients/')) return Response.json({ items: ['a', 'b', 'c'].map((id) => ({ id, title: id, fileNo: null })) });
      const second = url.includes('page=2');
      return Response.json({ items: [{ id: second ? 'c' : 'a' }, { id: 'z' }], pagination: { totalPages: 2 } });
    };
    expect((await clientCases(request, 'm1')).map((item) => item.id)).toEqual(['a', 'c']);
    expect(calls).toHaveLength(3);
    await expect(clientCases(async () => Response.json({ error: 'Yetkiniz yok.' }, { status: 403 }), 'm1')).rejects.toThrow('Yetkiniz yok.');
  });
});

describe('M1 numaralı etiketler', () => {
  it('kurgusal ödeme emrinde ham değer kalmaz, taraflar ayrı etiket alır', () => {
    const { text, vault } = mask(raw);
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(accepted(text)).toBe(true);
    expect(approvalProblem(text)).toBeNull();
    const creditor = tagOf(vault, 'Ahmet Kurgusal'),
      debtor = tagOf(vault, 'Zeynep Hayali');
    expect(creditor).not.toBe(debtor);
    expect(text).toMatch(new RegExp('alacaklı: \\' + creditor!.replace(']', '\\]'), 'iu'));
    expect(text).toMatch(new RegExp('borçlu: \\' + debtor!.replace(']', '\\]'), 'iu'));
    expect(text).toContain(creditor + "'ın alacağı, " + debtor + ' tarafından');
    expect(text).toContain(creditor + ' ihtar çekti. ' + creditor + "'a yanıt");
    expect(maskSummary(text)).toBe('2 kişi, 1 şirket, 1 TCKN, 1 IBAN, 1 telefon, 1 e-posta, 1 adres, 1 dosya numarası maskelendi.');
  });
  it('tarih, tutar, kanun maddesi, mahkeme ve kurum adı kalır', () => {
    const { text } = mask(raw);
    for (const value of ['12.03.2026', '48.500,00', 'Türk Borçlar Kanunu m. 117', 'İcra ve İflas Kanunu madde 62']) expect(text).toContain(value);
    expect(text).toMatch(/istanbul anadolu 5\. icra dairesi/iu);
    for (const value of ['Yargıtay 3. Hukuk Dairesi 2019/1234 E., 2020/567 K.', 'Ankara 2. Asliye Hukuk Mahkemesi', 'Sosyal Güvenlik Kurumu kayıtları', 'İstanbul Büyükşehir Belediyesi', '6100 sayılı Kanun']) {
      const result = mask(value);
      expect(result.vault.entities).toEqual([]);
      expect(result.text.toLocaleLowerCase('tr-TR')).toBe(value.toLocaleLowerCase('tr-TR'));
    }
  });
  it('kontrol basamağı tutmayan 11 hane de maskelenir', () => {
    expect(mask('Numara 12345678901 ve 98765432109, yine 12345678901.').text).toBe('Numara [TCKN-1] ve [TCKN-2], yine [TCKN-1].');
  });
  it('yalnız soyadı tek kişiye uyuyorsa bağlanır, birden çoksa bağlanmaz ve adayları gösterilir', () => {
    expect(mask('Ahmet Yılmaz geldi. Yılmaz imzaladı.').text).toBe('[KİŞİ-1] geldi. [KİŞİ-1] imzaladı.');
    const { text, vault } = mask('Davacı Ahmet Yılmaz, davalı Mehmet Yılmaz. Yılmaz borcunu ödemedi. M. Yılmaz imzaladı.');
    expect(text).toBe('davacı [KİŞİ-1], davalı [KİŞİ-2]. [KİŞİ-3] borcunu ödemedi. [KİŞİ-2] imzaladı.');
    expect(vault.entities.find((entity) => entity.tag === '[KİŞİ-3]')?.candidates).toEqual(['[KİŞİ-1]', '[KİŞİ-2]']);
    expect(linkTag(text, '[KİŞİ-3]', '[KİŞİ-2]')).toContain('[KİŞİ-2] borcunu');
  });
  it('şirketin kısa ve büyük harfli yazımı aynı, türü farklı şirket ayrı etikettir', () => {
    const { text } = mask('Kurgu Yapı San. ve Tic. A.Ş. geldi. KURGU YAPI SANAYİ VE TİCARET ANONİM ŞİRKETİ ödedi.');
    expect(text).toBe('[ŞİRKET-1] geldi. [ŞİRKET-1] ödedi.');
    expect(tagsIn(mask('Kurgu Yapı A.Ş. ile Kurgu Yapı Ltd. Şti. anlaştı.').text).size).toBe(2);
    expect(mask('Davacı Ahmet Yılmaz ve Kurgu Yapı A.Ş. geldi.').text).toBe('davacı [KİŞİ-1] ve [ŞİRKET-1] geldi.');
  });
  it('unvan, hitap ve büyük tutar kişi veya numara sayılmaz', () => {
    expect(mask("Ahmet Kurgusal geldi. Ahmet Bey'in imzası var.").text).toBe("[KİŞİ-1] geldi. [KİŞİ-1] bey'in imzası var.");
    expect(mask('Vekili Av. Deniz Örnekoğlu geldi.').text).toBe('vekili av. [KİŞİ-1] geldi.');
    for (const [value, expected] of [['1.250.000,00', '1.250.000,00'], ['125.450.000,00', '125 milyon 450.000,00'], ['12.345.678.901', '12 milyar 345 milyon 678.901']]) {
      const { text } = mask('Bedel ' + value + ' TL olarak ödendi.');
      expect(text).toBe('Bedel ' + expected + ' TL olarak ödendi.');
      expect(accepted(text)).toBe(true);
    }
  });
  it('ikinci metin aynı eşlemeyi kullanır, tablo yerinde değişmez', () => {
    const first = mask('Davacı Ahmet Kurgusal.');
    const before = JSON.stringify(first.vault);
    const second = mask('Ahmet Kurgusal ile Ayşe Deneme anlaştı mı?', first.vault);
    expect(second.text).toBe('[KİŞİ-1] ile [KİŞİ-2] anlaştı mı?');
    expect(JSON.stringify(first.vault)).toBe(before);
  });
  it.each(['Kıdem Tazminatı ve İhbar Tazminatı nasıl hesaplanır?', 'Aile Konutu Şerhi nedir?', 'Ödeme Emri tebliğ edildi.', 'Anonim Şirket genel kurulu nasıl toplanır?'])('genel ifade kişi sayılmaz: %s', (question) => {
    const { text, vault } = mask(question);
    expect(vault.entities).toEqual([]);
    expect(privacyRanges(text)).toEqual([]);
  });
});

describe('M2 eşleme', () => {
  it('modele giden istekte yalnız etiketli metin vardır', () => {
    const { text, vault } = mask(raw);
    const question = mask('Ahmet Kurgusal borcu istemekte haklı mı?', vault);
    const sent = context([{ id: '1', question: question.text, answer: '[KİŞİ-1] alacaklıdır.', mode: modes[0], state: 'done', sources: [] }], question.text, modes[5], text, []);
    for (const secret of secrets) expect(sent).not.toContain(secret);
    expect(sent).toContain('[KİŞİ-1]');
  });
  it('maskeleme ve yerleştirme hiçbir depolamaya, isteğe veya günlüğe yazmaz', () => {
    const touched = vi.fn();
    const store = new Proxy({}, { get: () => touched, set: () => (touched(), true) });
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('sessionStorage', store);
    vi.stubGlobal('fetch', touched);
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name).mockImplementation(touched));
    const { text, vault } = mask(raw);
    maskSelection(text, vault, 'ihtar', 'BİLGİ');
    openTag(text, vault, '[KİŞİ-1]');
    restoreHtml(renderAnswer(text), vault);
    createDraft({ id: 't', question: 's', mode: modes[1], answer: text }, 'a.txt', new Date(), { vault, real: true });
    for (const log of logs) log.mockRestore();
    expect(touched).not.toHaveBeenCalled();
  });
  it('açılan eski sohbette yeni numara eskisiyle çakışmaz', () => {
    expect(mask('Ayşe Deneme geldi.', vaultAfter(['[KİŞİ-4] ve [KİŞİ]'], false)).text).toBe('[KİŞİ-5] geldi.');
    expect(mask('Ayşe Deneme geldi.', vaultAfter(['[KİŞİ-4]'], true)).text).toBe('[KİŞİ-1001] geldi.');
  });
});

describe('M3 onay ekranı', () => {
  it('seçilen kaçak bilgi bütün geçişlerinde maskelenir', () => {
    const { text, vault } = mask('Takma adı kartal olan kişi geldi. kartal gitti.');
    const next = maskSelection(text, vault, 'kartal', 'KİŞİ');
    expect(next.text).toBe('Takma adı [KİŞİ-1] olan kişi geldi. [KİŞİ-1] gitti.');
    expect(maskSelection(next.text, next.vault, '[KİŞİ-1]', 'KİŞİ').text).toBe(next.text);
  });
  it('genel ifade açılır, sunucunun reddedeceği değer nedeni yazılarak açılmaz', () => {
    const { text, vault } = maskSelection('Bedel peşin ödendi.', emptyVault(), 'peşin', 'BİLGİ');
    expect(openTag(text, vault, '[BİLGİ-1]')).toEqual({ text: 'Bedel peşin ödendi.' });
    const document = mask(raw);
    for (const entity of document.vault.entities) expect(openTag(document.text, document.vault, entity.tag)).toHaveProperty('reason');
  });
  it('maskesiz gönderme yolu ve eksiksizlik iddiası yoktur', () => {
    const files = ['components/hukuk-ai/workspace.tsx', 'components/hukuk-ai/mask-review.tsx', 'app/bilgi/page.tsx'].map((path) => readFileSync(path, 'utf8')).join('\n');
    expect(files).not.toMatch(/Yine de gönder|Maskesiz gönder|confirmNames: true/u);
    expect(files).not.toMatch(/(?:tüm|bütün) (?:kişisel )?(?:bilgiler|veriler)[^.]{0,30}(?:maskelen|gizlen)/iu);
    expect(files).toContain('Maskeleme bazı bilgileri kaçırabilir');
  });
  it('"Tümünü maskele" sonrasında metin onaylanabilir', () => {
    for (const text of ['Davacı: ahmet', 'Müvekkil gizli belge', 'pasaport U1234567', 'vergi no 1234567890']) expect(approvalProblem(maskRest(text, emptyVault()).text)).toBeNull();
  });
  it.each([['12345678901', 'TCKN'], ['Kurgu A.Ş.', 'ŞİRKET'], ['a@example.com', 'E-POSTA'], ['Ayşe Deneme', 'KİŞİ'], ['Lale Sokak 3', 'ADRES']])('%s türü önerilir', (value, kind) => expect(guessKind(value)).toBe(kind));
});

describe('M5 geri yerleştirme', () => {
  it('herkes doğru yere döner', () => {
    const { text, vault } = mask(raw);
    const restored = restoreText(text, vault);
    expect(restored).toMatch(/alacaklı: Ahmet Kurgusal/iu);
    expect(restored).toMatch(/borçlu: Zeynep Hayali/iu);
    expect(restored).toContain("Ahmet Kurgusal'ın alacağı, Zeynep Hayali tarafından");
    expect(restored).toContain('TR12 0001 0012 3456 7890 1234 56');
    expect(tagsIn(restored).size).toBe(0);
  });
  it('[KİŞİ-1] ile [KİŞİ-10] karışmaz, değerin içindeki etiket yeniden işlenmez', () => {
    const vault = people('Ali Bir', '[KİŞİ-1]');
    vault.entities.push({ tag: '[KİŞİ-10]', kind: 'KİŞİ', key: 'on', value: 'Veli On' });
    expect(restoreText('[KİŞİ-10] / [KİŞİ-1] / [KİŞİ-2]', vault)).toBe('Veli On / Ali Bir / [KİŞİ-1]');
  });
  it.each([
    ['Ahmet Yılmaz', 'in', "'ın"], ['Ahmet Yılmaz', 'e', "'a"], ['Ayşe Kaya', 'in', "'nın"], ['Ayşe Kaya', 'e', "'ya"], ['Ayşe Kaya', 'den', "'dan"], ['Gül Öztürk', 'dan', "'ten"], ['Gül Öztürk', 'nın', "'ün"],
    ['Mustafa Kemal', 'ın', "'in"], ['Kurgu A.Ş.', 'in', "'nin"], ['Kurgu Ltd. Şti.', 'e', "'ne"], ['Örnek Bankası', 'e', "'na"], ['Ayşe Kaya', 'le', "'yla"], ['AYŞE KAYA', 'NİN', "'NIN"],
  ])('%s + %s', (value, suffix, expected) => expect(fitSuffix(value, suffix)).toEqual({ text: expected, sure: true }));
  it('emin olunamayan ek işaretlenir', () => {
    expect(restoreText("[KİŞİ-1]'in borcu", people('John Fox'))).toBe("John Fox'in" + checkMark + ' borcu');
    expect(restoreReport("[KİŞİ-1]'in", people('John Fox')).unsure).toBe(1);
  });
  it('bilinmeyen ve eski etiket doldurulmaz, listelenir', () => {
    const text = '[KİŞİ-1], [KİŞİ-7], [KİŞİ] ve [TCKN-MASKELI]';
    expect(restoreText(text, people('Ayşe Kaya'))).toBe('Ayşe Kaya, [KİŞİ-7], [KİŞİ] ve [TCKN-MASKELI]');
    expect(restoreReport(text, people('Ayşe Kaya')).unknown.sort()).toEqual(['[KİŞİ-7]', '[KİŞİ]', '[TCKN-MASKELI]'].sort());
    expect(restoreReport('[KİŞİ] geldi.', emptyVault()).restorable).toBe(false);
  });
  it('ekrandaki görünümde değer kaçışlanır, kalın etiketin eki uyar', () => {
    const html = restoreHtml(renderAnswer("**[KİŞİ-1]**'in borcu"), people('Ayşe <img src=x> Kaya'));
    expect(html).not.toContain('<img');
    expect(html).toContain("&lt;img src=x&gt; Kaya'nın");
  });
  it('belge taslağı seçime göre gerçek veya maskeli olur', () => {
    const vault = people('Ayşe Kaya');
    const turn = { id: 't1', question: 'İtiraz dilekçesi', mode: modes[1], answer: "**DAVACI:** [KİŞİ-1]\n\n**[KİŞİ-1]**'in talebi" };
    const text = (real: boolean) => createDraft(turn, 'Ayşe Kaya sözleşme.pdf', '2026-12-22T10:00:00+03:00', { vault, real });
    const real = text(true), masked = text(false);
    expect(real.blocks.map(blockText).join('\n')).toContain("Ayşe Kaya'nın talebi");
    expect(JSON.stringify(masked)).not.toMatch(/Ayşe|Kaya/u);
    expect(real.turn).not.toBe(masked.turn);
  });
});

describe('M6 model ve sunucu', () => {
  it('talimat etiketleri korumayı söyler', () => {
    expect(system).toContain('Etiketleri köşeli parantezi ve numarasıyla aynen koru');
    expect(system).toContain('Yeni etiket uydurma');
  });
  it('belgede olmayan etiket boşluğa çevrilir, bozuk yazım düzelir', () => {
    expect(groundTags('[Kişi 1], [KİŞİ-9], [ŞİRKET-3], [TCKN-1](borçlu)', ['[KİŞİ-1] [TCKN-1]'])).toBe('[KİŞİ-1], [AD SOYAD], [UNVAN], [TCKN-1] (borçlu)');
  });
  it('taraf satırında yer değiştiren etiket düzelir, anlatıma dokunulmaz', () => {
    const source = 'ALACAKLI: [KİŞİ-1]\nBorçlu: [KİŞİ-2]\nAlacaklı vekili: [KİŞİ-3]';
    expect(groundTags('**ALACAKLI:** [KİŞİ-2]\n**İTİRAZ EDEN (BORÇLU):** [KİŞİ-1]', [source])).toBe('**ALACAKLI:** [KİŞİ-1]\n**İTİRAZ EDEN (BORÇLU):** [KİŞİ-2]');
    for (const line of ['Alacaklının iddiası: [KİŞİ-2] ödemedi.', 'Borçlu: [KİŞİ-1] tarafından bildirildi.', 'Alacaklı vekili: [KİŞİ-3]']) expect(groundTags(line, [source])).toBe(line);
  });
  it('dilekçe denetimi numaralı etiketleri korur', () => {
    const { text } = mask(raw);
    const answer = '**İTİRAZ EDEN (BORÇLU):** [KİŞİ-2]\n**ALACAKLI:** [KİŞİ-1]\n**DOSYA NO:** [DOSYA NO-1]\n\n**KONU:** İtiraz\n1. [TCKN-1] numaralı kişi.';
    const result = groundPetition(groundTags(answer, [text]), 'objection', text);
    expect([...tagsIn(result)].sort()).toEqual([...tagsIn(answer)].sort());
  });
  it('sunucu yalnız etiketi tanır; ham değer yine reddedilir', () => {
    expect(accepted('[TCKN-1] [IBAN-1] [DOSYA NO-1] [KİŞİ-2] [ŞİRKET-1] ödedi.')).toBe(true);
    for (const text of ['TCKN 10000000146', '[TCKN-1] IBAN TR12 0001 0012 3456 7890 1234 56', '[KİŞİ-1] ve Ayşe Deneme', 'Davacı: Ahmet', '[KİŞİ-A] tckn']) expect(accepted(text)).toBe(false);
  });
});
