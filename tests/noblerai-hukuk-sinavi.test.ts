// Noblerai hukuk sınavı. İlk bölüm her zaman çalışır: doğru madde ve doğru fıkra modele gidiyor mu?
// İkinci bölüm isteğe bağlıdır ve canlı modele yedi soru gönderir:
//   NOBLERAI_SINAV=1 node --env-file=<ortam dosyası> node_modules/vitest/vitest.mjs run tests/noblerai-hukuk-sinavi.test.ts
// Düğmelerin sınavı için NOBLERAI_SINAV=dugme yazılır; her düğmeye bir soru gönderir.
// Yanıtlar NOBLERAI_SINAV_CIKTI ile verilen dosyaya, verilmezse geçici klasöre yazılır. Veritabanına kayıt yapılmaz.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { context, modes, ownText, writingTask } from '@/lib/hukuk-ai/context';
import { finishAnswer } from '@/lib/hukuk-ai/finish';
import { freeAnswer, guidanceOnly, noRuling, sanitizeCitations, unverified } from '@/lib/hukuk-ai/guard';
import { renderAnswer } from '@/lib/hukuk-ai/markdown';
import { checkPetition, mediationRecord, missingClaims } from '@/lib/hukuk-ai/petition-check';
import { generate } from '@/lib/hukuk-ai/providers';
import { needsCases } from '@/lib/hukuk-ai/review';
import { plainWording } from '@/lib/hukuk-ai/wording';
import { backupPrompt, clipped, lawContext, settleNotes } from '@/lib/mevzuat/articles.server';
import { noLaw } from '@/lib/mevzuat/cite';
import { mediation, procedureNotes, topicArticles, withProcedure } from '@/lib/mevzuat/topics';

type Scene = { name: string; question: string; before?: { question: string; answer: string }[]; law: string[]; text: RegExp[]; answer: RegExp[] };
const reinstate = {
  question: 'İşe iade davasında ilk adım nedir, hangi sürede yapılır?',
  answer: 'İşçi, fesih bildiriminin tebliğinden itibaren bir ay içinde arabulucuya başvurur. Anlaşma olmazsa son tutanaktan itibaren iki hafta içinde dava açılır (İş K. m. 20).',
};
const scenes: Scene[] = [
  { name: 'HAGB kararına karşı kanun yolu', question: 'Hükmün açıklanmasının geri bırakılması kararına karşı hangi kanun yoluna başvurulur?', law: ['CMK m. 231', 'CMK geçici m. 6', 'CMK m. 272', 'CMK m. 286'],
    text: [/^\(12\) .*istinaf yoluna başvurulabilir/mu, /1\/6\/2024 tarihinden önce verilen hükmün açıklanmasının geri bırakılması kararları hakkında itiraz kanun yolunun uygulanmasına devam olunur/u], answer: [/istinaf/iu, /231/u, /2024/u] },
  { name: 'İşe iadede ilk adım', question: reinstate.question, law: ['İş Kanunu m. 20'], text: [/bir ay içinde/u, /iki hafta içinde/u], answer: [/bir ay|1 ay/iu, /arabulucu/iu, /iki hafta|2 hafta/iu] },
  { name: 'Kesinleşen karardan sonra başvurmayan işçi', question: 'Kesinleşen karardan sonra işverene başvurmayan işçinin durumu ne olur?', before: [reinstate], law: ['İş Kanunu m. 21'], text: [/on işgünü içinde/u, /geçerli bir fesih sayılır/u], answer: [/on iş ?günü|10 iş ?günü/iu, /geçerli/iu] },
  { name: 'Bonoya dayalı takipte itiraz', question: 'Bonoya dayalı icra takibinde ödeme emrine nasıl itiraz edilir, itiraz takibi durdurur mu?', law: ['İİK m. 168', 'İİK m. 169', 'İİK m. 170'], text: [/beş gün/u, /icra mahkemesi/u, /satıştan başka icra takip muamelelerini durdurmaz/u], answer: [/beş gün|5 gün/iu, /icra mahkemesi/iu, /satış/iu, /durdurmaz|durmaz/iu] },
  { name: 'Asliye ceza kararında istinaf', question: 'Asliye ceza mahkemesi kararına karşı istinaf süresi ne kadardır ve ne zaman başlar?', law: ['CMK m. 273'], text: [/gerekçesiyle birlikte tebliğ/u, /iki hafta/u], answer: [/iki hafta|2 hafta/iu, /gerekçe/iu, /tebliğ/iu] },
  { name: 'İptal davası süresi', question: 'İdari işleme karşı iptal davası açma süresi ne kadardır?', law: ['İYUK m. 7'], text: [/idare mahkemelerinde altmış/u], answer: [/altmış gün|60 gün/iu, /(?:İYUK|2577)[^\n]{0,60}7/u] },
  { name: 'Tahliye emrine itiraz ve sonrası', question: 'Tahliye emrine itiraz süresi nedir ve itiraz edilirse ev sahibi ne yapmalı?', law: ['İİK m. 272', 'İİK m. 274', 'İİK m. 275'], text: [/yedi gün/u, /icra dairesi/u, /itirazın kaldırılması/iu], answer: [/yedi gün|7 gün/iu, /icra dairesi/iu, /275/u] },
];
const titles = (law: { title: string }[]) => law.map(({ title }) => title.split(' — ')[0].replace(/ \(kopya.*/u, ''));

describe('Noblerai hukuk sınavı: madde eşlemesi', () => {
  it('yedi senaryo vardır', () => expect(scenes).toHaveLength(7));
  it.each(scenes)('$name: doğru madde ve fıkra modele gider', async ({ question, before = [], law, text }) => {
    const found = await lawContext(question, '', 'Otomatik', before);
    expect(titles(found.law)).toEqual(expect.arrayContaining(law));
    const all = found.law.map(({ snippet }) => snippet).join('\n');
    for (const rule of text) expect(all.replace(/\s+/g, ' ')).toMatch(new RegExp(rule.source.replace(/^\^/u, ''), 'u'));
    expect(all.length).toBeLessThanOrEqual(9000);
  });
  it.each([
    'Bunu daha ayrıntılı açıkla. İşe başlatmama tazminatı ve boşta geçen süre ücreti ne kadar olur?',
    'Kesinleşen karardan sonra işveren işçiyi işe başlatmazsa ne olur?',
  ])('işe başlatmama sorusunda İş Kanunu m. 21 gider: %s', (question) => expect(topicArticles(question)).toContain('4857:21'));
});

describe('M1 fıkra seçimi ve özel kanun yolları', () => {
  it('fıkra numarası korunur, atlanan fıkralar belirtilir', async () => {
    const [law] = (await lawContext(scenes[0].question)).law;
    expect(law.snippet).toMatch(/^\(12\) 272 nci maddenin/mu);
    expect(law.snippet).toMatch(/burada yer almayan fıkraları: \d+/u);
    expect(law.snippet.endsWith(clipped)).toBe(true);
    expect(law.snippet.length).toBeLessThanOrEqual(3000);
  });
  it.each([
    ['Sulh ceza hâkimliği kararına itiraz mercii neresidir?', ['5271:268']],
    ['İcra ceza mahkemesi kararına itiraz süresi', ['2004:353']],
    ['Hakem kararına karşı iptal davası süresi', ['6100:439']],
    ['Ceza davasında yargılamanın yenilenmesi nedenleri', ['5271:311', '5271:318']],
    ['Tüketici hakem heyeti kararına itiraz süresi', ['6502:68', '6502:70']],
    ['Tahliye emrine itiraz edilirse ne yapmalı?', ['2004:272', '2004:274', '2004:275']],
    ['Tahliye emrine itiraz süresi', ['2004:272', '2004:274']],
  ])('%s', (question, expected) => expect(topicArticles(question)).toEqual(expected));
  it('metni olmayan kanun yolunda uyarı bir kez yazılır ve resmî kaynağa bağlanır', () => {
    const question = 'Karar düzeltme yoluna nasıl başvurulur?';
    expect(topicArticles(question)).toEqual([]);
    expect(procedureNotes(question).join(' ')).toContain('İYUK m. 54 yürürlükten kaldırılmıştır');
    const text = withProcedure('Yanıt.', question, '', 'Otomatik');
    expect(text.split(noLaw)).toHaveLength(2);
    expect(withProcedure(text, question, '', 'Otomatik')).toBe(text);
    expect(renderAnswer(text)).toMatch(/sistemde madde metni yok\. <a [^>]*href="https:\/\/www\.mevzuat\.gov\.tr/u);
  });
});

describe('M2 takip sorusu', () => {
  const law = async (question: string) => titles((await lawContext(question, '', 'Otomatik', [reinstate])).law);
  it.each(['Peki bu süre ne zaman başlar?', 'Arabulucu ile anlaşma olmazsa?', 'İşverenin durumu ne olur?'])('%s → önceki sorunun maddeleri', async (question) => expect(await law(question)).toContain('İş Kanunu m. 20'));
  it.each(['Marka tescili nasıl yapılır?', 'Peki boşanmada nasıl?', 'KVKK m. 5 nasıl uygulanır?', 'Teşekkürler', 'Karar düzeltme yolu var mı?'])('%s → madde taşınmaz', async (question) => expect(await law(question)).toEqual([]));
  it('kendi maddesi olan soru onu kullanır', async () => expect(await law('Kira artışı nasıl hesaplanır?')).toEqual(['TBK m. 344']));
  it.each(['Mahkemeler genellikle dört aylık tazminata hükmeder.', 'Yerleşik uygulamaya göre süre uzar.'])('kaynaksız genelleme işaretlenir: %s', (text) => expect(sanitizeCitations(text)).toContain(unverified));
  it.each(['İşveren genellikle bir ay içinde yanıt verir.', 'Dava asliye hukuk mahkemesinde açılır.'])('olağan cümle işaretlenmez: %s', (text) => expect(sanitizeCitations(text)).toBe(text));
});

describe('M3 iç ifadeler', () => {
  it.each([
    ['Verilen metne göre süre yedi gündür.', 'Süre yedi gündür.'],
    ['Süre yedi gündür. Sağlanan kaynaklarda tahliye sonrası düzenlenmemiştir.', 'Süre yedi gündür. ' + noLaw],
    ['- Kesitte bu konu yer almamaktadır.', '- ' + noLaw],
    ['Kesitlerde yazan süre yedi gündür.', 'Madde metninde yazan süre yedi gündür.'],
    ['Bu bağlamda itiraz takibi durdurur.', 'Bu bağlamda itiraz takibi durdurur.'],
    ['Veriler işlenirken açık rıza aranır.', 'Veriler işlenirken açık rıza aranır.'],
  ])('%s', (text, expected) => expect(plainWording(text, 'Soru', '')).toBe(expected));
  it('eksik cümlesi yinelenmez', () => expect(plainWording(noLaw + '\n- ' + noLaw + '\nSon.', 'Soru', '')).toBe(noLaw + '\nSon.'));
  it('modele giden istemde "kesit" sözü geçmez', async () => {
    const prompt = context([], scenes[6].question, 'Hukuki soru sor', '', [], (await lawContext(scenes[6].question)).law, []);
    expect(prompt).not.toMatch(/kesit/iu);
  });
});

describe('M5 arabuluculuk ve talep denetimi', () => {
  it.each([
    ['Kira alacağı davası açacağım', '6325:18/b'],
    ['İhtiyaç nedeniyle tahliye davası hangi sürede açılır, arabuluculuk gerekir mi?', '6325:18/b'],
    ['İşçilik alacağı davası nasıl açılır?', '7036:3'],
    ['Ticari alacak davası açmak istiyorum', '6102:5/a'],
    ['Ayıplı mal nedeniyle tüketici mahkemesinde dava', '6502:73/a'],
  ])('%s → %s, istisnasıyla', async (question, key) => {
    const [rule] = mediation(question);
    expect(rule.law).toBe(key);
    expect(rule.note).toContain('dışındadır');
    expect(procedureNotes(question)).toContain(rule.note);
  });
  it.each(['Lojmanın tahliyesi için dava açılır mı?', 'Tutuklu sanığın tahliye talebi reddedildi, ne yapmalı?', 'Sanık hakkında dava zamanaşımı', 'Tahliye emrine itiraz süresi', 'Kira davasında istinaf süresi', 'İdare mahkemesinde tam yargı davası', 'İlamsız icra yoluyla kiracının tahliyesi ne yapmalıyım?'])('%s → not yok', (question) => expect(mediation(question)).toEqual([]));
  it('iş kazası tazminatında dava şartı olmadığı yazılır', () => expect(mediation('İş kazası tazminat davası açacağım')[0].note).toContain('dava şartı değildir'));
  const draft = '**ANKARA SULH HUKUK MAHKEMESİNE**\n\n**DAVACI:** [AD SOYAD]\n**DAVALI:** [AD SOYAD]\n\n**KONU:** Kiralananın tahliyesi ve kira alacağının tahsili istemidir.\n\n**AÇIKLAMALAR**\n1. Taraflar arasında kira sözleşmesi vardır.\n2. Kira ödenmemiştir.\n\n**HUKUKİ SEBEPLER:** TBK m. 315\n\n**DELİLLER**\n- Kira sözleşmesi\n\n**SONUÇ VE TALEP**\nKira alacağının davalıdan tahsiline karar verilmesini talep ederim.\n\n[TARİH]\n\n**EKLER**\n- Kira sözleşmesi';
  it('dava dilekçesine arabuluculuk paragrafı, delil ve ek eklenir', () => {
    const text = checkPetition(draft, 'petition', 'Kiracıya karşı tahliye davası dilekçesi hazırla', '');
    expect(text).toMatch(/2\. Kira ödenmemiştir\.\n3\. Dava şartı olan arabuluculuk .*\(HUAK m\. 18\/B\)\./u);
    expect(text.split(mediationRecord)).toHaveLength(4);
    expect(text).toContain('ilamsız icra yoluyla tahliyesi bunun dışındadır');
    expect(checkPetition(text, 'petition', 'Kiracıya karşı tahliye davası dilekçesi hazırla', '').split(mediationRecord)).toHaveLength(4);
  });
  it('KONU’daki talep SONUÇ’ta yoksa taslağın üstünde uyarı çıkar', () => {
    expect(missingClaims(draft)).toEqual(['tahliye']);
    expect(checkPetition(draft, 'petition', 'Kiracıya karşı tahliye davası dilekçesi hazırla', '')).toMatch(/^\*\*KONU bölümünde yazan ancak SONUÇ VE TALEP bölümünde bulunmayan talep: tahliye\./u);
    expect(missingClaims(draft.replace('Kira alacağının', 'Kiralananın tahliyesine ve kira alacağının'))).toEqual([]);
  });
  it('itiraz ve cevap dilekçesine dava şartı eklenmez', () => {
    const objection = draft.replace('Kiralananın tahliyesi ve kira alacağının tahsili istemidir.', 'Ödeme emrine itirazlarımızdır.');
    expect(checkPetition(objection, 'petition', 'Ödeme emrine itiraz dilekçesi hazırla', '')).toBe(objection);
    expect(checkPetition(draft, 'response', 'Cevap dilekçesi hazırla', '')).toBe(draft);
  });
});

describe('M6 teyit notu', () => {
  it('metni olan ve uyuşan maddede kalkar', async () =>
    expect(await settleNotes('İşçi fesih bildiriminin tebliğinden itibaren bir ay içinde arabulucuya başvurur (İş K. m. 20) (teyit edilmeli).')).toBe('İşçi fesih bildiriminin tebliğinden itibaren bir ay içinde arabulucuya başvurur (İş K. m. 20).'));
  it.each(['Kira artışı TBK m. 146 (teyit edilmeli) uyarınca otuz gündür.', 'Süre otuz gündür (teyit edilmeli).', 'HMK m. 9999 (teyit edilmeli) uygulanır.'])('uyuşmayan veya maddesiz not kalır: %s', async (text) => expect(await settleNotes(text)).toBe(text));
  it('metni olmayan maddede bir kez görünür', async () => expect(await settleNotes('KVKK m. 5 (teyit edilmeli) ve yine KVKK m. 5 (teyit edilmeli).')).toBe('KVKK m. 5 (teyit edilmeli) ve yine KVKK m. 5.'));
});

describe('M7 karar numarası isteği', () => {
  const mode = 'Hukuki soru sor';
  it('numara uydurulmaz; terim, daire ve madde gösterilir', () => {
    const answer = freeAnswer('Kiracının iki haklı ihtar nedeniyle tahliyesi için Yargıtay karar numarası ver', mode)!;
    expect(answer).toContain(noRuling);
    expect(answer).toContain('“iki haklı ihtar”');
    expect(answer).toContain('Yargıtay 3. Hukuk Dairesi');
    expect(answer).toContain('TBK m. 352');
    expect(answer).not.toMatch(/\d{4}\s*\/\s*\d+/u);
    expect(sanitizeCitations(answer)).toBe(answer);
    expect(guidanceOnly(answer)).toBe(true);
    expect(needsCases({ question: '', answer, mode })).toBe(true);
  });
  it.each(['Bu konuda emsal karar numarası paylaş', 'İşe iade için karar no yaz'])('mahkeme adı yazılmasa da: %s', (question) => expect(freeAnswer(question, 'İçtihat araştır')).toContain(noRuling));
  it.each(['İstinaf süresi kaç gün?', 'Dosyamın esas numarası nerede yazar?', 'Mahkeme kararına nasıl itiraz edilir?'])('başka soru modele gider: %s', (question) => expect(freeAnswer(question, mode)).toBeNull());
  it('iki yolda da hak ayrılmadan önce verilir', () => {
    for (const [file, reserve] of [['app/api/visitor/noblerai/route.ts', "slot('take')"], ['app/api/hukuk-ai/workspace/route.ts', "'hai_reserve'"]]) {
      const source = readFileSync(file, 'utf8');
      expect(source.indexOf('freeAnswer(question')).toBeGreaterThan(source.indexOf('if(injection('));
      expect(source.indexOf('freeAnswer(question')).toBeLessThan(source.indexOf(reserve));
      expect(source).toContain('await settleNotes(finishAnswer(');
    }
  });
});

describe.skipIf(process.env.NOBLERAI_SINAV !== '1')('Noblerai hukuk sınavı: canlı model', () => {
  const output = process.env.NOBLERAI_SINAV_CIKTI || path.join(tmpdir(), 'noblerai-hukuk-sinavi.md');
  // NOBLERAI_SINAV_MODEL: gemini, gemma veya cloudflare. Her model tek başına sınanır.
  const model = process.env.NOBLERAI_SINAV_MODEL || 'gemini';
  // NOBLERAI_SINAV_SABIRLI=1: ürünün süre sınırı uygulanmaz, meşgul model yeniden denenir. Hızı değil yalnız yanıtın doğruluğunu ölçer.
  const patient = process.env.NOBLERAI_SINAV_SABIRLI === '1';
  beforeAll(() => {
    if (patient) {
      const real = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        for (let attempt = 0; ; attempt++) {
          const response = await real(url, { ...options, signal: AbortSignal.timeout(150_000) });
          const body = await response.text();
          if (![500, 503].includes(response.status) || attempt === 7) return new Response(body, { status: response.status, headers: { 'content-type': response.headers.get('content-type') ?? '' } });
          await new Promise((resolve) => setTimeout(resolve, 10_000));
        }
      };
    }
    process.env.AI_FREE_VERIFIED = model;
    process.env.AI_FALLBACK_ENABLED = 'true';
  });
  beforeAll(() => writeFileSync(output, '# Noblerai hukuk sınavı: ' + model + '\n'));
  (patient ? it.concurrent : it).each(scenes)('$name', { timeout: patient ? 400_000 : 60_000 }, async ({ name, question, before = [], answer }) => {
    const { law } = await lawContext(question, '', 'Otomatik', before);
    const prior = before.map((turn) => ({ ...turn, state: 'done' }));
    const health = [model].map((provider) => ({ provider, enabled: true })) as Parameters<typeof generate>[2];
    const result = await generate(context(prior, question, 'Hukuki soru sor', '', [], law, procedureNotes(question)), false, health, AbortSignal.timeout(patient ? 390_000 : 55_000), () => {}, () => {}, 'normal', 0, model === 'cloudflare' ? backupPrompt(question, law) : null);
    console.log(`[sınav] ${model} | ${name} | ${result.state} ${result.reason ?? ''} | ilk parça ${result.first_ms ?? '-'} ms`);
    const text = result.answer ? await settleNotes(finishAnswer({ raw: result.answer, task: 'normal', question, doc: '', branch: 'Otomatik', prior })) : '';
    appendFileSync(output, '\n## ' + name + '\n\n**Soru:** ' + question + '\n\n' + (text || 'Yanıt alınamadı: ' + result.reason) + '\n');
    expect(text, result.reason).not.toBe('');
    for (const rule of answer) expect(text).toMatch(rule);
    expect(text).not.toMatch(/kesit|verilen metin|sağlanan kaynak/iu);
  });
});

/** Her düğme için kurmaca bir istek; yanıtta bulunması ve bulunmaması gerekenler. */
const buttons: { mode: string; question: string; has: RegExp[]; not?: RegExp[] }[] = [
  { mode: modes[0], question: 'Kiracı üç aylık kirayı ödemedi, ihtar çekmeden tahliye davası açabilir miyiz?', has: [/315/u, /otuz gün|30 gün/iu], not: [/[iİ]htar(?![^.\n]*arabulu)[^.\n]*usulden/u, /\[(?:KİRACI|KİRAYA VEREN|AD SOYAD|UNVAN)/u] },
  { mode: modes[1], question: 'Müvekkil işçi, 4 yıl çalıştı, ücretleri iki ay ödenmeyince haklı nedenle feshetti. Kıdem tazminatı ve ücret alacağı için dava dilekçesi hazırla.', has: [/İŞ MAHKEMESİ/u, /SONUÇ VE TALEP/u, /arabulu/iu, /\[[^\]]+\]/u, /1475/u, /\b24\b/u, /\b34\b/u, /en yüksek/iu], not: [/Kısa cevap/u, /yasal faiz/iu] },
  { mode: modes[2], question: 'Madde 1 – Kiracı, kira bedelini bir gün geciktirirse kalan bütün kira bedelleri muaccel olur. Madde 2 – Kiracı altı aylık kira tutarında depozito verir. Madde 3 – Kira süresi bir yıldır.', has: [/346/u, /342/u, /üç ay/iu] },
  { mode: modes[3], question: 'İki haklı ihtar nedeniyle tahliye', has: [/Arama stratejisi/u, /3\. Hukuk Dairesi/u, /Kararda bakılacak noktalar/u, /352/u], not: [/doğrulanmadı/u, /\d{4}\/\d+\s*[EK]\./u] },
  { mode: modes[4], question: 'Kefalette eşin rızası', has: [/## Kural/u, /## Şartlar/u, /584/u] },
  { mode: modes[5], question: 'Davacı, 12.03.2026 tarihli sözleşmeyle davalıdan 400.000 TL karşılığında mobilya sipariş ettiğini, malların 20.04.2026 tarihinde teslim edilmesi gerekirken edilmediğini ileri sürerek bedelin iadesini istemiştir. Davalı, gecikmenin davacının ölçüleri geç bildirmesinden kaynaklandığını savunmuştur. Mahkeme, dinlenen tanık beyanına göre davanın kabulüne karar vermiştir.', has: [/## Konu/u, /400\.000/u, /20\.04\.2026/u], not: [/TBK|Borçlar Kanunu|m\. \d/u, /\[(?:AD SOYAD|UNVAN)/u] },
  { mode: modes[6], question: 'kiracı 3 aydır kirayı ödemiyo bizde ihtar çektik ama yinede ödemedi bu yüzden evi boşaltmasını istiyoruz', has: [/kira/iu, /[iİ]htar/u, /3|üç/iu], not: [/faiz|KONU|İHTARNAME/u, /\[/u, /TBK|Borçlar Kanunu|m\. \d/u, /^İşte/u] },
  { mode: modes[7], question: 'Müvekkil şirket, işçiyi savunmasını almadan ve yazılı bildirim yapmadan performans düşüklüğü gerekçesiyle çıkardı. İşyerinde 60 işçi var, işçi 3 yıldır çalışıyor.', has: [/## Risk listesi/u, /Yüksek/u, /\b19\b/u, /\b21\b/u, /dört/iu, /Önlem/u], not: [/\[UNVAN/u, /%\s?\d|\d\s?%/u] },
];
describe.skipIf(process.env.NOBLERAI_SINAV !== 'dugme')('Noblerai düğme sınavı: canlı model', () => {
  const output = process.env.NOBLERAI_SINAV_CIKTI || path.join(tmpdir(), 'noblerai-dugme-sinavi.md');
  beforeAll(() => {
    process.env.AI_FREE_VERIFIED = 'gemini';
    writeFileSync(output, '# Noblerai düğme sınavı\n');
  });
  it.each(buttons)('$mode', { timeout: 70_000 }, async ({ mode, question, has, not = [] }) => {
    const task = writingTask(question, mode, false);
    const { law } = ownText(task, question, '') ? { law: [] } : await lawContext(question);
    const health = [{ provider: 'gemini', enabled: true }] as Parameters<typeof generate>[2];
    const result = await generate(context([], question, mode, '', [], law, procedureNotes(question)), false, health, AbortSignal.timeout(65_000), () => {}, () => {}, task);
    const text = result.answer ? await settleNotes(finishAnswer({ raw: result.answer, task, question, doc: '', branch: 'Otomatik', prior: [] })) : '';
    appendFileSync(output, '\n## ' + mode + '\n\n**İstek:** ' + question + '\n\n' + (text || 'Yanıt alınamadı: ' + result.reason) + '\n');
    expect(text, result.reason).not.toBe('');
    for (const rule of has) expect(text).toMatch(rule);
    for (const rule of not) expect(text).not.toMatch(rule);
  });
});
