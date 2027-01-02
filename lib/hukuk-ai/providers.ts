import { passageSystem, system, writingInstructions, type WritingTask } from './context';
export type Health = {
  provider: string;
  enabled: boolean;
  cooldown: string | null;
  reason: string | null;
  remaining?: string | null;
  last_ok?: string;
};
export type Result = {
  provider?: string;
  model?: string;
  tokens_in?: number;
  tokens_out?: number;
  first_ms?: number;
  fallbacks: number;
  reason?: string;
  /** Yanıtı ana model vermediyse, ana modelin neden kullanılamadığı. */
  fallback_reason?: string;
  /** Birden çok sağlayıcı denendi; aynı zincir baştan çalıştırılmaz. */
  chained?: boolean;
  answer: string;
  state: 'done' | 'partial' | 'failed';
};
export const bounded = (x: string | undefined, d: number, max: number) => {
  const n = Number(x);
  return Number.isInteger(n) && n > 0 && n <= max ? n : d;
};
const gemmaModel = 'gemma-4-31b-it';
const cloudChatModel = '@cf/google/gemma-4-26b-a4b-it';
const cloudEditModel = '@cf/openai/gpt-oss-120b';
export function providers() {
  const e = process.env,
    verified = (e.AI_FREE_VERIFIED ?? 'gemini').split(',').map((s) => s.trim());
  const cloud = e.CLOUDFLARE_ACCOUNT_ID?.trim();
  const workerKey = e.NOBLERAI_WORKER_KEY?.trim();
  const defs = [
    {
      id: 'gemini',
      key: e.GOOGLE_GENERATIVE_AI_API_KEY || e.GEMINI_API_KEY,
      model:
        e.HUKUK_AI_GEMINI_MODEL ||
        (e.GEMINI_MODEL === 'gemini-3.5-flash-lite' ? e.GEMINI_MODEL : 'gemini-3.5-flash-lite'),
      expected: 'gemini-3.5-flash-lite',
      url: '',
      wait: 4000,
    },
    {
      // Aynı Google anahtarı, ayrı günlük kota.
      id: 'gemma',
      key: e.GOOGLE_GENERATIVE_AI_API_KEY || e.GEMINI_API_KEY,
      model: gemmaModel,
      expected: gemmaModel,
      url: '',
      wait: 7000,
    },
    {
      id: 'cloudflare',
      key: workerKey || (cloud && /^[a-f0-9]{32}$/i.test(cloud) ? e.CLOUDFLARE_API_TOKEN?.trim() : undefined),
      // Sohbet Gemma'yı, editör düzeltmesi gpt-oss'u kullanır. Eski CLOUDFLARE_MODEL değeri bağlantıyı kapatmaz.
      model: !e.CLOUDFLARE_MODEL || [cloudChatModel, cloudEditModel].includes(e.CLOUDFLARE_MODEL) ? cloudChatModel : e.CLOUDFLARE_MODEL,
      expected: cloudChatModel,
      url: workerKey
        ? 'https://noblerai.lexlieu.workers.dev/v1/chat/completions'
        : 'https://api.cloudflare.com/client/v4/accounts/' + cloud + '/ai/v1/chat/completions',
      worker: !!workerKey,
      wait: 14000,
    },
  ];
  return defs.map((d) => ({
    ...d,
    ready:
      !!d.key?.trim() && d.expected === d.model && verified.includes(d.id) && e.AI_FREE_TIER_ONLY !== 'false',
    wait: bounded(e['AI_' + d.id.toUpperCase() + '_FIRST_TOKEN_TIMEOUT_MS'], d.wait, 16000),
  }));
}
function delay(value: string | null) {
  if (!value) return 0;
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * 1000;
  const duration = Array.from(value.matchAll(/([\d.]+)(ms|s|m|h|d)/g)).reduce(
    (n, m) => n + Number(m[1]) * ({ ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]] || 0),
    0,
  );
  return duration || Math.max(0, Date.parse(value) - Date.now()) || 0;
}
const pacific = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' });
const pacificParts = (time: number) => Object.fromEntries(pacific.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
/** Google günlük kotayı Pasifik saatiyle gece yarısı yeniler (Türkiye'de kışın 11.00, yazın 10.00). */
export function nextPacificMidnight(now = Date.now()) {
  const { year, month, day } = pacificParts(now);
  // Kışın UTC-8, yazın UTC-7. Saat değişimi 02.00'de olduğu için gece yarısının farkı kesindir.
  const winter = Date.UTC(year, month - 1, day + 1, 8);
  return pacificParts(winter).hour === 0 ? winter : winter - 3600000;
}
/** Yanıtı ana model dışında bir model verdi mi? Sabit yanıtlarda ve madde metninde sağlayıcı yoktur. */
export const usedBackup = (provider?: string | null) => !!provider && provider !== 'gemini';
/** Günlük hakkın yenilenme anı. Cloudflare'de 00.00 UTC'dir (Türkiye'de 03.00). */
export const quotaReset = (provider: string, now = Date.now()) =>
  new Date(provider === 'cloudflare' ? now + 86400000 - (now % 86400000) : nextPacificMidnight(now)).toISOString();
/** Düşünme metni yanıta karışmaz; kapanmamışsa yanıt kullanılamaz. */
const thought = /<(think|thought)\b[^>]*>[\s\S]*?<\/\1>|<\|channel>thought[\s\S]*?<channel\|>/gi;
export function withoutThought(text: string) {
  const clean = text.replace(thought, '').trim();
  return /<\/?(?:think|thought)\b|<\|?(?:channel|start)\|?>/i.test(clean) ? '' : clean;
}
async function* events(response: Response, stream: boolean) {
  if (!stream || response.headers.get('content-type')?.includes('application/json')) {
    yield await response.json();
    return;
  }
  if (!response.body) throw Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      rest += value || '';
      const lines = rest.split('\n');
      rest = done ? '' : lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (raw === '[DONE]') return;
        if (raw) yield JSON.parse(raw);
      }
      if (done) return;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
import {reviewSchema,sections} from './review';
import {contractSchema} from './contract';
const markdownReview =
  ' Yanıtı JSON değil Markdown olarak yaz. Yalnız şu başlıkları bu sırayla ve “### ” ile kullan: ' + sections.join(', ') +
  '. İlk başlığın altına doğrudan cevabı yaz. Diğer başlıkların altında kısa maddeler kullan; yazacak bilgi yoksa o başlığı yazma.';
/** Yedeğe düşen kısa yanıtın, sorunun başından itibaren en uzun süresi. */
const BACKUP_TOTAL = 15000;
/** Google'ın anlık yoğunluğu; birkaç saniyede geçer, hizmeti herkes için kapatmaz. */
const busy = (reason?: string | null) => /^http_5\d\d$/.test(reason || '');
/** Takılan veya yarım gelen yanıt da çoğu zaman yalnız o isteğe özgüdür; yeni istek saniyeler içinde yanıtlanır. */
const passing = (reason?: string | null) => busy(reason) || ['timeout', 'invalid'].includes(reason || '');
/** Modellerin hiçbiri yanıt veremezse ana model bu aralıklarla yeniden denenir. */
const BUSY_WAITS = [1500, 4000];
/** Yazmaya başlayan model bu kadar süre yeni parça göndermezse kesilir. */
const STALL = 6000;
export async function generate(
  prompt: string,
  document: boolean,
  health: Health[],
  signal: AbortSignal,
  emit: (s: string) => void,
  record: (h: Health) => void,
  task: WritingTask = 'normal',
  previousWords = 0,
  backupQuestion?: string | null,
) {
  const expansion =
    task === 'expand' && document
      ? ` Önceki cevap yaklaşık ${previousWords} kelimeydi. Kaynağın kapsamı elveriyorsa ${Math.min(2100, Math.max(800, Math.ceil(previousWords * 1.8)))} kelimelik ayrıntılı bir inceleme hedefle. Belge özetle modu yerine son genişletme isteğini uygula. Önceki özeti yeniden ifade etmekle yetinme. Belgenin her ana bölümünü ayrı başlıkta işle. Her bölüm için önce metindeki bilgiyi, ardından bunun nasıl uygulanacağını ve varsa istisnayı ayrı paragraflarda açıkla. Sayısal örneklerde ara adımları ve sınır durumlarını göster. Yorumları belgedeki olgulardan ayır. Metinde bulunmayan olay veya kural ekleme. Açık bir biçim veya uzunluk isteği varsa öncelik ondadır.`
      : '';
  const instructions =
    task === 'passage'
      ? passageSystem()
      : task === 'normal'
      ? system + ' ' + writingInstructions.normal
      : system +
        ' ' +
        writingInstructions[task] +
        expansion +
        ' Kullanıcının istediği uzunluk ve biçim önceliklidir. Kaynak kısaysa zorla uzatma. Bilgi uydurma, tekrar yapma. Belge varsa olayı ve olguları yalnız ondan al. Konu belliyse soru isteme, kapanış daveti ekleme.';
  const long = ['summary', 'caseSummary', 'petition', 'objection', 'response', 'chronology', 'parties', 'evidence'];
  // Editör düzeltmesinde sınıra modelin düşünme adımları da girer.
  const outputLimit = task === 'passage' ? 8000 : task === 'expand' || task === 'contract' ? 6500 : long.includes(task) || (task === 'risk' && document) ? 4500 : 3000;
  const out: Result = { state: 'failed', answer: '', fallbacks: 0, reason: 'unavailable' };
  const start = Date.now();
  const list = providers();
  let attempts = 0;
  // Editördeki metin yalnız Cloudflare'e gider: içeriği eğitimde kullanmaz ve saklamaz. Google'a yedek olarak da gönderilmez.
  const passage = task === 'passage';
  const allowed = passage
    ? list.filter((p) => p.id === 'cloudflare')
    : process.env.AI_FALLBACK_ENABLED === 'false' ? list.slice(0, 1) : list;
  const candidates = allowed.filter((p) => {
    const h = health.find((v) => v.provider === p.id);
    return p.ready && h?.enabled && (!(Date.parse(h.cooldown || '') > start) || h.reason === 'timeout' || busy(h.reason));
  }).map((p) => ({ ...p, model: passage ? cloudEditModel : p.model, short: false }));
  const main = list.find((p) => p.id === 'gemini');
  const mainHealth = health.find((h) => h.provider === 'gemini');
  let mainReason = !main?.ready ? 'not_ready' : !mainHealth?.enabled ? 'disabled' : mainHealth.reason || 'cooldown';
  // Gemma da Google'dadır: ana hizmetle aynı onay ve aynı içerik geçerlidir. Cloudflare ayrı izin ister, belge ve geçmiş almaz.
  // UI requests pass null when the user opts out. Never forward attachments or history.
  const allowBackup = !document && !!backupQuestion?.trim() && process.env.AI_FALLBACK_ENABLED !== 'false';
  if (passage && !candidates.length) {
    const cause = health.find((h) => h.provider === 'cloudflare')?.reason;
    if (cause === 'daily' || cause === 'rate') out.reason = cause;
  }
  if (!allowBackup && !passage) {
    candidates.splice(0, candidates.length, ...candidates.filter((p) => p.id !== 'cloudflare'));
  }
  if (!passage && !candidates.length) {
    // Google'ın kotası dolmuş ve bekleniyorsa nedeni budur; "tekrar deneyin" denmez ve boşuna yeniden denenmez.
    const causes = health.filter((h) => h.enabled && h.provider !== 'cloudflare' && Date.parse(h.cooldown || '') > start).map((h) => h.reason);
    if (causes.includes('rate')) out.reason = 'rate';
    else if (causes.length && causes.every((cause) => cause === 'daily')) out.reason = 'daily';
  }
  let retried = false;
  let resent = false;
  const waits = [...BUSY_WAITS];
  const tried = new Set<string>();
  // Belge ve uzun taslaklar on beş saniyeye sığmaz; bunlarda yalnız işlevin süre sınırı geçerlidir.
  const slow = document || long.includes(task) || task === 'expand' || task === 'contract';
  for (const [index, p] of candidates.entries()) {
    const google = p.id === 'gemini' || p.id === 'gemma';
    const backup = !passage && p.id !== 'gemini';
    // Yanıt ancak tamamlanınca verilir; akış yalnız modelin durup durmadığını görmek içindir.
    const stream = !passage && !p.worker && process.env.AI_STREAMING_ENABLED !== 'false';
    const now = Date.now();
    if (signal.aborted || now - start > 47000) break;
    out.provider = p.id;
    out.model = p.model;
    out.fallbacks = attempts++;
    out.reason = 'network';
    delete out.tokens_in;
    delete out.tokens_out;
    tried.add(p.id);
    out.chained = tried.size > 1;
    if (backup) out.fallback_reason = mainReason;
    else delete out.fallback_reason;
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal.addEventListener('abort', stop, { once: true });
    const next = candidates.slice(index + 1).some((c) => c.id !== p.id);
    // With no remaining fallback, allow a slow first response instead of cutting off the only provider.
    const wait = !next ? Math.max(p.wait, !slow && tried.size > 1 && p.id === 'gemini' ? 10000 : 15000) : p.wait === 4000 ? 5000 : p.wait;
    const limit = !backup
      ? next ? (slow ? 30000 : 23000) : slow ? 48000 : 35000
      : slow
        ? 50000 - (now - start) - (next ? 15000 : 0)
        : Math.max(BACKUP_TOTAL - (now - start) - (next ? 5000 : 0), next ? 4000 : 5000);
    const first = setTimeout(stop, stream ? wait * (document ? 2 : 1) : slow ? 47000 : 35000);
    const total = setTimeout(stop, Math.min(limit, 50000 - (now - start)));
    let stall: ReturnType<typeof setTimeout> | undefined;
    let terminal = false,
      finished = false,
      retryAfter = 0,
      cool = 20000,
      remaining: string | null = null;
    const told = instructions +
      (backup && task === 'normal' && !document ? markdownReview : '') +
      (p.short ? ` Önceki yanıt uzunluk sınırını aştı. Yalnız en önemli noktaları en çok ${slow ? 600 : 250} kelimeyle yaz ve yanıtı tamamla.` : '');
    try {
      const response = await fetch(
        google
          ? 'https://generativelanguage.googleapis.com/v1beta/models/' +
              p.model +
              (stream ? ':streamGenerateContent?alt=sse' : ':generateContent')
          : p.url,
        {
          method: 'POST',
          signal: controller.signal,
          cache: 'no-store',
          redirect: 'error',
          headers: {
            'content-type': 'application/json',
            ...(google ? { 'x-goog-api-key': p.key! } : { Authorization: 'Bearer ' + p.key }),
          },
          body: JSON.stringify(
            google
              ? {
                  systemInstruction: { parts: [{ text: told }] },
                  contents: [{ role: 'user', parts: [{ text: prompt }] }],
                  generationConfig: { temperature:0.15, maxOutputTokens: outputLimit,
                    ...(p.id === 'gemma' ? { thinkingConfig: { thinkingLevel: 'minimal' } } : task==='normal' && !document ? {responseMimeType:'application/json',responseSchema:reviewSchema}:
                      task==='contract' ? {responseMimeType:'application/json',responseSchema:contractSchema}:{}),
                  },
                }
              : {
                  model: p.model,
                  stream,
                  messages: [
                    { role: 'system', content: told },
                    { role: 'user', content: backupQuestion || prompt },
                  ],
                  max_tokens: outputLimit,
                  temperature: 0.15,
                  ...(p.model === cloudChatModel ? { chat_template_kwargs: { enable_thinking: false } } : {}),
                },
          ),
        },
      );
      remaining = response.headers.get('x-ratelimit-remaining-requests');
      const reset = delay(response.headers.get('x-ratelimit-reset-requests'));
      if (!response.ok) {
        const body = (await response.text()).slice(0, 4000);
        const daily = /per.day|perday|daily|requests_per_day/i.test(body);
        const blocked = /safety|moderation|policy|prohibited|content.filter|privacy/i.test(body);
        const quota = response.status === 429;
        // Yalnız güvenlik gerekçeli ret son bulur; diğer 400'lerde sıradaki model denenir.
        terminal = blocked || response.status === 451;
        out.reason = terminal ? 'blocked' : quota ? (daily ? 'daily' : 'rate') : 'http_' + response.status;
        retryAfter = Math.max(delay(response.headers.get('retry-after')), reset);
        cool =
          quota && daily
            ? Date.parse(quotaReset(p.id)) - Date.now()
            : retryAfter || (quota ? 60000 : [401, 403, 404].includes(response.status) ? 300000 : 20000);
        throw Error();
      }
      out.reason = 'invalid';
      for await (const chunk of events(response, stream)) {
        const candidate = chunk.candidates?.[0],
          choice = chunk.choices?.[0];
        const reason = candidate?.finishReason || choice?.finish_reason;
        if (
          chunk.promptFeedback?.blockReason ||
          choice?.message?.refusal ||
          choice?.delta?.refusal ||
          /SAFETY|BLOCK|PROHIBITED|RECITATION|SPII|content_filter/i.test(reason || '') ||
          /policy|safety|privacy|moderation/i.test(JSON.stringify(chunk.error || ''))
        ) {
          terminal = true;
          out.reason = 'blocked';
          throw Error();
        }
        if (chunk.error) throw Error();
        if (reason && !['STOP', 'stop'].includes(reason)) {
          out.reason = ['MAX_TOKENS', 'length'].includes(reason) ? 'length' : 'incomplete';
          throw Error();
        }
        const text = google
          ? candidate?.content?.parts
              ?.filter((a: { thought?: boolean }) => !a.thought)
              .map((a: { text?: string }) => a.text || '')
              .join('')
          : (choice?.delta?.content ?? choice?.message?.content);
        const usage = chunk.usageMetadata || chunk.usage;
        if (usage) {
          out.tokens_in = usage.promptTokenCount ?? usage.prompt_tokens;
          out.tokens_out = usage.candidatesTokenCount ?? usage.completion_tokens;
        }
        if (typeof text === 'string' && (out.answer || text.trim())) {
          if (!out.answer) {
            clearTimeout(first);
            out.first_ms = Date.now() - start;
          }
          out.answer += text;
          clearTimeout(stall);
          if (stream) stall = setTimeout(stop, Math.min(STALL, wait * 4));
        }
        if (reason) finished = ['STOP', 'stop'].includes(reason);
      }
      out.answer = withoutThought(out.answer);
      if (!out.answer || !finished || signal.aborted) throw Error();
      emit(out.answer);
      out.state = 'done';
      delete out.reason;
      record({
        provider: p.id,
        enabled: true,
        reason: null,
        remaining,
        cooldown: remaining === '0' && reset ? new Date(Date.now() + reset).toISOString() : null,
        last_ok: new Date().toISOString(),
      });
      return out;
    } catch {
      if (signal.aborted) out.reason = 'cancelled';
      else if (controller.signal.aborted) out.reason = 'timeout';
      out.answer = '';
      if (p.id === 'gemini') mainReason = out.reason || 'network';
      if (terminal || signal.aborted) return out;
      if (out.reason === 'length') {
        // Uzunluk sağlayıcının arızası değildir: aynı modelden bir kez kısa yanıt istenir, sonra sıradakine geçilir.
        if (!p.short && !passage) candidates.splice(index + 1, 0, { ...p, short: true });
        continue;
      }
      if (
        p.id === 'gemini' &&
        !next &&
        tried.size === 1 &&
        !retried &&
        Date.now() - start < 21000 &&
        retryAfter <= 3000 &&
        ['network', 'invalid', 'http_502', 'http_503', 'http_504'].includes(out.reason || '')
      ) {
        retried = true;
        if (out.reason?.startsWith('http_'))
          await new Promise((resolve) => setTimeout(resolve, Math.max(1200, retryAfter)));
        candidates.splice(index + 1, 0, p);
        continue;
      }
      record({
        provider: p.id,
        enabled: true,
        reason: out.reason || 'network',
        remaining,
        // Tek bir isteğin biçim hatası sağlayıcıyı herkes için kapatmaz.
        cooldown: ['timeout', 'invalid', 'incomplete', 'http_400', 'http_422'].includes(out.reason || '')
          ? null
          : new Date(Date.now() + Math.min(cool, 90000000)).toISOString(),
      });
      // Kısa soruda takılan veya yarım gelen istek, yavaş yedeğe geçmeden önce aynı modele bir kez daha gönderilir.
      // Uzun süre yazıp yetişemeyen yanıt yeniden istenmez: aynı süreyi yine doldurur.
      if (p.id === 'gemini' && next && !slow && !resent && !busy(out.reason) && passing(out.reason) && Date.now() - start < 12000) {
        resent = true;
        candidates.splice(index + 1, 0, { ...p, wait: p.wait * 2 });
        continue;
      }
      const again = candidates.find((c) => c.id === 'gemini');
      if (!next && !passage && again && tried.size > 1 && passing(mainReason) && waits.length && Date.now() - start < 21000) {
        await new Promise((resolve) => setTimeout(resolve, waits.shift()));
        candidates.splice(index + 1, 0, again);
      }
    } finally {
      clearTimeout(first);
      clearTimeout(total);
      clearTimeout(stall);
      signal.removeEventListener('abort', stop);
      stop();
    }
  }
  return out;
}

// Geçici hatalarda veya yarım kalan yanıtta en fazla iki kez daha dener. Toplam süre fonksiyon sınırının (60 sn) altında tutulur.
const final = ['blocked', 'daily', 'rate', 'length', 'cancelled', 'http_400', 'http_422'];
export async function withRetries(
  run: (signal: AbortSignal) => Promise<Result>,
  signal: AbortSignal,
  budgetMs = 52000,
  tries = 3,
): Promise<Result> {
  const start = Date.now();
  const budget = AbortSignal.timeout(budgetMs);
  const stop = AbortSignal.any([signal, budget]);
  let last: Result = { state: 'failed', answer: '', fallbacks: 0, reason: 'unavailable' };
  for (let i = 0; i < tries; i++) {
    // Yeni deneme için en az 15 sn kalmalı; kalmadıysa kullanıcıya hata dönülür.
    if (i && (stop.aborted || Date.now() - start > budgetMs - 15000)) break;
    if (i) await new Promise((resolve) => setTimeout(resolve, 600 * i));
    last = await run(stop);
    if (budget.aborted && !signal.aborted) last = { ...last, reason: 'timeout' };
    // Yarım kalan akış da (partial) yeniden denenir; route'lar yalnız tamamlanmış yanıtı gösterir.
    if (last.state === 'done' || last.chained || final.includes(last.reason || '') || signal.aborted) return last;
    console.warn('[noblerai] deneme başarısız, yeniden deneniyor', { attempt: i + 1, provider: last.provider, reason: last.reason });
  }
  return last;
}
