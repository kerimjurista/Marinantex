import { loadWords } from '@/lib/hukuk-ai/turkish';
import { reserveAssistant } from '@/lib/dashboard/document-storage';
import { maxPdf, reference, saveText, readText, writePdf, readPdf, removeAttachment } from '@/lib/hukuk-ai/documents.server';
import { PART_BYTES } from '@/lib/dashboard/document-parts';
import {appealDeadline} from '@/lib/hukuk-ai/laws';
import {articleAnswer,articleResponse,backupPrompt,lawContext,settleNotes} from '@/lib/mevzuat/articles.server';
import {branches,procedureNotes} from '@/lib/mevzuat/topics';
import {finishAnswer} from '@/lib/hukuk-ai/finish';
import {plainQuestion} from '@/lib/hukuk-ai/plain';
import {freeAnswer,injection,refusal,localAnswer,threadTitle} from '@/lib/hukuk-ai/guard';
import { admitsQuestion } from '@/lib/hukuk-ai/rate.server';
import type { Stage } from '@/lib/hukuk-ai/stage';

import { personalAccess } from '@/lib/hukuk-ai/personal-access.server';
import {challenge,meter} from '@/lib/hukuk-ai/meter.server';
import { historyState } from '@/lib/hukuk-ai/history.server';
import { inTrash, restoreThread, trashThread } from '@/lib/hukuk-ai/trash.server';
import { DAILY_QUESTIONS, MINUTE_REQUESTS, questionLimit, waitMessage } from '@/lib/hukuk-ai/limits';
import { isProOrFree } from '@/lib/pro.server';
import { dailyQuota, reserveLimit, secondsToWait, usedToday } from '@/lib/hukuk-ai/quota.server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { serverEnv } from '@/lib/config/env.server';
import { generate, withRetries, providers, bounded, quotaReset, usedBackup, type Health } from '@/lib/hukuk-ai/providers';
import {
  introduction,
  ownText, writingTask,
  context,
  plainContext,
  modes,
  type Source,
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
  z.object({ action: z.literal('removePdf'), thread: id, docId: id }),
  z.object({ action: z.literal('pdf'), thread: id, docId: id, part: z.number().int().min(0).max(2).optional() }),
  z.object({ action: z.literal('open'), thread: id }),
  /** Çöp kutusuna taşır; geri alma "restore", kalıcı silme "purge". */
  z.object({ action: z.literal('delete'), thread: id }),
  z.object({ action: z.literal('restore'), thread: id }),
  z.object({ action: z.literal('purge'), thread: id }),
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
    branch: z.enum(branches).default('Otomatik'),
    // "Müvekkile anlat": sadeleştirilecek yanıt; metni istekten değil kayıttan okunur.
    explain: id.optional(),
    anonymous: z.literal(true),
    backup: z.boolean().default(false),
  }),
  z.object({
    action: z.literal('admin'),
    provider: z.enum(['gemini', 'gemma', 'cloudflare']).optional(),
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
/** Yapay zekâsız yönlendirme, madde yanıtıyla aynı yoldan ve soru hakkı kullanmadan kaydedilir. */
const guided = (answer: string | null) => (answer ? { answer, sources: [] as Source[] } : null);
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
    await loadWords();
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
      const [{ data, error }, pro] = await Promise.all([db.from('hai_limits').select('daily,rpm').eq('id', 1).single(), isProOrFree(owner)]);
      if (error) throw error;
      return {
        daily: questionLimit(data.daily ?? bounded(process.env.AI_DAILY_USER_LIMIT, DAILY_QUESTIONS, 1000), pro),
        rpm: data.rpm ?? bounded(process.env.AI_USER_REQUESTS_PER_MINUTE, MINUTE_REQUESTS, 60),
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
          .select('*')
          .eq('day', day())
          .limit(1000)
          .throwOnError(),
        limits(),
      ]);
      const rows = (usage.data ?? []).map(({ state, provider, tokens_in, tokens_out, first_ms, elapsed_ms, fallbacks, fallback_reason }) =>
        ({ state, provider, tokens_in, tokens_out, first_ms, elapsed_ms, fallbacks, fallback_reason }));
      return json({
        config,
        stats: rows,
        health: providers().map((p) => ({
          ...health.data?.find((h) => h.provider === p.id),
          provider: p.id,
          listed: !!health.data?.some((h) => h.provider === p.id),
          ready: p.ready,
          model: p.model,
          reset: quotaReset(p.id),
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
    if (body.action === 'delete' || body.action === 'update' || body.action === 'restore' || body.action === 'purge') {
      const trashed = await inTrash(db, personal, scope, body.thread);
      if (trashed !== (body.action === 'restore' || body.action === 'purge')) return fail('Sohbet bulunamadı.', 404);
      if (body.action === 'restore') {
        await restoreThread(db, personal, scope, body.thread);
        return json({ ok: true });
      }
      if (
        body.action === 'update' &&
        body.changes.title &&
        (sensitive(body.changes.title) || sanitize(body.changes.title) !== body.changes.title)
      )
        return fail(warning);
      const table = db.from(personal ? 'hai_personal_threads' : 'hai_threads');
      if (body.action === 'delete') {
        const { data: own } = await table.select('id').match({ ...scope, id: body.thread }).maybeSingle().throwOnError();
        if (!own) return fail('Sohbet bulunamadı.', 404);
        await trashThread(db, personal, scope, body.thread);
        return json({ ok: true });
      }
      if (body.action === 'purge') {
        const match = { ...scope, thread: body.thread };
        const {data} = await db.from(personal ? 'hai_personal_documents' : 'hai_documents')
          .select('id,content').match(match).eq('name','Belge.pdf').like('content','noblerai:aw1:%').throwOnError();
        for (const row of data) await removeAttachment({...match, id: row.id}, row.content);
      }
      await (body.action === 'purge' ? table.delete() : table.update(body.changes))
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
      if (!exists.data || (await inTrash(db, personal, scope, thread))) return fail('Sohbet bulunamadı.', 404);
    }
    if (body.action === 'removePdf') {
      const scoped = {...match, id: body.docId};
      const table = db.from(personal ? 'hai_personal_documents' : 'hai_documents');
      const {data} = await table.select('content').match(scoped).eq('name','Belge.pdf').single();
      if (!data || !reference(data.content)) return fail('PDF eki bulunamadı.',404);
      await removeAttachment(scoped,data.content);
      await table.delete().match({...scoped,content:data.content}).select('id').single().throwOnError();
      return json({ok:true});
    }
    if (body.action === 'pdf') {
      const scoped = { ...match, id: body.docId };
      const {data} = await db.from(personal ? 'hai_personal_documents' : 'hai_documents')
        .select('content').match(scoped).eq('name','Belge.pdf').single();
      const ref = data && reference(data.content);
      if (!data || !ref?.ready || !ref.size) return fail('PDF bulunamadı.', 404);
      if (body.part !== undefined && body.part * PART_BYTES >= ref.size) return fail('Geçersiz PDF parçası.', 416);
      const pdf = await readPdf(scoped, data.content, body.part);
      if (body.part !== undefined) return new Response(pdf, {headers: {
        'Cache-Control': 'private, no-store', 'Content-Type': 'application/octet-stream',
        'X-Pdf-Size': String(ref.size), 'X-Pdf-Part': String(body.part),
        'Content-Length': String(pdf.size), 'X-Content-Type-Options': 'nosniff',
      }});
      return new Response(pdf.stream(), {headers: {
        'Cache-Control': 'private, no-store', 'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Belge.pdf"', 'X-Content-Type-Options': 'nosniff',
      }});
    }
    if (body.action === 'open') {
      const [turns, docs, originals] = await Promise.all([
        db
          .from(personal ? 'hai_personal_turns' : 'hai_turns')
          .select('id,question,answer,mode,state,feedback,sources,provider')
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
          .select('id,content').match(match).eq('name','Belge.pdf').like('content','noblerai:aw1:%').throwOnError(),
      ]);
      const pdfIds = new Map(originals.data.map(row => [row.id,reference(row.content)]));
      return json({ turns: turns.data.map(({ provider, ...turn }) => ({ ...turn, backup: usedBackup(provider) })), docs: docs.data.map(row => ({...row, pdf: !!pdfIds.get(row.id)?.ready, removable: !!pdfIds.get(row.id)})) });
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
    const [config, used, health, history] = await Promise.all([
      limits(),
      usedToday(db, owner),
      db.from('hai_health').select('*').throwOnError(),
      db
        .from(personal ? 'hai_personal_turns' : 'hai_turns')
        .select('question,answer,state')
        .match(match)
        .order('created_at', { ascending: false })
        .limit(24)
        .throwOnError(),
    ]);
    let explain: string | undefined;
    if (body.explain) {
      const saved = await db
        .from(personal ? 'hai_personal_turns' : 'hai_turns')
        .select('answer')
        .match({ ...match, id: body.explain, state: 'done' })
        .maybeSingle();
      explain = saved.data?.answer;
      if (!explain || question !== plainQuestion) return fail('Sadeleştirilecek yanıt bulunamadı.', 404);
      if (injection(explain)) return fail(refusal);
      doc = '';
    }
    const gate=await meter(db,req,owner);
    if(gate==='rate')return fail('Dakikalık veya günlük güvenlik sınırına ulaştınız. Daha sonra tekrar deneyin.',429);
    // Yalnız madde metnini soran soru yapay zekâya gitmez ve günlük haktan düşmez; istek sınırları yukarıda aynen uygulanır.
    const article = doc || explain ? null : await articleAnswer(question) ?? guided(freeAnswer(question, body.mode));
    if (article) {
      const threads = () => db.from(personal ? 'hai_personal_threads' : 'hai_threads');
      if (body.thread) await threads().update({ updated_at: new Date().toISOString() }).match({ ...scope, id: thread }).throwOnError();
      else await threads().insert({ ...scope, id: thread, title: threadTitle(question, article.answer, body.mode) }).throwOnError();
      const saved = await db.from(personal ? 'hai_personal_turns' : 'hai_turns').insert({
        ...match, id: body.request, question, answer: article.answer, mode: body.mode, state: 'done', sources: article.sources,
      });
      if (saved.error) {
        if (!body.thread) await threads().delete().match({ ...scope, id: thread });
        throw saved.error;
      }
      const frames = [{ token: article.answer }, { thread, state: 'done', sources: article.sources }];
      return new Response(frames.map((frame) => 'data: ' + JSON.stringify(frame) + '\n\n').join(''), {
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private,no-store' },
      });
    }
    if(gate==='budget')return fail('Noblerai şu an yoğun, lütfen daha sonra deneyin.',503);
    const hold = !explain && body.document?.name.toLowerCase().endsWith('.pdf')
      ? await reserveAssistant(db,owner,Buffer.byteLength(doc) + (body.document.originalPdfBytes ?? 0)) : null;
    if (hold?.error) return fail(hold.error,413);
    const { data: slot, error } = await db.rpc('hai_reserve', {
      who: owner,
      rid: body.request,
      daily_limit: reserveLimit(dailyQuota(owner, config.daily), used.edits),
      rpm_limit: config.rpm,
    });
    if (error || slot !== 'ok') await hold?.release();
    if (error) throw error;
    if (slot === 'rate') {
      const retryAfter = await secondsToWait(db, owner, config.rpm);
      return json({ error: waitMessage(retryAfter), retryAfter }, 429);
    }
    if (slot !== 'ok')
      return fail(
        slot === 'daily'
          ? 'Günlük soru hakkınız doldu.'
          : slot === 'busy'
            ? 'Devam eden bir yanıtınız var.'
            : 'Bu istek daha önce işlendi.',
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
          send({stage:'kaynak' satisfies Stage});
          const task = explain ? 'plain' : writingTask(question, body.mode, !!doc);
          const deadline=!doc && ['normal','legislation'].includes(task) && appealDeadline(question,history.data?.find(t=>t.state==='done'));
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
          const found = explain || ownText(task, question, doc) ? { law: [], sources: [] } : await lawContext(deadline ? 'Kabahatler Kanunu m. 27' : question, doc, body.branch, deadline ? [] : prior.filter((t) => t.state === 'done'));
          const identity = deadline || (!doc && !explain && body.mode === modes[0] ? (localAnswer(question) || introduction(question)) : null);
          const sources = found.sources.length ? found.sources :
            !identity && !explain && ['İçtihat araştır', 'Mevzuat incele', 'Hukuki soru sor'].includes(body.mode) && !doc
              ? await lookup(question, signal)
              : [];

          if (!identity) send({stage:'yazim' satisfies Stage});
          const result = identity
            ? { state: 'done', answer: identity, fallbacks: 0, first_ms: 0, reason: undefined }
            : await withRetries((retrySignal) => generate(
                explain ? plainContext(explain) : context(prior, question, body.mode, doc, sources, found.law, procedureNotes(question, doc, body.branch)),
                !!doc,
                health.data || [],
                retrySignal,
                () => {},
                (h) => updates.push(h),
                task,
                history.data?.find((t) => t.state === 'done')?.answer.match(/\S+/g)?.length ?? 0,
                body.backup && access.nobleraiChoice === true && !doc && !explain ? backupPrompt(question, found.law) : null,
              ), signal);
          if (result.answer) {
            if (!identity) send({stage:'denetim' satisfies Stage});
            result.answer = await settleNotes(finishAnswer({ raw: result.answer, task, question, doc, branch: body.branch, prior, explain }));
            // Sadeleştirmeden geriye metin kalmadıysa yanıt sayılmaz ve hak düşmez.
            if (!result.answer) Object.assign(result, { state: 'failed', reason: 'invalid' });
          }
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
            document: body.document && !explain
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
              if (!hold) throw Error('Alan ayrılmadı.');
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
          // Sütun henüz eklenmemişse yanıt etkilenmez; hata yalnız bu ayrıntının yazılmamasıdır.
          if ('fallback_reason' in result && result.fallback_reason)
            await db.from('hai_usage').update({ fallback_reason: result.fallback_reason }).match({ id: body.request, owner });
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
                      : /^http_5/.test(result.reason || '')
                        ? 'Yapay zekâ hizmeti şu an yoğun. Biraz sonra tekrar gönderebilirsiniz. Günlük hakkınız korunuyor.'
                      : 'Şu anda yanıt alınamadı. Sorunuzu tekrar gönderebilirsiniz. Günlük hakkınız korunuyor.',
            });
          else send({ thread, state: result.state, sources, backup: 'provider' in result && usedBackup(result.provider), attachmentFailed: !!body.document && !payload.document });
        } catch {
          await db
            .from('hai_usage')
            .update({ state: 'failed', reason: 'storage' })
            .match({ id: body.request, owner, state: 'active' });
          send({ error: 'İşlem tamamlanamadı. Sohbet geçmişini kontrol edin.' });
        } finally {
          await hold?.release();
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
