import { NextResponse } from 'next/server';
import { resolveBureauContext } from '@/app/api/senecea/_lib/bureau-context';
import { resolveRequestedMatterId } from '@/app/api/senecea/_lib/matter-policy';
import { createClient } from '@/utils/supabase/server';

type ThreadRow = {
  id: string;
  case_id: string | null;
  chat_mode: string;
  title: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
};

type MessageRow = {
  thread_id: string;
  role: string;
  content: string;
  created_at: string;
};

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

export async function GET(request: Request) {
  try {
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

    const { searchParams } = new URL(request.url);
    const limitRaw = Number.parseInt(searchParams.get('limit') ?? '20', 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 50) : 20;
    const requestedMatterId = resolveRequestedMatterId(request.headers);

    let query = supabase
      .from('ai_threads')
      .select('id, case_id, chat_mode, title, last_message_at, created_at, updated_at')
      .eq('user_id', context.userId)
      .eq('bureau_id', context.bureauId)
      .order('last_message_at', { ascending: false })
      .limit(limit);

    if (requestedMatterId) {
      query = query.eq('case_id', requestedMatterId);
    }

    const { data: threadRows, error: threadError } = await query;
    if (threadError) {
      return NextResponse.json({ error: 'Sohbet listesi okunamadi.' }, { status: 503 });
    }

    const threads = (threadRows ?? []) as ThreadRow[];
    if (threads.length === 0) {
      return NextResponse.json({ items: [] }, { status: 200 });
    }

    const threadIds = threads.map((item) => item.id);
    const messageLimit = Math.min(Math.max(threadIds.length * 10, 40), 600);
    const { data: messageRows, error: messageError } = await supabase
      .from('ai_messages')
      .select('thread_id, role, content, created_at')
      .in('thread_id', threadIds)
      .eq('bureau_id', context.bureauId)
      .order('created_at', { ascending: false })
      .limit(messageLimit);

    if (messageError) {
      return NextResponse.json({ error: 'Sohbet mesaj ozetleri okunamadi.' }, { status: 503 });
    }

    const latestUserByThread = new Map<string, MessageRow>();
    const latestAssistantByThread = new Map<string, MessageRow>();
    const messageCountByThread = new Map<string, number>();

    for (const row of (messageRows ?? []) as MessageRow[]) {
      messageCountByThread.set(row.thread_id, (messageCountByThread.get(row.thread_id) ?? 0) + 1);
      if (row.role === 'user' && !latestUserByThread.has(row.thread_id)) {
        latestUserByThread.set(row.thread_id, row);
      }
      if (row.role === 'assistant' && !latestAssistantByThread.has(row.thread_id)) {
        latestAssistantByThread.set(row.thread_id, row);
      }
    }

    const items = threads.map((thread) => {
      const latestUser = latestUserByThread.get(thread.id);
      const latestAssistant = latestAssistantByThread.get(thread.id);
      const fallbackTitle = latestUser?.content?.trim().slice(0, 80) || 'Yeni Sohbet';
      return {
        id: thread.id,
        title: (thread.title?.trim() || fallbackTitle).slice(0, 120),
        case_id: thread.case_id,
        chat_mode: thread.chat_mode,
        last_message_at: thread.last_message_at,
        created_at: thread.created_at,
        updated_at: thread.updated_at,
        latest_user_message: latestUser?.content?.trim().slice(0, 240) ?? '',
        latest_assistant_message: latestAssistant?.content?.trim().slice(0, 240) ?? '',
        message_count: messageCountByThread.get(thread.id) ?? 0,
      };
    });

    return NextResponse.json({ items }, { status: 200 });
  } catch (error) {
    logRouteException('/api/senecea/threads', 'GET', error);
    return NextResponse.json({ error: 'Sohbet listesi istegi islenemedi.' }, { status: 503 });
  }
}
