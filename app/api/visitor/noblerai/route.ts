import {appealDeadline} from '@/lib/hukuk-ai/laws';
import {articleAnswer,articleResponse,backupPrompt,lawContext} from '@/lib/mevzuat/articles.server';
import {lawNote} from '@/lib/mevzuat/cite';
import {formatReview} from '@/lib/hukuk-ai/review';
import {groundPetition} from '@/lib/hukuk-ai/petition-guard';
import { groundTags } from '@/lib/hukuk-ai/tags';
import {injection,refusal,localAnswer} from '@/lib/hukuk-ai/guard';
import { admitsQuestion } from '@/lib/hukuk-ai/rate.server';

import {challenge,meter} from '@/lib/hukuk-ai/meter.server';
import {guestId} from '@/lib/hukuk-ai/guest-id.server';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/config/env.server';
import {
  context,
  introduction,
  modes,
  sanitize,
  blocked,
  sensitive,
  warning,
  writingTask,
  type Source,
} from '@/lib/hukuk-ai/context';
import { generate, withRetries } from '@/lib/hukuk-ai/providers';
import { z } from 'zod';

export const maxDuration = 60;
const text = z.string().trim().min(1).max(4000);
const ask = z.object({
  action: z.literal('ask'),
    confirmNames:z.boolean().default(false),
  question: text,
  anonymous: z.literal(true),
  backup: z.boolean().default(false),
  mode: z.string().refine((m) => modes.includes(m)),
  document: z.object({ content: z.string().trim().min(1).max(100000) }).optional(),
  prior: z
    .array(z.object({ question: text, answer: z.string().max(12000) }))
    .max(3)
    .default([]),
});
const headers = { 'Cache-Control': 'private, no-store' };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
/** Madde metni paneli. Soru hakkı kullanmaz. */
export async function GET(req: Request) {
  if (req.headers.get('x-lexlieu-local') !== 'anonymous' || req.headers.get('sec-fetch-site') === 'cross-site')
    return fail('Oturum değişti. Sayfayı yenileyin.', 403);
  return articleResponse(req);
}
export async function POST(req: Request) {
  if (
    req.headers.get('x-lexlieu-local') !== 'anonymous' ||
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail('Oturum değişti. Sayfayı yenileyin.', 403);
  const address = (req.headers.get('x-vercel-forwarded-for') || (!process.env.VERCEL ? '127.0.0.1' : ''))
    .split(',')[0]
    .trim();
  if (!isIP(address) || !serverEnv.SUPABASE_SERVICE_KEY) return fail('Kota doğrulanamadı.', 503);
  const {fingerprint:f,cookie}=guestId(req,serverEnv.SUPABASE_SERVICE_KEY);
  const result=await handle(req,f);
  if(cookie)result.headers.append('Set-Cookie',cookie);
  return result;
}
function reply(token: string, thread: string, sources: Source[]) {
  const frames = [{ token }, { thread, state: 'done', sources }];
  return new Response(frames.map((v) => 'data: ' + JSON.stringify(v) + '\n\n').join(''), {
    headers: { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8' },
  });
}
async function handle(req:Request,f:string){
  const db = createClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL!, serverEnv.SUPABASE_SERVICE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ticket = randomUUID();
  const slot = async (op: string) => (await db.rpc('noblerai_slot', { f, ticket, op }).throwOnError()).data;
  let reserved = false;
  try {
    if (Number(req.headers.get('content-length')) > 600000) return fail('İstek çok büyük.');
    const data = await req.json();
    if (data.action === 'list') {
      const { data: row } = await db
        .from('noblerai_meter')
        .select('used')
        .eq('fingerprint', f)
        .maybeSingle()
        .throwOnError();
      return Response.json({ threads: [], admin: false, used: row?.used ?? 0, limit: 3 }, { headers });
    }
    const parsed = ask.safeParse(data);
    if (!parsed.success) return fail('Mesajınızı ve anonim içerik onayını kontrol edin.');
    if(parsed.data.action==='ask'&&process.env.NOBLERAI_ENABLED==='false')return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.',503);
    if (parsed.data.action === 'ask' && !(await admitsQuestion(req, true)))
      return fail('Çok sık soru gönderildi. Bu ağ için saatlik sınır doldu. Daha sonra tekrar deneyin.', 429);
    if (parsed.data.action === 'ask' && !(await challenge(req,f)))
      return fail('Güvenlik kontrolü başarısız. Tekrar deneyin.', 403);
    const { question, mode, document, prior } = parsed.data;
    const doc = document?.content || '';
    if (blocked(question,parsed.data.confirmNames) || blocked(doc) || prior.some(t=>blocked(t.question,true)))
      return fail(warning);
    const history = prior.map((t) => ({
      ...t,
      state: 'done',
      answer: sanitize(t.answer)
        .split('\n')
        .filter((l) => !sensitive(l))
        .join('\n'),
    }));
    if(injection(question+'\n'+doc+JSON.stringify(prior)))return fail(refusal);
    // Yalnız madde metnini soran soru yapay zekâya gitmez ve deneme hakkından düşmez.
    const article = doc ? null : await articleAnswer(question);
    if (article) return reply(article.answer, ticket, article.sources);
    const health = await db.from('hai_health').select('*').throwOnError();
    const n = await slot('take');
    if (typeof n !== 'number' || n < 0)
      return fail('Devam eden bir isteğiniz var veya üç deneme hakkınız doldu.', 429);
    reserved = true;
    const gate=await meter(db,req,f);
    if(gate==='rate')return fail('Dakikalık veya günlük güvenlik sınırına ulaştınız. Daha sonra tekrar deneyin.',429);
    if(gate==='budget')return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.',503);
    const deadline=!doc && mode!==modes[3] && appealDeadline(question,history.at(-1));
    const {law,sources}=await lawContext(deadline?'Kabahatler Kanunu m. 27':question,doc);
    const identity = deadline || !doc && (mode===modes[0] ? localAnswer(question) || introduction(question) : null);
    const result = identity
      ? { state: 'done', answer: identity }
      : await withRetries((retrySignal) => generate(
          context(history, question, mode, doc, [], law),
          !!doc,
          health.data || [],
          retrySignal,
          () => {},
          () => {},
          writingTask(question, mode, !!doc),
          history.at(-1)?.answer.split(/\s+/).length || 0,
          parsed.data.backup && !doc ? backupPrompt(question, law) : null,
        ), req.signal);
    if (result.state !== 'done' || !result.answer) {
      // Yalnız teknik ayrıntı yazılır; soru ve yanıt metni loglanmaz.
      if ('provider' in result) console.warn('[noblerai] yanıt alınamadı', { provider: result.provider, reason: result.reason, fallbacks: result.fallbacks, mode });
      return fail(('reason' in result && result.reason==='timeout' ? 'Yanıt süresi doldu.' :
        'reason' in result && ['daily','rate'].includes(result.reason || '') ? 'Hizmet kotası doldu.' :
        'Yanıt tamamlanamadı.')+' Deneme hakkınız korunuyor. Tekrar deneyin.',503);
    }
    if ((await slot('done')) !== n + 1) return fail('Kota doğrulanamadı.', 503);
    reserved = false;
    const answer = groundPetition(groundTags(formatReview(result.answer.replaceAll(lawNote, '')), [doc, question, ...history.flatMap((t) => [t.question, t.answer])]), writingTask(question, mode, !!doc), doc, [question, ...history.map((t) => t.question)]);
    return reply(answer, ticket, sources);
  } catch {
    return fail('İstek tamamlanamadı. Lütfen tekrar deneyin.', 503);
  } finally {
    if (reserved) await slot('release').catch(() => {});
  }
}
