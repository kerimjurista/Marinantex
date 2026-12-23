import { maxPdf, reference, saveText, readText, writePdf, readPdf, removeAttachment } from '@/lib/hukuk-ai/documents.server';
import { PART_BYTES } from '@/lib/dashboard/document-parts';
import {appealDeadline} from '@/lib/hukuk-ai/laws';
import {articleAnswer,articleResponse,backupPrompt,lawContext} from '@/lib/mevzuat/articles.server';
import {lawNote} from '@/lib/mevzuat/cite';
import {formatReview} from '@/lib/hukuk-ai/review';
import {groundPetition} from '@/lib/hukuk-ai/petition-guard';
import { groundTags } from '@/lib/hukuk-ai/tags';
import {injection,refusal,localAnswer,threadTitle} from '@/lib/hukuk-ai/guard';
import { admitsQuestion } from '@/lib/hukuk-ai/rate.server';

import { personalMember } from '@/lib/security/personal-member';
import {challenge,meter} from '@/lib/hukuk-ai/meter.server';
import { createClient as sessionClient } from '@/utils/supabase/server';
import { historyState } from '@/lib/hukuk-ai/history.server';
import { dailyQuota } from '@/lib/hukuk-ai/quota.server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { serverEnv } from '@/lib/config/env.server';
import { generate, withRetries, providers, bounded, type Health } from '@/lib/hukuk-ai/providers';
import {
  introduction,
  writingTask,
  context,
  modes,
  sanitize,
  blocked,
  sensitive,
  warning,
} from '@/lib/hukuk-ai/context';
import { lookup } from '@/lib/hukuk-ai/sources';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
const id = z.string().uuid();
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({ action: z.literal('consent'), backup: z.boolean() }).strict(),
  z.object({
    action: z.literal('keep'),
    turns: z
      .array(
        z.object({
          question: z.string().min(1).max(4000),
          answer: z.string().min(1).max(45000),
          mode: z.string().refine((m) => modes.includes(m)),
        }),
      )
      .min(1)
      .max(3),
  }),
  z.object({ action: z.literal('pdf'), thread: id, docId: id }),
  z.object({ action: z.literal('open'), thread: id }),
  z.object({ action: z.literal('delete'), thread: id }),
  z.object({
    action: z.literal('update'),
    thread: id,
    changes: z
      .object({
        title: z.string().trim().min(1).max(120).optional(),
        pinned: z.boolean().optional(),
        archived: z.boolean().optional(),
      })
      .strict(),
  }),
  z.object({ action: z.literal('feedback'), turn: id, value: z.number().int().min(-1).max(1),reason:z.enum(['Yanlış bilgi','Kaynak yok','Yazım','Diğer','Yanlış karar numarası']).optional() }),
  z.object({
    action: z.literal('ask'),
    confirmNames:z.boolean().default(false),
    thread: id.optional(),
    request: id,
    question: z.string().trim().min(1).max(4000),
    mode: z.string().refine((s) => modes.includes(s)),
    document: z
      .object({ name: z.string().max(150), originalPdfBytes: z.number().int().min(5).max(maxPdf).optional(), content: z.string().trim().min(1).max(100000) })
      .optional(),
    docId: id.optional(),
    anonymous: z.literal(true),
    backup: z.boolean().default(false),
  }),
  z.object({
    action: z.literal('admin'),
    provider: z.enum(['gemini', 'cloudflare', 'groq']).optional(),
    enabled: z.boolean().optional(),
    daily: z.number().int().min(1).max(1000).optional(),
    rpm: z.number().int().min(1).max(60).optional(),
  }),
]);
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private,no-store' } });
}
function fail(error: string, status = 400) {
  return json({ error }, status);
}
const databaseError = 'Sohbet verilerine erişilemedi. Lütfen tekrar deneyin.';
const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
/** Madde metni paneli. Oturum denetimi middleware'dedir; dönen bilgi herkese açık kanun metnidir. */
export const GET = articleResponse;
export async function PUT(req: Request) {
  try {
    if (req.headers.get('content-type') !== 'application/octet-stream' ||
        Number(req.headers.get('content-length')) > PART_BYTES) return fail('Geçersiz PDF parçası.');
    const params = new URL(req.url).searchParams;
    const thread = id.parse(params.get('thread'));
    const docId = id.parse(params.get('docId'));
    const index = Number(z.string().regex(/^[012]$/).parse(params.get('part')));
    const personal = req.headers.get('x-lexlieu-local') === 'member';
    const access = personal ? await personalAccess() : await requireInternalOfficeUser();
    if (!access.ok) return fail(access.message, access.status);
    if (access.userId !== req.headers.get('x-document-owner')) return fail('Hesap değişti.', 403);
    const scope = { owner: access.userId, bureau: access.bureauId, thread, id: docId };
    const db = createClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL!, serverEnv.SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const table = db.from(personal ? 'hai_personal_documents' : 'hai_documents');
    const { data } = await table.select('content,created_at').match(scope).eq('name','Belge.pdf').single();
    if (!data || !(Date.parse(data.created_at) > Date.now() - 15 * 60000)) return fail('Belge bulunamadı.', 404);
    const complete = await writePdf(scope, data.content, index, await req.blob());
    if (complete) {
      await table.update({content: data.content.replace(/:pending$/, ':ready')})
        .match({...scope, content: data.content}).select('id').single().throwOnError();
    }
    return json({complete});
  } catch {
    return fail('PDF kaydedilemedi.', 503);
  }
}

export async function POST(req: Request) {
  try {
    if (
      !req.headers.get('content-type')?.includes('application/json') ||
      Number(req.headers.get('content-length')) > 500000
    )
      return fail('İstek biçimi veya boyutu uygun değil.');
    const personal = req.headers.get('x-lexlieu-local') === 'member';
    const access = personal ? await personalAccess() : await requireInternalOfficeUser();
    if (!access.ok) return fail(access.message, access.status);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail('Alanları ve anonim içerik onayını kontrol edin.');
    if(parsed.data.action==='ask'&&process.env.NOBLERAI_ENABLED==='false')return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.',503);
    if (parsed.data.action === 'ask' && !(await admitsQuestion(req)))
      return fail('Çok sık soru gönderildi. Bir dakika sonra tekrar deneyin.', 429);
    if (parsed.data.action === 'ask' && !(await challenge(req,access.userId)))
      return fail('Güvenlik kontrolü başarısız. Tekrar deneyin.', 403);
    const body = parsed.data,
      owner = access.userId,
      bureau = access.bureauId;
    if (body.action === 'consent') {
      const { data, error } = await access.supabase.auth.updateUser({ data: { noblerai_v1: body.backup } });
      if (error || data.user?.id !== owner || data.user.user_metadata?.noblerai_v1 !== body.backup)
        return fail('Tercih kaydedilemedi. Lütfen yeniden deneyin.', 503);
      return json({ ok: true });
    }
    const admin = (process.env.HUKUK_AI_ADMIN_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .includes(owner);
    const db = createClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL!, serverEnv.SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const scope = { owner, bureau };
    const limits = async () => {
      const { data, error } = await db.from('hai_limits').select('daily,rpm').eq('id', 1).single();
      if (error) throw error;
      return {
        daily: data.daily ?? bounded(process.env.AI_DAILY_USER_LIMIT, 10, 1000),
        rpm: data.rpm ?? bounded(process.env.AI_USER_REQUESTS_PER_MINUTE, 3, 60),
      };
    };
    if (body.action === 'admin') {
      if (!admin) return fail('Yönetim yetkiniz yok.', 403);
      if (body.provider && body.enabled !== undefined)
        await db
          .from('hai_health')
          .update({ enabled: body.enabled })
          .eq('provider', body.provider)
          .throwOnError();
      if (body.daily && body.rpm)
        await db.from('hai_limits').update({ daily: body.daily, rpm: body.rpm }).eq('id', 1).throwOnError();
      const [health, usage, config] = await Promise.all([
        db.from('hai_health').select('*').throwOnError(),
        db
          .from('hai_usage')
          .select('state,provider,tokens_in,tokens_out,first_ms,elapsed_ms,fallbacks')
          .eq('day', day())
          .limit(1000)
          .throwOnError(),
        limits(),
      ]);
      const rows = usage.data ?? [];
      return json({
        config,
        stats: rows,
        health: providers().map((p) => ({
          ...health.data?.find((h) => h.provider === p.id),
          ready: p.ready,
          model: p.model,
        })),
      });
    }
    if (body.action === 'list') return json(await historyState(db, personal, owner, bureau, access.nobleraiChoice));
    if (body.action === 'keep') {
      if (body.turns.some((t) => sensitive(t.question) || sanitize(t.question) !== t.question))
        return fail(warning);
      const id = crypto.randomUUID();
      const threads = db.from(personal ? 'hai_personal_threads' : 'hai_threads');
      await threads.insert({ ...scope, id, title: body.turns[0].question.slice(0, 68) }).throwOnError();
      const { error } = await db.from(personal ? 'hai_personal_turns' : 'hai_turns').insert(
        body.turns.map((t, i) => ({
          ...scope,
          ...t,
          thread: id,
          id: crypto.randomUUID(),
          state: 'done',
          created_at: new Date(Date.now() - body.turns.length + i).toISOString(),
        })),
      );
      if (error) {
        await threads.delete().match({ ...scope, id });
        throw error;
      }
      return json({ id });
    }
    if (body.action === 'feedback') {
      await db
        .from(personal ? 'hai_personal_turns' : 'hai_turns')
        .update({ feedback: body.value, feedback_reason:body.value===-1?body.reason||'Diğer':null, feedback_at:new Date().toISOString() })
        .match({ ...scope, id: body.turn })
        .select('id')
        .single()
        .throwOnError();
      return json({ ok: true });
    }
    if (body.action === 'delete' || body.action === 'update') {
      if (
        body.action === 'update' &&
        body.changes.title &&
        (sensitive(body.changes.title) || sanitize(body.changes.title) !== body.changes.title)
      )
        return fail(warning);
      const table = db.from(personal ? 'hai_personal_threads' : 'hai_threads');
      if (body.action === 'delete') {
        const match = { ...scope, thread: body.thread };
        const {data} = await db.from(personal ? 'hai_personal_documents' : 'hai_documents')
          .select('id,content').match(match).eq('name','Belge.pdf').like('content','noblerai:aw1:%').throwOnError();
        for (const row of data) await removeAttachment({...match, id: row.id}, row.content);
      }
      await (body.action === 'delete' ? table.delete() : table.update(body.changes))
        .match({ ...scope, id: body.thread })
        .select('id')
        .single()
        .throwOnError();
      return json({ ok: true });
    }
    const thread = body.thread || crypto.randomUUID(),
      match = { ...scope, thread };
    if (body.thread) {
      const exists = await db
        .from(personal ? 'hai_personal_threads' : 'hai_threads')
        .select('id')
        .match({ ...scope, id: thread })
        .maybeSingle();
      if (!exists.data) return fail('Sohbet bulunamadı.', 404);
    }
    if (body.action === 'pdf') {
      const scoped = { ...match, id: body.docId };
      const {data} = await db.from(personal ? 'hai_personal_documents' : 'hai_documents')
        .select('content').match(scoped).eq('name','Belge.pdf').single();
      if (!data || !reference(data.content)?.ready) return fail('PDF bulunamadı.', 404);
      const pdf = await readPdf(scoped, data.content);
      return new Response(pdf.stream(), {headers: {
        'Cache-Control': 'private, no-store', 'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Belge.pdf"', 'X-Content-Type-Options': 'nosniff',
      }});
    }
    if (body.action === 'open') {
      const [turns, docs, originals] = await Promise.all([
        db
          .from(personal ? 'hai_personal_turns' : 'hai_turns')
          .select('id,question,answer,mode,state,feedback,sources')
          .match(match)
          .order('created_at')
          .throwOnError(),
        db
          .from(personal ? 'hai_personal_documents' : 'hai_documents')
          .select('id,name')
          .match(match)
          .order('created_at', { ascending: false })
          .throwOnError(),
        db.from(personal ? 'hai_personal_documents' : 'hai_documents')
          .select('id').match(match).eq('name','Belge.pdf').like('content','noblerai:aw1:%:ready').throwOnError(),
      ]);
      const pdfIds = new Set(originals.data.map(row => row.id));
      return json({ turns: turns.data, docs: docs.data.map(row => ({...row, pdf: pdfIds.has(row.id)})) });
    }
    const question = sanitize(body.question);
    let doc = sanitize(body.document?.content || '');
    if (
      !!reference(doc) || blocked(question,body.confirmNames) ||
      sensitive(doc) ||
      question !== body.question ||
      doc !== (body.document?.content || '')
    )
      return fail(warning);
    if (body.docId && !doc) {
      const saved = await db
        .from(personal ? 'hai_personal_documents' : 'hai_documents')
        .select('content')
        .match({ ...match, id: body.docId })
        .single();
      if (!saved.data) return fail('Belge kullanılamıyor.');
      doc = await readText({...match, id: body.docId}, saved.data.content);
      if (sanitize(doc) !== doc || sensitive(doc)) return fail('Belge kullanılamıyor.');
    }
    if(injection(question+'\n'+doc))return fail(refusal);
    const [config, health, history] = await Promise.all([
      limits(),
      db.from('hai_health').select('*').throwOnError(),
      db
        .from(personal ? 'hai_personal_turns' : 'hai_turns')
        .select('question,answer,state')
        .match(match)
        .order('created_at', { ascending: false })
        .limit(24)
        .throwOnError(),
    ]);
    const gate=await meter(db,req,owner);
    if(gate==='rate')return fail('Dakikalık veya günlük güvenlik sınırına ulaştınız. Daha sonra tekrar deneyin.',429);
    if(gate==='budget')return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.',503);
    const { data: slot, error } = await db.rpc('hai_reserve', {
      who: owner,
      rid: body.request,
      daily_limit: dailyQuota(owner, config.daily),
      rpm_limit: config.rpm,
    });
    if (error) throw error;
    if (slot !== 'ok')
      return fail(
        slot === 'daily'
          ? 'Günlük soru hakkınız doldu.'
          : slot === 'busy'
            ? 'Devam eden bir yanıtınız var.'
            : slot === 'duplicate'
              ? 'Bu istek daha önce işlendi.'
              : 'Dakikalık sınıra ulaştınız. Biraz bekleyin.',
        429,
      );
    const abort = new AbortController();
    const signal = AbortSignal.any([req.signal, abort.signal]);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      cancel() {
        abort.abort();
      },
      async start(controller) {
        const start = Date.now();
        function send(data: unknown) {
          if (!signal.aborted) controller.enqueue(encoder.encode('data: ' + JSON.stringify(data) + '\n\n'));
        }
        const updates: Health[] = [];
        try {
          const deadline=!doc && body.mode!==modes[3] && appealDeadline(question,history.data?.find(t=>t.state==='done'));
          // Yalnız madde metnini soran soru yapay zekâya gitmez.
          const article = doc ? null : await articleAnswer(question);
          const found = await lawContext(deadline ? 'Kabahatler Kanunu m. 27' : question, doc);
          const identity = article?.answer || deadline || (!doc && body.mode === modes[0] ? (localAnswer(question) || introduction(question)) : null);
          const sources = article ? article.sources : found.sources.length ? found.sources :
            !identity && ['İçtihat araştır', 'Mevzuat incele', 'Hukuki soru sor'].includes(body.mode) && !doc
              ? await lookup(question, signal)
              : [];
          const prior = [...(history.data ?? [])]
            .reverse()
            .filter((t) => !sensitive(t.question) && !injection(t.question+'\n'+t.answer))
            .map((t) => ({
              ...t,
              question: sanitize(t.question),
              answer: sanitize(t.answer)
                .split('\n')
                .filter((line: string) => !sensitive(line))
                .join('\n'),
            }));

          const result = identity
            ? { state: 'done', answer: identity, fallbacks: 0, first_ms: 0, reason: undefined }
            : await withRetries((retrySignal) => generate(
                context(prior, question, body.mode, doc, sources, found.law),
                !!doc,
                health.data || [],
                retrySignal,
                () => {},
                (h) => updates.push(h),
                writingTask(question, body.mode, !!doc),
                history.data?.find((t) => t.state === 'done')?.answer.match(/\S+/g)?.length ?? 0,
                body.backup && access.nobleraiChoice === true && !doc ? backupPrompt(question, found.law) : null,
              ), signal);
          result.answer = groundPetition(groundTags(formatReview(article ? result.answer : result.answer.replaceAll(lawNote, '')), [doc, question, ...prior.flatMap((t) => [t.question, t.answer])]), writingTask(question, body.mode, !!doc), doc, [question, ...prior.map((t) => t.question)]);
          if(result.answer)send({token:result.answer});
          const payload = {
            ...match,
            ...result,
            id: body.request,
            fresh: !body.thread,
            question,
            mode: body.mode,
            sources,
            elapsed_ms: Date.now() - start,
            document: body.document
              ? {
                  name:
                    'Belge.' +
                    (body.document.name
                      .split('.')
                      .pop()
                      ?.toLowerCase()
                      .replace(/[^a-z]/g, '')
                      .slice(0, 5) || 'txt'),
                  content: doc,
                }
              : undefined,
          };
          if (payload.document?.name === 'Belge.pdf' && (result.state === 'done' || result.state === 'partial')) {
            try {
              payload.document.content = await saveText({...match, id: body.request}, doc, body.document?.originalPdfBytes);
            } catch {
              // Keep the completed conversation without silently persisting PDF data elsewhere.
              payload.document = undefined;
            }
          }
          const [finish] = await Promise.all([
            db.rpc(personal ? 'hai_personal_finish' : 'hai_finish', { payload }),
            ...updates.map(({ provider, cooldown, reason, remaining, last_ok }) =>
              db
                .from('hai_health')
                .update({ cooldown, reason, remaining, last_ok, updated_at: new Date().toISOString() })
                .eq('provider', provider),
            ),
          ]);
          if (finish.error) throw finish.error;
          if(!body.thread && result.state==='done'){
            await db.from(personal?'hai_personal_threads':'hai_threads')
              .update({title:threadTitle(question,result.answer,body.mode)}).match({...scope,id:thread});
          }
          if (result.state === 'failed')
            send({
              error:
                result.reason === 'blocked'
                  ? 'İstek reddedildi. Sorunuzu yeniden düzenleyin.'
                  : result.reason === 'timeout'
                    ? 'Yanıt gecikti. Sorunuz yazı alanında, yeniden gönderebilirsiniz. Günlük hakkınız korunuyor.'
                    : result.reason === 'daily' || result.reason === 'rate'
                      ? 'Hizmetin istek sınırına ulaşıldı. Lütfen daha sonra tekrar deneyin. Günlük hakkınız korunuyor.'
                      : 'Şu anda yanıt alınamadı. Sorunuzu tekrar gönderebilirsiniz. Günlük hakkınız korunuyor.',
            });
          else send({ thread, state: result.state, sources, attachmentFailed: !!body.document && !payload.document });
        } catch {
          await db
            .from('hai_usage')
            .update({ state: 'failed', reason: 'storage' })
            .match({ id: body.request, owner, state: 'active' });
          send({ error: 'İşlem tamamlanamadı. Sohbet geçmişini kontrol edin.' });
        } finally {
          if (!signal.aborted) controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private,no-store,no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch {
    return fail(databaseError, 503);
  }
}

async function personalAccess() {
  const supabase = await sessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !personalMember(user))
    return { ok: false as const, status: 401, message: 'Oturum bulunamadı.' };
  return {
    ok: true as const,
    userId: user.id,
    bureauId: user.id,
    supabase,
    nobleraiChoice: user.user_metadata?.noblerai_v1,
  };
}
