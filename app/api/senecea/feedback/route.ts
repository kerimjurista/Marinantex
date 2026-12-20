import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveBureauContext } from '@/app/api/senecea/_lib/bureau-context';
import { validateMatterScope } from '@/app/api/senecea/_lib/matter-policy';
import { createAdminClient } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';

const requestSchema = z.object({
  thread_id: z.string().uuid(),
  message_id: z.string().uuid(),
  reaction: z.enum(['like', 'dislike']),
  reason_code: z.string().trim().min(1).max(64).optional(),
  complaint_text: z.string().trim().min(5).max(2000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

function logRouteException(route: string, method: string, error: unknown): void {
  console.error(
    JSON.stringify({
      event: 'senecea_route_exception',
      route,
      method,
      error: error instanceof Error ? error.message : 'unknown_error',
    }),
  );
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Request body JSON formatinda olmali.' }, { status: 400 });
    }

    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(' ') },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    let context;
    try {
      context = await resolveBureauContext(supabase, { requireClaimMatch: true });
    } catch {
      return NextResponse.json({ error: 'Oturum bulunamadi.' }, { status: 401 });
    }
    if (!context.bureauId) {
      return NextResponse.json({ error: 'Buro baglami bulunamadi.' }, { status: 401 });
    }

    const { userId, bureauId } = context;
    const { data: thread, error: threadError } = await supabase
      .from('ai_threads')
      .select('id, case_id')
      .eq('id', parsed.data.thread_id)
      .eq('user_id', userId)
      .eq('bureau_id', bureauId)
      .maybeSingle();

    if (threadError) {
      return NextResponse.json({ error: 'Thread dogrulanamadi.' }, { status: 503 });
    }
    if (!thread) {
      return NextResponse.json({ error: 'Thread bulunamadi veya erisim yetkiniz yok.' }, { status: 404 });
    }

    const matterScopeError = validateMatterScope({
      headers: req.headers,
      resourceMatterId: thread.case_id,
      route: '/api/senecea/feedback',
    });
    if (matterScopeError) {
      return matterScopeError;
    }

    const { data: message, error: messageError } = await supabase
      .from('ai_messages')
      .select('id, role, bureau_id, content, model_used, created_at')
      .eq('id', parsed.data.message_id)
      .eq('thread_id', parsed.data.thread_id)
      .maybeSingle();

    if (messageError) {
      return NextResponse.json({ error: 'Mesaj dogrulanamadi.' }, { status: 503 });
    }
    if (!message || message.bureau_id !== bureauId) {
      return NextResponse.json({ error: 'Mesaj bulunamadi.' }, { status: 404 });
    }
    if (message.role !== 'assistant') {
      return NextResponse.json({ error: 'Sadece AI mesajlari icin geri bildirim alinabilir.' }, { status: 400 });
    }

    const reasonCode = parsed.data.reaction === 'dislike'
      ? (parsed.data.reason_code ?? null)
      : null;
    const complaintText = parsed.data.reaction === 'dislike'
      ? (parsed.data.complaint_text?.trim() || null)
      : null;

    if (reasonCode === 'diger' && !complaintText) {
      return NextResponse.json(
        { error: '"Diger" secildiginde aciklama yazmak zorunludur.' },
        { status: 400 },
      );
    }

    const feedbackMetadata = {
      source: 'senecea_chat',
      complaint_text: complaintText,
      ...(parsed.data.metadata ?? {}),
    };

    const { error: upsertError } = await supabase
      .from('ai_message_feedback')
      .upsert(
        {
          bureau_id: bureauId,
          user_id: userId,
          thread_id: parsed.data.thread_id,
          message_id: parsed.data.message_id,
          reaction: parsed.data.reaction,
          reason_code: reasonCode,
          metadata: feedbackMetadata,
        },
        { onConflict: 'user_id,message_id' },
      );

    if (upsertError) {
      return NextResponse.json({ error: 'Geri bildirim kaydedilemedi.' }, { status: 503 });
    }

    const queryFromMetadata =
      typeof parsed.data.metadata?.query_text === 'string'
        ? parsed.data.metadata.query_text.trim()
        : '';
    let queryText = queryFromMetadata;
    const allowTrainingUse = parsed.data.metadata?.privacy_allow_training_use === true;
    const allowExternalTransfer = parsed.data.metadata?.privacy_allow_external_transfer === true;

    if (!queryText) {
      const { data: userMessageCandidate } = await supabase
        .from('ai_messages')
        .select('content')
        .eq('thread_id', parsed.data.thread_id)
        .eq('bureau_id', bureauId)
        .eq('role', 'user')
        .lte('created_at', String(message.created_at))
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      queryText = userMessageCandidate?.content?.trim() ?? '';
    }

    if (allowTrainingUse && allowExternalTransfer) {
      try {
        const admin = createAdminClient();
        const reasons = [
          `reaction:${parsed.data.reaction}`,
          reasonCode ? `reason:${reasonCode}` : null,
          complaintText ? 'complaint_text' : null,
        ].filter((value): value is string => Boolean(value));

        const { error: datasetError } = await admin
          .from('rag_v3_feedback_examples')
          .insert({
            bureau_id: bureauId,
            query_text: queryText || '(query_missing)',
            answer_text: String(message.content ?? '').trim() || '(answer_missing)',
            response_status: 'ok',
            reasons,
            fingerprint: {
              model_used: message.model_used ?? null,
            },
            citations: [],
            metadata: {
              source: 'senecea_chat_feedback',
              thread_id: parsed.data.thread_id,
              message_id: parsed.data.message_id,
              reaction: parsed.data.reaction,
              reason_code: reasonCode,
              complaint_text: complaintText,
              user_id: userId,
              route: '/api/senecea/feedback',
            },
          });

        // Table may not exist in every environment; feedback upsert above is the primary store.
        if (datasetError && datasetError.code !== '42P01') {
          logRouteException('/api/senecea/feedback', 'POST_DATASET', datasetError);
        }
      } catch {
        // Admin key may be unavailable in some environments; no-op for dataset mirror.
      }
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    logRouteException('/api/senecea/feedback', 'POST', error);
    return NextResponse.json({ error: 'Feedback istegi islenemedi.' }, { status: 503 });
  }
}
