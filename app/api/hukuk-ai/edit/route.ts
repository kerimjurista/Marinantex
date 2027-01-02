import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { serverEnv } from '@/lib/config/env.server';
import { warning } from '@/lib/hukuk-ai/context';
import { injection, refusal, sanitizeCitations } from '@/lib/hukuk-ai/guard';
import { guestId } from '@/lib/hukuk-ai/guest-id.server';
import { challenge, meter } from '@/lib/hukuk-ai/meter.server';
import { personalAccess } from '@/lib/hukuk-ai/personal-access.server';
import { bounded, generate, withRetries, type Health } from '@/lib/hukuk-ai/providers';
import { editLimit, MINUTE_REQUESTS } from '@/lib/hukuk-ai/limits';
import { isProOrFree } from '@/lib/pro.server';
import { EDIT_USAGE, dailyQuota, reserveLimit, usedToday } from '@/lib/hukuk-ai/quota.server';
import { admitsQuestion } from '@/lib/hukuk-ai/rate.server';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { SUMMARY_LIMIT } from '@/lib/dashboard/case-summary';
import { AI_ACTIONS, AI_ACTION_IDS, MAX_AROUND, MAX_PASSAGE, MAX_REQUEST, needsRequest, revealsDetails } from '@/lib/udf/ai-edit';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const GUEST_LIMIT_MESSAGE = 'Devam eden bir isteğiniz var veya üç deneme hakkınız doldu. Ücretsiz hesap açarak devam edebilirsiniz.';
const editSchema = z
  .object({
    action: z.enum(AI_ACTION_IDS),
    // Etiketler metni uzatabilir.
    text: z.string().trim().max(MAX_PASSAGE * 2),
    around: z.string().trim().max(MAX_AROUND * 2).default(''),
    request: z.string().trim().max(MAX_REQUEST * 2).default(''),
  })
  .refine((body) => (needsRequest(body.action) ? body.request : body.text))
  .refine((body) => body.action === 'add' || body.text);
/** Dosya özeti: seçilen belgelerin kullanıcının onayladığı maskeli metni. */
const summarySchema = z
  .object({ action: z.literal('caseSummary'), text: z.string().trim().min(1).max(SUMMARY_LIMIT) })
  .transform((body) => ({ ...body, around: '', request: '' }));
const schema = z.union([summarySchema, editSchema]);

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => json({ error }, status);

type Outcome = { state: string; provider?: string; model?: string; tokens_in?: number; tokens_out?: number; first_ms?: number; fallbacks: number; reason?: string };
/** Hakkı ayırır; `finish` işlem bitince kullanımı yazar. Metin hiçbir yere kaydedilmez. */
type Reservation = { error: string } | { left?: number; finish: (result: Outcome, updates: Health[]) => Promise<void> };

export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json') || req.headers.get('sec-fetch-site') === 'cross-site')
    return fail('İstek kabul edilmedi. Sayfayı yenileyin.', 403);
  if (Number(req.headers.get('content-length')) > 250000) return fail('Seçili metin çok uzun.');
  if (!serverEnv.SUPABASE_SERVICE_KEY) return fail('Kota doğrulanamadı.', 503);
  if (process.env.NOBLERAI_ENABLED === 'false') return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.', 503);

  const mode = req.headers.get('x-lexlieu-local');
  if (mode === 'anonymous') {
    const address = (req.headers.get('x-vercel-forwarded-for') || (!process.env.VERCEL ? '127.0.0.1' : '')).split(',')[0].trim();
    if (!isIP(address)) return fail('Kota doğrulanamadı.', 503);
    const { fingerprint, cookie } = guestId(req, serverEnv.SUPABASE_SERVICE_KEY);
    const response = await handle(req, fingerprint, true);
    if (cookie) response.headers.append('Set-Cookie', cookie);
    return response;
  }
  try {
    const access = mode === 'member' ? await personalAccess() : await requireInternalOfficeUser();
    return access.ok ? await handle(req, access.userId, false) : fail(access.message, access.status);
  } catch {
    return fail('İstek tamamlanamadı. Lütfen tekrar deneyin.', 503);
  }
}

async function handle(req: Request, who: string, guest: boolean): Promise<Response> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Seçili metni ve isteğinizi kontrol edin.');
  const { action, text, around, request } = parsed.data;
  if (!(await admitsQuestion(req, guest))) return fail('Çok sık istek gönderildi. Biraz bekleyip tekrar deneyin.', 429);
  if (!(await challenge(req, who))) return fail('Güvenlik kontrolü başarısız. Tekrar deneyin.', 403);
  if ([text, around, request].some(revealsDetails)) return fail(warning);
  if (injection([text, around, request].join('\n'))) return fail(refusal);

  const db = createClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL!, serverEnv.SUPABASE_SERVICE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const start = Date.now();

  async function reserveGuest(): Promise<Reservation> {
    const ticket = randomUUID();
    const slot = async (op: string) => (await db.rpc('noblerai_slot', { f: who, ticket, op }).throwOnError()).data;
    const used = await slot('take');
    if (typeof used !== 'number' || used < 0) return { error: GUEST_LIMIT_MESSAGE };
    return {
      finish: async (result) => {
        await slot(result.state === 'done' ? 'done' : 'release');
      },
    };
  }

  async function reserveMember(): Promise<Reservation> {
    const [{ data: limits }, used, pro] = await Promise.all([
      db.from('hai_limits').select('rpm').eq('id', 1).single().throwOnError(),
      usedToday(db, who),
      isProOrFree(who),
    ]);
    const quota = dailyQuota(who, editLimit(pro));
    const id = randomUUID();
    const { data: slot } = await db
      .rpc('hai_reserve', {
        who,
        rid: id,
        daily_limit: reserveLimit(quota, used.questions),
        rpm_limit: limits?.rpm ?? bounded(process.env.AI_USER_REQUESTS_PER_MINUTE, MINUTE_REQUESTS, 60),
      })
      .throwOnError();
    if (slot !== 'ok')
      return {
        error:
          slot === 'daily'
            ? `Bugünkü ${editLimit(pro)} düzeltme hakkınız doldu. Hakkınız gece 00.00’da yenilenir.`
            : slot === 'busy'
              ? 'Devam eden bir Noblerai isteğiniz var.'
              : 'Dakikalık sınıra ulaştınız. Biraz bekleyin.',
      };
    return {
      ...(quota === null ? {} : { left: Math.max(0, quota - used.edits - 1) }),
      finish: async ({ state, provider, model, tokens_in, tokens_out, first_ms, fallbacks, reason }, updates) => {
        await Promise.all([
          db
            .from('hai_usage')
            .update({ state, provider, model, tokens_in, tokens_out, first_ms, fallbacks, reason: state === 'done' ? EDIT_USAGE : reason, elapsed_ms: Date.now() - start })
            .match({ id, owner: who, state: 'active' })
            .throwOnError(),
          ...updates.map(({ provider: name, cooldown, reason: cause, remaining, last_ok }) =>
            db.from('hai_health').update({ cooldown, reason: cause, remaining, last_ok, updated_at: new Date().toISOString() }).eq('provider', name),
          ),
        ]);
      },
    };
  }

  let reservation: Reservation | null = null;
  let outcome: Outcome = { state: 'failed', fallbacks: 0, reason: 'storage' };
  const updates: Health[] = [];
  try {
    const health = await db.from('hai_health').select('*').throwOnError();
    reservation = guest ? await reserveGuest() : await reserveMember();
    if ('error' in reservation) return fail(reservation.error, 429);
    const gate = await meter(db, req, who);
    if (gate === 'rate') return fail('Dakikalık veya günlük güvenlik sınırına ulaştınız. Daha sonra tekrar deneyin.', 429);
    if (gate === 'budget') return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.', 503);
    const summary = action === 'caseSummary';
    const prompt = summary
      ? JSON.stringify({ soru: 'Dosya özetini hazırla.', belgeler: text })
      : JSON.stringify({ görev: AI_ACTIONS[action].instruction, istek: request || undefined, metin: text, çevre: around || undefined });
    // 'passage' yalnız Cloudflare Workers AI'a gider, yedeği yoktur. Özet, sohbetteki belgeler gibi yalnız Google'a (Gemini, olmazsa Gemma) gider.
    const result = await withRetries(
      (signal) => generate(prompt, true, health.data || [], signal, () => {}, (item) => updates.push(item), summary ? 'caseSummary' : 'passage'),
      req.signal,
    );
    outcome = result;
    if (result.state !== 'done' || !result.answer.trim()) {
      outcome = { ...result, state: 'failed' };
      return fail(
        result.reason === 'length'
          ? summary ? 'Özet çok uzun oldu. Daha az belge seçin.' : 'Yanıt çok uzun oldu. Daha kısa bir bölüm seçin.'
          : result.reason === 'timeout'
            ? 'Yanıt süresi doldu. Hakkınız korunuyor, tekrar deneyin.'
            : result.reason === 'daily'
              ? 'Sitenin bugünkü ücretsiz düzeltme kapasitesi doldu. Hakkınız korunuyor, gece 03.00’ten sonra tekrar deneyin.'
              : result.reason === 'rate'
              ? 'Hizmetin istek sınırına ulaşıldı. Hakkınız korunuyor, daha sonra tekrar deneyin.'
              : 'Yanıt alınamadı. Hakkınız korunuyor, tekrar deneyin.',
        503,
      );
    }
    // Eklenen metindeki karar atıfları doğrulanmamıştır, sohbette olduğu gibi işaretlenir.
    return json({ answer: action === 'add' || summary ? sanitizeCitations(result.answer, [text]) : result.answer, left: reservation.left });
  } catch {
    outcome = { ...outcome, state: 'failed' };
    return fail('İstek tamamlanamadı. Lütfen tekrar deneyin.', 503);
  } finally {
    if (reservation && 'finish' in reservation) await reservation.finish(outcome, updates).catch(() => {});
  }
}
