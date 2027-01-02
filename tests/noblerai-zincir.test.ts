import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupChoice } from '@/components/hukuk-ai/dialogs';
import { FailedTurn } from '@/components/hukuk-ai/failed-turn';
import { system } from '@/lib/hukuk-ai/context';
import { MINUTE_REQUESTS, waitMessage } from '@/lib/hukuk-ai/limits';
import { generate, nextPacificMidnight, providers, quotaReset, usedBackup, withoutThought, withRetries, type Health, type Result } from '@/lib/hukuk-ai/providers';
import { saveHealth } from '@/lib/hukuk-ai/health.server';
import { secondsToWait } from '@/lib/hukuk-ai/quota.server';

const api = vi.fn();
const record = vi.fn();
const token = vi.fn();
const all: Health[] = ['gemini', 'gemma', 'cloudflare'].map((provider) => ({ provider, enabled: true, cooldown: null, reason: null }));
const ask = (backup: string | null = 'son soru', document = false, health = all, task: Parameters<typeof generate>[6] = 'normal') =>
  generate('bütün bağlam', document, health, new AbortController().signal, token, record, task, 0, backup);
const google = (text: string, finishReason = 'STOP') => Response.json({ candidates: [{ finishReason, content: { parts: [{ thought: true, text: 'gizli düşünce' }, { text }] } }] });
const cloud = (content: string, finish_reason = 'stop') => Response.json({ choices: [{ message: { content }, finish_reason }] });
const daily = () => new Response('Quota exceeded: GenerateRequestsPerDayPerProjectPerModel', { status: 429, headers: { 'retry-after': '20' } });
/** Hangi model, sırayla. */
const called = () => api.mock.calls.map(([url, options]) => String(url).match(/models\/([^:]+):/)?.[1] ?? JSON.parse(options.body).model);
const [flash, gemma, workers, edit] = ['gemini-3.5-flash-lite', 'gemma-4-31b-it', '@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b'];

beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.stubEnv('AI_FREE_VERIFIED', 'gemini,gemma,cloudflare');
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'deneme');
  vi.stubEnv('NOBLERAI_WORKER_KEY', 'deneme');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('yedek zinciri: görevdeki senaryolar', () => {
  it('Google bir anlığına yoğunsa (503) kısa bekleyip yeniden dener; hizmeti herkes için kapatmaz', async () => {
    vi.useFakeTimers();
    const busy = () => new Response('{"error":{"code":503,"status":"UNAVAILABLE"}}', { status: 503 });
    api.mockResolvedValueOnce(busy()).mockResolvedValueOnce(busy()).mockResolvedValueOnce(google('Yanıt'));
    const first = ask(null);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await first).toMatchObject({ state: 'done', provider: 'gemini', answer: 'Yanıt' });
    expect(called()).toEqual([flash, gemma, flash]);
    expect(await first).not.toHaveProperty('fallback_reason');
    // Az önceki yoğunluk sonraki soruyu engellemez.
    api.mockReset();
    api.mockResolvedValueOnce(google('Yanıt'));
    const resting = all.map((h) => (h.provider === 'cloudflare' ? h : { ...h, reason: 'http_503', cooldown: new Date(Date.now() + 15000).toISOString() }));
    expect(await ask(null, false, resting)).toMatchObject({ state: 'done', provider: 'gemini' });
    // Yoğunluk sürerse iki denemeden sonra bırakılır.
    api.mockReset();
    api.mockImplementation(async () => busy());
    const last = ask(null);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await last).toMatchObject({ state: 'failed', reason: 'http_503' });
    expect(called()).toEqual([flash, gemma, flash, flash]);
  });
  it('kota bittiği için bekleniyorsa neden söylenir, boşuna çağrılmaz', async () => {
    const until = new Date(Date.now() + 3600000).toISOString();
    const resting = (reason: string) => all.map((h) => (h.provider === 'cloudflare' ? h : { ...h, reason, cooldown: until }));
    expect(await ask(null, false, resting('daily'))).toMatchObject({ state: 'failed', reason: 'daily' });
    expect(await ask(null, false, resting('rate'))).toMatchObject({ state: 'failed', reason: 'rate' });
    expect(api).not.toHaveBeenCalled();
  });
  it('1. günlük kota bitti, izin açık: Gemma, o da doluysa Cloudflare', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('Yanıt'));
    expect(await ask()).toMatchObject({ state: 'done', provider: 'gemma', model: gemma, fallback_reason: 'daily', answer: 'Yanıt' });
    api.mockReset();
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(daily()).mockResolvedValueOnce(cloud('Yanıt'));
    expect(await ask()).toMatchObject({ state: 'done', provider: 'cloudflare', model: workers, fallback_reason: 'daily' });
    expect(called()).toEqual([flash, gemma, workers]);
    expect(api.mock.calls[2][1].body).not.toContain('bütün bağlam');
  });
  it('2. günlük kota bitti, izin kapalı: Gemma yanıtlar, Cloudflare’e gidilmez', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('Yanıt'));
    expect(await ask(null)).toMatchObject({ state: 'done', provider: 'gemma' });
    api.mockReset();
    api.mockImplementation(async () => daily());
    expect(await ask(null)).toMatchObject({ state: 'failed', reason: 'daily' });
    expect(called()).toEqual([flash, gemma]);
  });
  it('3. günlük kota bitti, belge ekli: Gemma aynı bağlamla yanıtlar, belge Cloudflare’e gitmez', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('Yanıt'));
    expect(await ask('son soru', true)).toMatchObject({ state: 'done', provider: 'gemma' });
    expect(api.mock.calls[1][1].body).toContain('bütün bağlam');
    api.mockReset();
    api.mockImplementation(async () => daily());
    await ask('son soru', true);
    expect(called()).toEqual([flash, gemma]);
  });
  it('4. 400: güvenlik değilse sıradaki, güvenlikse son', async () => {
    api.mockResolvedValueOnce(new Response('INVALID_ARGUMENT', { status: 400 })).mockResolvedValueOnce(google('Yanıt'));
    expect(await ask()).toMatchObject({ state: 'done', provider: 'gemma', fallback_reason: 'http_400' });
    expect(record.mock.calls[0][0]).toMatchObject({ provider: 'gemini', cooldown: null });
    api.mockReset();
    api.mockResolvedValueOnce(new Response('Blocked for SAFETY reasons', { status: 400 }));
    expect(await ask()).toMatchObject({ state: 'failed', reason: 'blocked' });
    expect(api).toHaveBeenCalledTimes(1);
  });
  it('5. uzunluktan kesildi: aynı modelden kısa yanıt, olmazsa sıradaki', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('Yarım', 'MAX_TOKENS')).mockResolvedValueOnce(google('Kısa yanıt'));
    expect(await ask()).toMatchObject({ state: 'done', provider: 'gemma', answer: 'Kısa yanıt' });
    expect(called()).toEqual([flash, gemma, gemma]);
    expect(api.mock.calls[1][1].body).not.toContain('en çok 250 kelimeyle');
    expect(api.mock.calls[2][1].body).toContain('en çok 250 kelimeyle');
    expect(token.mock.calls).toEqual([['Kısa yanıt']]);
    expect(record.mock.calls.some(([item]) => item.reason === 'length')).toBe(false);
    api.mockReset();
    api.mockImplementation(async (url: string) => (url.includes('workers.dev') ? cloud('Yarım', 'length') : google('Yarım', 'MAX_TOKENS')));
    expect(await ask()).toMatchObject({ state: 'failed', reason: 'length', answer: '' });
    expect(called()).toEqual([flash, flash, gemma, gemma, workers, workers]);
  });
  it('6. üçü de kapalı: hiçbir isteğe çıkılmaz, hata dürüsttür', async () => {
    expect(await ask('soru', false, all.map((item) => ({ ...item, enabled: false })))).toMatchObject({ state: 'failed', answer: '', reason: 'unavailable' });
    expect(api).not.toHaveBeenCalled();
    api.mockImplementation(async () => new Response('busy', { status: 503 }));
    vi.useFakeTimers();
    const run = vi.fn(() => ask());
    const result = withRetries(run, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(10000);
    expect((await result).state).toBe('failed');
    // Hepsi yoğunsa yalnız ana model iki kez daha denenir.
    expect(called()).toEqual([flash, gemma, workers, flash, flash]);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('model ayarları', () => {
  it('Gemma’ya şema gönderilmez, düşünme kapalıdır ve düşünce yanıta karışmaz', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('### Hukuki değerlendirme\nYanıt'));
    expect((await ask()).answer).toBe('### Hukuki değerlendirme\nYanıt');
    const body = JSON.parse(api.mock.calls[1][1].body);
    expect(body.generationConfig).toMatchObject({ thinkingConfig: { thinkingLevel: 'minimal' } });
    expect(body.generationConfig.responseSchema).toBeUndefined();
    expect(body.systemInstruction.parts[0].text).toContain('### ');
    expect(withoutThought('<thought>plan</thought>\nYanıt')).toBe('Yanıt');
    expect(withoutThought('<thought>yarım plan')).toBe('');
  });
  it('editör düzeltmesi gpt-oss ile sürer, talimat Worker sınırını aşmaz', async () => {
    api.mockResolvedValueOnce(cloud('Düzeltildi.'));
    await ask(null, true, all, 'passage');
    expect(called()).toEqual([edit]);
    expect(system.length + 900).toBeLessThan(12000);
  });
  it('eski CLOUDFLARE_MODEL değeri yedeği kapatmaz, bilinmeyen model kapatır', () => {
    const ready = () => providers().find((item) => item.id === 'cloudflare')!;
    vi.stubEnv('CLOUDFLARE_MODEL', edit);
    expect(ready()).toMatchObject({ ready: true, model: workers });
    vi.stubEnv('CLOUDFLARE_MODEL', 'baska-model');
    expect(ready().ready).toBe(false);
  });
  it('AI_FREE_VERIFIED’da gemma yoksa Gemma kullanılmaz', async () => {
    vi.stubEnv('AI_FREE_VERIFIED', 'gemini,cloudflare');
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(cloud('Yanıt'));
    expect((await ask()).provider).toBe('cloudflare');
  });
});

describe('kota bekleme süresi', () => {
  const at = (value: string) => new Date(nextPacificMidnight(Date.parse(value))).toISOString();
  it.each([
    ['2026-12-31T07:30:00Z', '2026-12-31T08:00:00.000Z'], // Türkiye 10.30 → 11.00
    ['2026-12-31T08:00:00Z', '2027-01-01T08:00:00.000Z'],
    ['2027-07-01T06:30:00Z', '2027-07-01T07:00:00.000Z'], // yaz: 10.00
    ['2027-03-14T09:00:00Z', '2027-03-15T07:00:00.000Z'], // yaz saatine geçiş günü
    ['2027-11-07T08:00:00Z', '2027-11-08T08:00:00.000Z'], // kış saatine dönüş günü
  ])('%s → %s', (now, reset) => expect(at(now)).toBe(reset));
  it('günlük kota, kısa retry-after değerine bakılmadan yenilenme saatine kadar bekler', async () => {
    api.mockResolvedValueOnce(daily()).mockResolvedValueOnce(google('Yanıt'));
    await ask();
    expect(Math.abs(Date.parse(record.mock.calls[0][0].cooldown) - nextPacificMidnight())).toBeLessThan(2000);
    expect(quotaReset('cloudflare', Date.parse('2026-12-31T07:30:00Z'))).toBe('2027-01-01T00:00:00.000Z');
  });
  it('bekleyen ana model atlanır, nedeni kaybolmaz', async () => {
    api.mockResolvedValueOnce(google('Yanıt'));
    const waiting = all.map((item) => (item.provider === 'gemini' ? { ...item, reason: 'daily', cooldown: new Date(Date.now() + 60000).toISOString() } : item));
    expect(await ask(null, false, waiting)).toMatchObject({ provider: 'gemma', fallback_reason: 'daily' });
    expect(called()).toEqual([gemma]);
  });
});

describe('süreler', () => {
  const hang = (_: string, options: RequestInit) => new Promise<Response>((_, reject) => options.signal!.addEventListener('abort', () => reject(Error())));
  it('yazmaya başlayıp duran model altı saniyede kesilir', async () => {
    vi.useFakeTimers();
    api.mockImplementationOnce(async (_: string, options: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Yarım' }] } }] }) + '\n\n'));
        options.signal!.addEventListener('abort', () => controller.error(Error()));
      },
    }), { headers: { 'content-type': 'text/event-stream' } })).mockResolvedValueOnce(google('Yanıt'));
    const answer = ask();
    await vi.advanceTimersByTimeAsync(5900);
    expect(api).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(await answer).toMatchObject({ state: 'done', provider: 'gemini', answer: 'Yanıt' });
    expect(called()).toEqual([flash, flash]);
  });
  it('takılan istek yedeğe geçmeden önce aynı modele bir kez daha gönderilir', async () => {
    vi.useFakeTimers();
    api.mockImplementationOnce(hang).mockResolvedValueOnce(google('Yanıt'));
    const answer = ask(null);
    await vi.advanceTimersByTimeAsync(5100);
    expect(await answer).toMatchObject({ state: 'done', provider: 'gemini', answer: 'Yanıt' });
    expect(called()).toEqual([flash, flash]);
  });
  it('yedek de yanıt veremezse ana modele dönülür', async () => {
    vi.useFakeTimers();
    const busy = () => new Response('{"error":{"code":503}}', { status: 503 });
    const half = () => Response.json({ candidates: [{ content: { parts: [{ text: 'Yarım' }] } }] });
    for (const first of [[hang, hang], [async () => half(), async () => half()]]) {
      api.mockReset();
      for (const step of first) api.mockImplementationOnce(step);
      api.mockResolvedValueOnce(busy()).mockResolvedValueOnce(google('Yanıt'));
      const answer = ask(null);
      await vi.advanceTimersByTimeAsync(16000);
      expect(await answer).toMatchObject({ state: 'done', provider: 'gemini', answer: 'Yanıt' });
      expect(called()).toEqual([...first.map(() => flash), gemma, flash]);
    }
  });
  it('uzun yazıp yetişemeyen yanıt aynı modele yeniden gönderilmez', async () => {
    vi.useFakeTimers();
    api.mockImplementation(async (_: string, options: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        const part = () => controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a' }] } }] }) + '\n\n'));
        part();
        const timer = setInterval(part, 1000);
        options.signal!.addEventListener('abort', () => { clearInterval(timer); controller.error(Error()); });
      },
    }), { headers: { 'content-type': 'text/event-stream' } }));
    const start = Date.now();
    let end = 0;
    void ask(null).then(() => { end = Date.now(); });
    await vi.advanceTimersByTimeAsync(60000);
    expect(called()).toEqual([flash, gemma]);
    expect(end - start).toBeLessThanOrEqual(30000);
  });
  it('bir soruda aynı modelin yalnız son durumu yazılır', async () => {
    const wrote: unknown[] = [];
    const db = { from: () => ({ update: (row: object) => ({ eq: async (_: string, provider: string) => { wrote.push([provider, (row as Health).reason]); } }) }) };
    const row = (provider: string, reason: string | null): Health => ({ provider, enabled: true, reason, cooldown: null });
    await saveHealth(db as never, [row('gemini', 'timeout'), row('gemma', 'http_503'), row('gemini', null)]);
    expect(wrote).toEqual([['gemini', null], ['gemma', 'http_503']]);
  });
  it('hiçbiri yanıt vermezse kısa soru en geç otuz saniyede sonuçlanır', async () => {
    vi.useFakeTimers();
    api.mockImplementation(hang);
    let result: Result | undefined;
    const start = Date.now();
    let end = 0;
    void ask().then((value) => { result = value; end = Date.now(); });
    await vi.advanceTimersByTimeAsync(40000);
    expect(result).toMatchObject({ state: 'failed', reason: 'timeout' });
    expect(end - start).toBeLessThanOrEqual(23000);
    expect(called()).toEqual([flash, flash, gemma, workers]);
    // Yedek izni yoksa ana model son bir kez denenir.
    api.mockClear();
    result = undefined;
    const again = Date.now();
    void ask(null).then((value) => { result = value; end = Date.now(); });
    await vi.advanceTimersByTimeAsync(40000);
    expect(result).toMatchObject({ state: 'failed', reason: 'timeout' });
    expect(end - again).toBeLessThanOrEqual(30000);
    expect(called()).toEqual([flash, flash, gemma, flash]);
  });
});

describe('dakikalık sınır ve görünürlük', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const db = (ages: number[]) => {
    const query = { select: () => query, eq: () => query, gt: () => query, order: () => query, limit: async (n: number) => ({ data: ages.slice(0, n).map((s) => ({ started: new Date(now - s * 1000).toISOString() })) }) };
    return { from: () => query } as unknown as SupabaseClient;
  };
  it('varsayılan altıdır ve kalan süre en eski istekten hesaplanır', async () => {
    expect(MINUTE_REQUESTS).toBe(6);
    expect(await secondsToWait(db([1, 5, 9, 14, 20, 26]), 'kisi', 6, now)).toBe(34);
    expect(await secondsToWait(db([1]), 'kisi', 6, now)).toBe(60);
    expect(waitMessage(34)).toBe('34 saniye sonra tekrar sorabilirsiniz.');
    for (const path of ['app/api/hukuk-ai/workspace/route.ts', 'app/api/hukuk-ai/edit/route.ts']) expect(readFileSync(path, 'utf8')).toContain('AI_USER_REQUESTS_PER_MINUTE, MINUTE_REQUESTS, 60');
  });
  it('mesaj tek yerdedir; süre dolmadan yeniden denenmez', () => {
    const show = (until?: number, message?: string) => renderToStaticMarkup(createElement(FailedTurn, { until, message, disabled: false, retry: () => {} }));
    const waiting = show(Date.now() + 33500);
    expect(waiting).toContain('34 saniye sonra tekrar sorabilirsiniz.');
    expect(waiting).not.toContain('Yanıt alınamadı');
    expect(waiting).toContain('disabled=""');
    expect(show(undefined, 'Yanıt gecikti.')).toContain('Yanıt gecikti.');
  });
  it('yedek etiketi yalnız yedek modelde çıkar ve iki yolda da gönderilir', () => {
    expect([undefined, null, 'gemini', 'gemma', 'cloudflare'].map(usedBackup)).toEqual([false, false, false, true, true]);
    for (const path of ['app/api/visitor/noblerai/route.ts', 'app/api/hukuk-ai/workspace/route.ts']) expect(readFileSync(path, 'utf8')).toContain('usedBackup(result.provider)');
    expect(readFileSync('components/hukuk-ai/workspace.tsx', 'utf8')).toContain('Yedek modelle yanıtlandı');
  });
  it('izin metni Cloudflare’i adıyla söyler', () => expect(backupChoice).toMatch(/Cloudflare.*Belge ve sohbet geçmişi gönderilmez/u));
});
