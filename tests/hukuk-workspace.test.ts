import { it, vi, expect, beforeEach, afterEach } from 'vitest';
import { generate, providers } from '../lib/hukuk-ai/providers';
import {
  context,
  writingTask,
  sanitize,
  sensitive,
  excerpts,
  prepareAttachment,
} from '../lib/hukuk-ai/context';
const health = ['gemini', 'cloudflare', 'groq'].map((provider) => ({
  provider,
  enabled: true,
  cooldown: null,
  reason: null,
}));
const api = vi.fn(),
  record = vi.fn(),
  token = vi.fn();
const run = () =>
  generate(
    'ortak bağlam',
    false,
    health,
    new AbortController().signal,
    token,
    record,
    'normal',
    0,
    'son soru',
  );
const sse = (data: unknown) =>
  new Response('data: ' + JSON.stringify(data) + '\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  });
const fallback = () => sse({ choices: [{ delta: { content: 'İş hukuku' }, finish_reason: 'stop' }] });
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  for (const [key, val] of Object.entries({
    AI_FREE_VERIFIED: 'gemini,cloudflare,groq',
    GEMINI_API_KEY: 'demo',
    CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
    CLOUDFLARE_API_TOKEN: 'demo',
    GROQ_API_KEY: 'demo',
    AI_GEMINI_FIRST_TOKEN_TIMEOUT_MS: '25',
  }))
    vi.stubEnv(key, val);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it('Gemini streaming hides thoughts', async () => {
  api.mockResolvedValueOnce(
    sse({
      candidates: [
        { finishReason: 'STOP', content: { parts: [{ thought: true, text: 'private' }, { text: 'Yanıt' }] } },
      ],
    }),
  );
  expect((await run()).answer).toBe('Yanıt');
  expect(api).toHaveBeenCalledTimes(1);
});
it.each([429, 500, 502, 503, 504, 401, 404])('retries %i with only the current question', async (status) => {
  api
    .mockResolvedValueOnce(new Response('error', { status, headers: { 'retry-after': '55' } }))
    .mockResolvedValueOnce(fallback());
  const result = await run();
  expect(result.provider).toBe('cloudflare');
  expect(result.state).toBe('done');
  expect(api.mock.calls[0][1].body).toContain('ortak bağlam');
  expect(api.mock.calls[1][1].body).not.toContain('ortak bağlam');
  expect(api.mock.calls[1][1].body).toContain('son soru');
  expect(Date.parse(record.mock.calls[0][0].cooldown)).toBeGreaterThan(Date.now() + 50000);
});
it('timeout cancels first request before next', async () => {
  api
    .mockImplementationOnce(
      (_: unknown, o: { signal: AbortSignal }) =>
        new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(Error()))),
    )
    .mockImplementationOnce(
      (_: unknown, o: { signal: AbortSignal }) =>
        new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(Error()))),
    )
    .mockResolvedValueOnce(fallback());
  expect((await run()).provider).toBe('cloudflare');
  expect(api.mock.calls[0][1].signal.aborted).toBe(true);
});
it('stops when both quotas run out even with third party credentials', async () => {
  vi.stubEnv('AI_PRIMARY_PROVIDER', 'groq');
  api.mockImplementation(async () => new Response('quota', { status: 429 }));
  expect(await run()).toMatchObject({ state: 'failed', reason: 'rate' });
  expect(api.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
    'generativelanguage.googleapis.com',
    'api.cloudflare.com',
  ]);
});
it('all providers down', async () => {
  api.mockRejectedValue(Error());
  expect((await run()).state).toBe('failed');
  expect(api).toHaveBeenCalledTimes(2);
  expect(api.mock.calls.filter(([url]) => url.includes('googleapis.com'))).toHaveLength(1);
});
it('blocked requests never retry', async () => {
  api
    .mockResolvedValueOnce(sse({ promptFeedback: { blockReason: 'SAFETY' } }))
    .mockResolvedValueOnce(new Response('blocked by safety policy', { status: 400 }));
  expect((await run()).reason).toBe('blocked');
  expect((await run()).reason).toBe('blocked');
  expect(api).toHaveBeenCalledTimes(2);
});
it('partial stream does not mix models', async () => {
  const half = () => sse({ candidates: [{ content: { parts: [{ text: 'Kısmi' }] } }] });
  api.mockResolvedValueOnce(half()).mockResolvedValueOnce(half()).mockResolvedValueOnce(fallback());
  expect(await run()).toMatchObject({ state: 'done', provider: 'cloudflare', answer: 'İş hukuku' });
  expect(token.mock.calls).toEqual([['İş hukuku']]);
});
it('skips absent or unverified credentials', async () => {
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '');
  vi.stubEnv('AI_FREE_VERIFIED', 'gemini');
  expect(providers().some((p) => p.ready)).toBe(false);
  expect((await run()).state).toBe('failed');
  expect(api).not.toHaveBeenCalled();
});
it('masks and blocks identifiable data', () => {
  for (const sample of [
    'Örnek Kişi',
    'müvekkilim ahmet',
    'test@example.com',
    'TR00 1234',
    'Sağlık raporu',
    'Adres: örnek',
    '12345678912',
    'A12345678',
  ])
    expect(sensitive(sample) || sanitize(sample) !== sample).toBe(true);
  expect(sensitive('müvekkilim')).toBe(false);
  expect(sensitive('İş güvencesinden yararlanma şartları nelerdir?')).toBe(false);
});
it('keeps dated facts and selects relevant chunks only', () => {
  const prior = Array.from({ length: 7 }, (_, i) => ({
    question: '2025 yılında ' + i + ' işçi',
    answer: 'örnek',
    state: 'done',
  }));
  expect(context(prior, 'Yeni soru', 'test', '', [])).toContain('2025 yılında 0 işçi');
  const example = 'A'.repeat(12000) + 'sorumluluk' + 'B'.repeat(9000);
  const s = excerpts(example, 'sorumluluk');
  expect(s).toContain('sorumluluk');
  expect(s.length).toBeLessThan(6500);
});

it('keeps the sole provider available after a slow first token and does not open a timeout circuit', async () => {
  vi.stubEnv('AI_FREE_VERIFIED', 'gemini');
  const delayed = health.map((h) => ({
    ...h,
    reason: 'timeout',
    cooldown: new Date(Date.now() + 20000).toISOString(),
  }));
  api.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 55));
    return sse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Genel yanıt' }] } }] });
  });
  expect(
    (
      await generate(
        'genel bir soru soruyorum cevap ver',
        false,
        delayed,
        new AbortController().signal,
        token,
        record,
      )
    ).answer,
  ).toBe('Genel yanıt');
  expect(api).toHaveBeenCalledTimes(1);
});
it('does not skip a real quota cooldown', async () => {
  const paused = health.map((h) => ({
    ...h,
    reason: 'daily',
    cooldown: new Date(Date.now() + 20000).toISOString(),
  }));
  await generate('soru', false, paused, new AbortController().signal, token, record);
  expect(api).not.toHaveBeenCalled();
});
it('introduces the Lexlieu assistant without replacing substantive questions', async () => {
  const { introduction } = await import('../lib/hukuk-ai/context');
  for (const q of ['Sen kimsin?', 'Hangi yapay zekasın?', 'Sen kimsin, hangi yapay zekâsın?', 'Adın ne?'])
    expect(introduction(q)).toContain('Ben Noblerai');
  expect(introduction('Sen kimsin ve kira nasıl ödenir?')).toBeNull();
});
it('preserves common PDF headings and masks likely names locally', () => {
  const doc = '[Sayfa 1] GEREKÇELİ KARAR\nDavacı: Ayşe Yılmaz\nÖdeme Planı\nTCKN: 12345678912';
  const prepared = prepareAttachment(sanitize(doc));
  expect(prepared).toContain('GEREKÇELİ KARAR');
  expect(prepared).toContain('Ödeme Planı');
  expect(prepared).not.toMatch(/Ayşe|Yılmaz|12345678912/);
  expect(sensitive(prepared)).toBe(false);
  expect(sensitive('Gizlilik Sözleşmesi')).toBe(false);
  expect(sensitive('gizli belge')).toBe(true);
  expect(sensitive(prepareAttachment('[Sayfa 2] Adres: örnek'))).toBe(true);
});
it('uses the entire selected document for summaries and the previous response for expansion', async () => {
  const doc = 'Başlangıç'.repeat(1000) + 'orta bölüm' + 'son'.repeat(4000);
  const prev = 'a'.repeat(6000) + 'son ayrım';
  const history = [{ question: 'özetle', answer: prev, state: 'done' }];
  for (const q of ['özetle', 'daha uzun yaz', 'kısaca özetle']) {
    const prompt = context(history, q, 'Belge özetle', doc, []);
    const parsed = JSON.parse(prompt);
    expect(parsed.belgeKesitleri).toBe(doc);
    const task = writingTask(q, 'Belge özetle', true);
    if (q === 'daha uzun yaz') expect(parsed.geçmiş[0][1]).toBe(prev);
    api.mockResolvedValueOnce(
      Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'yanıt' }] } }] }),
    );
    await generate(prompt, true, health, new AbortController().signal, token, record, task);
    const body = JSON.parse(api.mock.calls.at(-1)![1].body);
    expect(body.generationConfig.maxOutputTokens).toBe(
      q === 'özetle' ? 4500 : q === 'daha uzun yaz' ? 6500 : 3000,
    );
    expect(body.systemInstruction.parts[0].text).not.toContain('sorusunu paylaşmaya davet et');
  }
});
it('retries a cut off document once and emits only the verified complete answer', async () => {
  api
    .mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [{ text: 'Sist' }] } }] }))
    .mockResolvedValueOnce(
      Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Sistem tamamlandı.' }] } }],
      }),
    );
  const r = await generate('belge', true, health, new AbortController().signal, token, record, 'expand');
  expect(r.state).toBe('done');
  expect(api.mock.calls.map((c) => c[0].includes(':streamGenerateContent'))).toEqual([true, true]);
  expect(token.mock.calls).toEqual([['Sistem tamamlandı.']]);
});
it('never retries blocked documents or displays truncated text', async () => {
  api.mockResolvedValueOnce(
    Response.json({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'kesik' }] } }] }),
  );
  const r = await generate('belge', true, health, new AbortController().signal, token, record, 'summary');
  expect(r.state).toBe('failed');
  expect(api).toHaveBeenCalledTimes(1);
  expect(token).not.toHaveBeenCalled();
});
it('recovers from a temporary 503 for a long document without duplicating output', async () => {
  api
    .mockResolvedValueOnce(new Response('busy', { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Tam rapor' }] } }] }),
    );
  const r = await generate('belge', true, health, new AbortController().signal, token, record, 'expand');
  expect(r.state).toBe('done');
  expect(api.mock.calls[0][0]).toBe(api.mock.calls[1][0]);
  expect(token.mock.calls).toEqual([['Tam rapor']]);
});

it('sets a document expansion target using only the previous word count', async () => {
  api.mockResolvedValueOnce(
    Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Tam rapor' }] } }] }),
  );
  await generate('daha uzun yaz', true, health, new AbortController().signal, token, record, 'expand', 567);
  const prompt = JSON.parse(api.mock.calls[0][1].body).systemInstruction.parts[0].text;
  expect(prompt).toContain('1021 kelimelik');
  expect(prompt).toContain('ara adımları');
});
it('waits for Gemini to settle before contacting Cloudflare', async () => {
  const first = Promise.withResolvers<Response>();
  api.mockReturnValueOnce(first.promise).mockImplementationOnce(async () => {
    expect(api.mock.calls[0][1].signal.aborted).toBe(true);
    return fallback();
  });
  const answer = run();
  await Promise.resolve();
  expect(api).toHaveBeenCalledTimes(1);
  first.resolve(new Response('busy', { status: 503 }));
  expect(await answer).toMatchObject({ state: 'done', provider: 'cloudflare' });
  expect(api).toHaveBeenCalledTimes(2);
});
it.each([
  [true, 'soru'],
  [false, null],
] as const)('no backup for documents or without consent', async (doc, backup) => {
  api.mockImplementation(async () => new Response('limit', { status: 429 }));
  await generate('metin', doc, health, new AbortController().signal, token, record, 'normal', 0, backup);
  expect(api).toHaveBeenCalledTimes(1);
});

it('uses only Cloudflare during a Google outage without forwarding context', async () => {
  vi.stubEnv('AI_FREE_VERIFIED', 'gemini,cloudflare');
  api.mockRejectedValueOnce(new TypeError('network unreachable')).mockResolvedValueOnce(fallback());
  expect(await run()).toMatchObject({ provider: 'cloudflare', state: 'done', fallbacks: 1 });
  const [url, opts] = api.mock.calls[1];
  expect(url).toBe(
    'https://api.cloudflare.com/client/v4/accounts/' + 'a'.repeat(32) + '/ai/v1/chat/completions',
  );
  expect(opts.headers.Authorization).toBe('Bearer demo');
  expect(JSON.parse(opts.body).messages.at(-1)).toEqual({ role: 'user', content: 'son soru' });
  expect(opts.body).not.toContain('ortak bağlam');
});
it('uses Cloudflare when Google credentials are absent', async () => {
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', '');
  api.mockResolvedValueOnce(fallback());
  expect(await run()).toMatchObject({ provider: 'cloudflare', state: 'done' });
  expect(api).toHaveBeenCalledTimes(1);
});
it('does not contact unverified services when Google is unreachable', async () => {
  vi.stubEnv('AI_FREE_VERIFIED', 'gemini');
  api.mockRejectedValue(new TypeError('offline'));
  expect((await run()).state).toBe('failed');
  expect(api).toHaveBeenCalledTimes(2);
  for (const [url] of api.mock.calls) expect(new URL(url).hostname).toBe('generativelanguage.googleapis.com');
});

it('calls only the private Worker with the final question during a Google outage', async () => {
  vi.stubEnv('NOBLERAI_WORKER_KEY', 'test-worker-secret');
  api.mockRejectedValueOnce(new TypeError('Google unavailable')).mockResolvedValueOnce(
    Response.json({
      choices: [{ message: { content: 'Yanıt' }, finish_reason: 'stop' }],
    }),
  );
  const result = await run();
  expect(result).toMatchObject({ provider: 'cloudflare', state: 'done', answer: 'Yanıt', fallbacks: 1 });
  const [url, options] = api.mock.calls[1];
  expect(url).toBe('https://noblerai.lexlieu.workers.dev/v1/chat/completions');
  expect(options.headers.Authorization).toBe('Bearer test-worker-secret');
  expect(JSON.parse(options.body).stream).toBe(false);
  expect(options.body).not.toContain('ortak bağlam');
  expect(options.body).toContain('son soru');
  expect(token.mock.calls).toEqual([['Yanıt']]);
});
it('writes a petition without the analysis schema and keeps the backup isolated',async()=>{
 const q='İdari para cezasına karşı sulh ceza hâkimliğine itiraz dilekçesi taslağı hazırla';
 const task=writingTask(q,'Dilekçe hazırla',false);
 expect(task).toBe('petition');
 api.mockResolvedValueOnce(Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'SONUÇ VE TALEP'}]}}]}));
 const result=await generate(context([],q,'Dilekçe hazırla','',[]),false,health,new AbortController().signal,token,record,task);
 const body=JSON.parse(api.mock.calls[0][1].body);
 expect(body.generationConfig.responseSchema).toBeUndefined();
 expect(body.systemInstruction.parts[0].text).toContain('SONUÇ VE TALEP');
 expect(result.answer).toContain('SONUÇ VE TALEP');
});
it('retries a transient network error before any visible answer',async()=>{
 api.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(sse({candidates:[{finishReason:'STOP',content:{parts:[{text:'Yanıt'}]}}]}));
 const result=await generate('soru',false,health,new AbortController().signal,token,record);
 expect(result.answer).toBe('Yanıt');expect(api).toHaveBeenCalledTimes(2);
});
it('binds a deadline follow-up to the preceding administrative fine only',async()=>{
 const {appealDeadline}=await import('../lib/hukuk-ai/laws');
 const q='Başvuru süresi ne kadar?';
 expect(appealDeadline(q,{question:'İdari para cezası',answer:'5326 sayılı Kanun'})).toContain('15 gün');
 expect(appealDeadline(q,{question:'İş hukuku',answer:'Başka konu'})).toBeNull();
 expect(appealDeadline('Ödeme süresi ne kadar?',{question:'İdari para cezası',answer:'5326'})).toBeNull();
});
const edit = (rows: Parameters<typeof generate>[2] = health) =>
  generate('{"metin":"kira odenmedi"}', true, rows, new AbortController().signal, token, record, 'passage');
it('editör düzeltmesini yalnız Cloudflare’e gönderir', async () => {
  vi.stubEnv('NOBLERAI_WORKER_KEY', 'test-worker-secret');
  vi.stubEnv('AI_FALLBACK_ENABLED', 'false');
  api.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'Kira ödenmedi.' }, finish_reason: 'stop' }] }));
  expect(await edit()).toMatchObject({ state: 'done', provider: 'cloudflare', answer: 'Kira ödenmedi.' });
  const body = JSON.parse(api.mock.calls[0][1].body);
  expect(body.messages[1].content).toContain('kira odenmedi');
  expect(body.messages[0].content).toContain('[KİŞİ1]');
  expect(body.messages[0].content.length).toBeLessThan(12000);
  api.mockRejectedValue(new TypeError('offline'));
  expect((await edit()).state).toBe('failed');
  for (const [url] of api.mock.calls) expect(new URL(url).hostname).toBe('noblerai.lexlieu.workers.dev');
});
it('Cloudflare’in günlük hakkı dolunca 00.00 UTC’ye kadar bekler ve nedenini söyler', async () => {
  api.mockResolvedValueOnce(Response.json({ error: 'daily' }, { status: 429 }));
  expect(await edit()).toMatchObject({ state: 'failed', reason: 'daily' });
  const saved = record.mock.calls[0][0];
  expect(Date.parse(saved.cooldown) % 86400000).toBeLessThan(1000);
  api.mockClear();
  expect((await edit([{ ...saved, enabled: true }])).reason).toBe('daily');
  expect(api).not.toHaveBeenCalled();
});
it('yarım kalan düzeltmeyi göstermez', async () => {
  api.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'Kira' }, finish_reason: 'length' }] }));
  expect(await edit()).toMatchObject({ state: 'failed', reason: 'length', answer: '' });
});
