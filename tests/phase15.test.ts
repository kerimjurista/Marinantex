import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { articleAnswer, articleResponse, lawContext, readArticle } from '@/lib/mevzuat/articles.server';
import { oldText, onlyArticles, outdated, staleText } from '@/lib/mevzuat/cite';
import { branchConflict, orderCheck, procedureNotes, topicArticles, withProcedure } from '@/lib/mevzuat/topics';
import { blocked, context, plainContext } from '@/lib/hukuk-ai/context';
import { clauseCheck, contractTable, formatContract, missingClause, readTable, rowText, textParts, type Row } from '@/lib/hukuk-ai/contract';
import { answerBlocks, blockText, createDraft, docxTable, draftDocx, editorContent, plainDraft } from '@/lib/hukuk-ai/draft';
import { answerText } from '@/lib/hukuk-ai/export';
import { finishAnswer } from '@/lib/hukuk-ai/finish';
import { canExplain, figures, keepFacts, plainQuestion } from '@/lib/hukuk-ai/plain';
import { sanitizeCitations } from '@/lib/hukuk-ai/guard';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';

const turn = (question: string, answer: string, mode = 'Hukuki soru sor') => ({ question, answer, mode, state: 'done' as const });

describe('M0a usul notları yanıta girer', () => {
  const open = 'Ödeme emrine itiraz süresi kaç gün?';
  it('takip türü belli değilse not modele gider ve cümle yanıtta bulunur', () => {
    expect(JSON.parse(context([], open, 'Hukuki soru sor', '', [], [], procedureNotes(open))).usulNotlari.join()).toContain(orderCheck);
    const sections = '### Hukuki değerlendirme\nİlamsız takipte 7 gün, kambiyo takibinde 5 gündür.\n\n### Riskler\n- Süre kaçabilir.';
    const done = withProcedure(sections, open, '', 'Otomatik');
    expect(done.indexOf(orderCheck)).toBeGreaterThan(0);
    expect(done.indexOf(orderCheck)).toBeLessThan(done.indexOf('### Riskler'));
    expect(withProcedure(done, open, '', 'Otomatik')).toBe(done);
    expect(withProcedure('Kısa yanıt.', open, '', 'Otomatik')).toBe('Kısa yanıt.\n\n' + orderCheck);
  });
  it('takip türü belliyse eklenmez', () => {
    for (const question of ['Kambiyo senedine dayalı ödeme emrine itiraz', 'İlamsız takipte ödeme emrine itiraz süresi', 'Kira artışı nedir?']) expect(withProcedure('Yanıt.', question, '', 'Otomatik')).toBe('Yanıt.');
  });
});

describe('M0g madde sorusu hak kullanmaz', () => {
  const member = readFileSync('app/api/hukuk-ai/workspace/route.ts', 'utf8');
  const guest = readFileSync('app/api/visitor/noblerai/route.ts', 'utf8');
  it('üyede hak ayrılmadan, istek sınırından sonra yanıtlanır', () => {
    const at = member.indexOf('await articleAnswer(question)');
    expect(at).toBeGreaterThan(member.indexOf("if(gate==='rate')"));
    expect(at).toBeGreaterThan(member.indexOf('await admitsQuestion(req)'));
    expect(at).toBeGreaterThan(member.indexOf('blocked(question'));
    expect(at).toBeLessThan(member.indexOf("db.rpc('hai_reserve'"));
  });
  it('misafirde istek sınırı hak kontrolünden önce gelir', () => {
    expect(guest.indexOf('admitsQuestion(req, true)')).toBeLessThan(guest.indexOf('await articleAnswer(question)'));
    expect(guest.indexOf('await articleAnswer(question)')).toBeLessThan(guest.indexOf("slot('take')"));
  });
  it('tarayıcı ile sunucu aynı kuralı kullanır', () => {
    expect(onlyArticles('TBK 347')).toHaveLength(1);
    expect(onlyArticles('TBK 347 kiracıma uygulanır mı?')).toHaveLength(0);
  });
});

describe('M0h eski metin', () => {
  it('HMK 107: kaldırılmış metin ayrı başlıkla ve uygulama notuyla verilir', async () => {
    const row = (await readArticle('6100', '107'))!;
    expect(row).toMatchObject({ state: 'mülga', text: '' });
    expect(row.old).toContain('belirsiz alacak davası açabilir');
    expect(row.notes.at(-1)).toContain('uygulanmaya devam olunur');
    const { answer } = (await articleAnswer('HMK 107 nedir?'))!;
    expect(answer.indexOf('**' + oldText + '**')).toBeLessThan(answer.indexOf('belirsiz alacak davası açabilir'));
    // Modele yürürlükteki hüküm gibi gitmez.
    expect((await lawContext('HMK 107 nasıl uygulanır?')).law).toEqual([]);
  });
  it('kopyada metni olmayan mülga maddede eski metin uydurulmaz', async () => expect((await readArticle('4857', '77'))!.old).toBeUndefined());
});

describe('M0i ileri tarihli iptaller', () => {
  it.each([['5271', '134', '2027-02-25'], ['5271', '226', '2027-04-16'], ['2004', '287', '2027-08-30']])('%s m. %s → %s', async (no, article, date) => {
    const response = await articleResponse(new Request('http://x/?kanun=' + no + '&madde=' + article));
    const row = (await response.json()).article;
    expect(row.annulments).toHaveLength(1);
    expect(row.annulments[0].date).toBe(date);
    expect(row.annulments[0].note).toMatch(/^Anayasa Mahkemesinin .*iptal/u);
    expect(row.state).toBe('var');
    expect(outdated(row.annulments, row.copy, '2026-12-23')).toBe(false);
    expect(outdated(row.annulments, row.copy, date)).toBe(true);
    // Karardan sonra alınan yeni kopyada uyarı kalkar.
    expect(outdated(row.annulments, date, '2028-01-01')).toBe(false);
  });
  it('tarih geçince yanıt ve modele giden metin de uyarır', async () => {
    vi.useFakeTimers({ now: new Date('2027-02-25T09:00:00+03:00'), toFake: ['Date'] });
    try {
      expect((await articleAnswer('CMK 134'))!.answer).toContain(staleText);
      expect((await lawContext('CMK 134 kapsamında arama')).law[0].snippet).toContain(staleText);
    } finally {
      vi.useRealTimers();
    }
    expect((await articleAnswer('CMK 134'))!.answer).not.toContain(staleText);
  });
});

describe('M1 müvekkile anlat', () => {
  const source = 'İtiraz süresi tebliğden itibaren 7 (yedi) gün olup merci icra dairesidir (İİK m. 62). Takip konusu 40.000 TL’dir. Süre 12.03.2026 tarihinde başlar; ancak gecikmiş itiraz için engelin kalkmasından itibaren üç gün içinde başvurulur. Faiz %24’tür.';
  it('süre, tutar, oran ve tarih farklı yazımda da aynı sayılır', () => {
    expect(figures(source).map((item) => item.key)).toEqual(['gün:7', 'tutar:40000', 'tarih:12.3.2026', 'gün:3', 'oran:24']);
    expect(figures('Yedi günlük süre, 40 bin TL, 12/3/2026, 3 gün, yüzde 24').map((item) => item.key)).toEqual(['gün:7', 'tutar:40000', 'tarih:12.3.2026', 'gün:3', 'oran:24']);
    expect(figures('1-3 yıl hapis').map((item) => item.key)).toEqual(['yıl:1', 'yıl:3']);
    expect(figures('iki ayrı dava, 3 yıllık kira, m. 62, 5 günden').map((item) => item.key)).toEqual(['yıl:3', 'gün:5']);
  });
  it('eklenen süre, madde ve sonuç vaadi çıkar; atlanan süre ve tutar yazılır', () => {
    const done = keepFacts(source, 'Belge size ulaştıktan sonra 7 gün içinde icra dairesine itiraz edebilirsiniz. Ayrıca 15 gün içinde dava açın. TBK m. 344 de uygulanır. Davayı mutlaka kazanırsınız. Borç 40.000 TL olarak isteniyor.');
    expect(done).toContain('7 gün içinde icra dairesine');
    expect(done).toContain('40.000 TL');
    expect(done).not.toMatch(/15 gün|TBK|kazan/u);
    expect(done).toContain('Asıl yanıtta geçen diğer süre, tarih ve tutarlar: 12.03.2026, 3 gün, %24.'.replace('3 gün', 'üç gün'));
  });
  it('eksiksiz metin değişmez; yalnız uydurma kalırsa boş döner', () => {
    const plain = 'Mahkeme 2 hafta süre verir.';
    expect(keepFacts('Kesin süre iki haftadır.', plain)).toBe(plain);
    expect(keepFacts('Süre 7 gündür.', 'Süre 30 gündür.')).toBe('');
    expect(keepFacts('Kesin süre 7 gündür.', 'Bu süre kesindir: 7 gün. Geçerse hak kaybedilir.')).toContain('kesindir');
  });
  it('dilekçe taslağında ve sade yanıtta düğme yoktur', () => {
    expect(canExplain(turn('Kira artışı nedir?', 'Yanıt'))).toBe(true);
    expect(canExplain(turn('Kira için dilekçe hazırla', 'Yanıt'))).toBe(false);
    expect(canExplain(turn('Yaz', 'Yanıt', 'Dilekçe hazırla'))).toBe(false);
    expect(canExplain(turn('Bu belgeye karşı itiraz dilekçesi yaz.', 'Yanıt'))).toBe(false);
    expect(canExplain(turn('Dili düzelt', '**AÇIKLAMALAR**\n1. …', 'Hukuki metin düzenle'))).toBe(false);
    expect(canExplain(turn(plainQuestion, 'Yanıt'))).toBe(false);
  });
  it('modele yalnız maskeli yanıt gider; etiketler korunur, yabancı etiket boşluk olur', () => {
    expect(Object.keys(JSON.parse(plainContext('[KİŞİ-1] ödeyecek.')))).toEqual(['kaynakYanıt', 'soru']);
    const done = finishAnswer({ raw: '[KİŞİ-1], [KİŞİ-2] ile 7 gün içinde görüşmeli.', task: 'plain', question: plainQuestion, doc: '', branch: 'Ceza', prior: [], explain: '[KİŞİ-1] 7 gün içinde başvurur.' });
    expect(done).toBe('[KİŞİ-1], [AD SOYAD] ile 7 gün içinde görüşmeli.');
  });
  it('sabit soru maskelemeye takılmaz; misafir metni imzasız kabul edilmez', async () => {
    const masked = maskText(plainQuestion, emptyVault());
    expect(masked.text).toBe(plainQuestion);
    expect(masked.suspects ?? []).toEqual([]);
    expect(blocked(plainQuestion)).toBe(false);
    const guest = readFileSync('app/api/visitor/noblerai/route.ts', 'utf8');
    expect(guest).toContain('!sealed(parsed.data.explain.answer, parsed.data.explain.seal)');
    expect(guest.indexOf('!sealed(')).toBeLessThan(guest.indexOf("slot('take')"));
  });
});

describe('M2 yargı kolu', () => {
  it('seçim madde eşleşmesine ve modele gider', () => {
    expect(topicArticles('İstinaf süresi nedir?', '', 'Ceza')).toEqual(['5271:273']);
    expect(topicArticles('İstinaf süresi nedir?', '', 'Hukuk')).toEqual(['6100:345']);
    expect(topicArticles('İstinaf süresi nedir?', '', 'İdare')).toEqual(['2577:45']);
    expect(procedureNotes('İstinaf süresi nedir?', '', 'Ceza').join()).toContain('Üyenin seçtiği yargı kolu: Ceza');
  });
  it('çelişki yanıtın başında yazılır, usul sorudan alınır', () => {
    const question = 'Beraat kararının temyiz süresi';
    expect(branchConflict(question, '', 'Hukuk')).toContain('Seçtiğiniz yargı kolu “Hukuk”');
    expect(topicArticles(question, '', 'Hukuk')).toEqual(['5271:291']);
    expect(withProcedure('Yanıt.', question, '', 'Hukuk')).toMatch(/^Seçtiğiniz yargı kolu “Hukuk”.*\n\nYanıt\.$/u);
    expect(withProcedure('Yanıt.', question, '', 'Ceza')).toBe('Yanıt.');
  });
});

describe('M3 sözleşme inceleme tablosu', () => {
  const doc = 'KİRA SÖZLEŞMESİ\nMadde 1 – Taraflar\n2. Kira bedeli 20.000 TL’dir.\n5.2 Kiracı erken çıkarsa cezai şart öder.\nMadde 7: Fesih\nTBK m. 344 uygulanır.';
  const raw = JSON.stringify({
    yanit: 'Sözleşme kiracı aleyhinedir.',
    maddeler: [
      { madde: 'Madde 5.2', risk: 'Yüksek – cezai şart', neden: 'Tutar | sınırsız.\nMadde 12 ile çelişir; TBK m. 344 saklıdır.', onerilenMetin: 'Kiracı, “[TUTAR]” öder.' },
      { madde: 'Madde 9', risk: 'Orta – depozito', neden: 'Belirsiz.', onerilenMetin: '' },
      { madde: 'Eksik hüküm', risk: 'Orta – teslim', neden: 'Yargıtay 3. Hukuk Dairesi 2020/1 E. kararı.', onerilenMetin: 'Teslim tutanakla yapılır.' },
    ],
  });
  it('belgedeki madde numaraları tanınır, kanun maddesi sayılmaz', () => {
    const exists = clauseCheck(doc);
    expect(['1', '2', '5.2', '7'].map(exists)).toEqual([true, true, true, true]);
    expect(['3', '9', '12', '344', '20'].map(exists)).toEqual([false, false, false, false, false]);
    expect(clauseCheck('[Sayfa 1] KİRA SÖZLEŞMESİ 1. TARAFLAR Kiraya veren … 2. SÜRE Bir yıldır. 3- BEDEL Aylık')('3')).toBe(true);
    expect(clauseCheck("Sözleşmenin 4'üncü maddesi")('4')).toBe(true);
  });
  it('belgede olmayan madde numarası yazılmaz', () => {
    const { rows, before } = readTable(formatContract(raw, doc)!)!;
    expect(before).toBe('Sözleşme kiracı aleyhinedir.');
    expect(rows.map((row) => row[0])).toEqual(['Madde 5.2', 'Numarası belirlenemedi', 'Eksik hüküm']);
    expect(rows[0][2]).toBe('Tutar / sınırsız. ' + missingClause + ' ile çelişir; TBK m. 344 saklıdır.');
    expect(rows[0][3]).toBe('Kiracı, “[TUTAR]” öder.');
    expect(rows[1][3]).toBe('—');
    expect(rows[2][2]).toContain('[doğrulanmadı]');
  });
  it('kayıttan yeniden okunduğunda bozulmaz', () => {
    const text = formatContract(raw, doc)!;
    expect(readTable(sanitizeCitations(text))!.rows).toEqual(readTable(text)!.rows);
    expect(readTable('Düz yanıt')).toBeNull();
    expect(formatContract('Düz yanıt', doc)).toBeNull();
    expect(formatContract(JSON.stringify({ yanit: 'Cezai şart Madde 5.2’dedir.', maddeler: [] }), doc)).toBe('Cezai şart Madde 5.2’dedir.');
  });
  it('Belgeler ve Word tabloyu tablo olarak alır; düz metinde satır ve sütun adı kalır', async () => {
    const text = formatContract(raw, doc)!;
    const blocks = answerBlocks(text);
    const table = blocks.find((block) => block.kind === 'table')!;
    expect(table.rows).toHaveLength(4);
    const content = editorContent(blocks).content.find((node) => node.type === 'table') as unknown as { content: { content: { type: string }[] }[] };
    expect(content.content.map((row) => row.content.length)).toEqual([4, 4, 4, 4]);
    expect(content.content[0].content[0].type).toBe('tableHeader');
    expect(blockText(table)).toContain('Önerilen metin: Kiracı, “[TUTAR]” öder.');
    expect(answerText(text)).not.toMatch(/\|/u);
    const zip = await (await import('jszip')).default.loadAsync(await (await draftDocx(blocks)).arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml.match(/<w:tr>|<w:tr /g)).toHaveLength(4);
    expect(xml.match(/<w:tc>/g)).toHaveLength(16);
    expect(xml).toContain('w:tblHeader');
  });
  it('sohbetten Word indirirken satırlar yeniden tablo olur', async () => {
    const parts = textParts('Siz\nİncele\n\nNoblerai\nGenel.\n\n' + answerText(contractTable([['Madde 1', 'Risk A', 'Neden A', 'Metin A'], ['Madde 2', 'Risk B', 'Neden B', '—']])) + '\n\nSon.');
    expect(parts).toHaveLength(3);
    expect(parts[1]).toEqual([['Madde 1', 'Risk A', 'Neden A', 'Metin A'], ['Madde 2', 'Risk B', 'Neden B', '—']]);
    expect(rowText(parts[1][0] as unknown as Row)).toContain('Risk: Risk A');
    expect(docxTable(await import('docx'), [[[{ text: 'a' }]]])).toBeTruthy();
  });
  it('gerçek bilgiler tablo hücrelerine de yerleşir', () => {
    const vault = maskText('Kiracı Ahmet Yılmaz bedeli öder.', emptyVault()).vault;
    const tag = vault.entities[0].tag;
    const draft = createDraft({ ...turn('İncele', contractTable([['Madde 1', 'Risk', tag + "'ın yükümlülüğü", 'Metin']]), 'Sözleşme incele'), id: '1' }, undefined, new Date(), { vault, real: true });
    expect(plainDraft(draft.blocks)).toContain('Ahmet Yılmaz');
    expect(draft.name).toContain('Sözleşme incelemesi');
  });
});
