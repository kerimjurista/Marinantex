import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

const TABLE = 'office_news_interactions';
const MAX_IDS = 200;

const postSchema = z.object({
  newsId: z.string().min(3).max(180),
  action: z.enum(['mark_read', 'mark_unread', 'mark_saved', 'mark_unsaved', 'mark_shared']),
  // Kaydedilen haber akıştan çıksa da listede kalsın diye saklanır.
  news: z
    .object({
      title: z.string().trim().min(1).max(500),
      source: z.string().trim().min(1).max(200),
      sourceUrl: z.string().url().startsWith('https://').max(1000),
    })
    .optional(),
});

/** İstenen haberlerin okundu ve kayıt durumu ile kişinin kaydettiği haberler. */
export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });

  const ids = (new URL(request.url).searchParams.get('ids') ?? '').split(',').map((id) => id.trim()).filter(Boolean).slice(0, MAX_IDS);
  const mine = () => access.supabase.from(TABLE);
  const [states, saved] = await Promise.all([
    ids.length ? mine().select('news_id, is_read, is_saved').eq('user_id', access.userId).in('news_id', ids) : { data: [], error: null },
    mine()
      .select('news_id, title, source, source_url')
      .eq('user_id', access.userId)
      .eq('is_saved', true)
      .not('source_url', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(100),
  ]);
  if (states.error || saved.error) return Response.json({ error: 'Okundu ve kayıt durumu alınamadı.' }, { status: 503 });

  return Response.json({
    states: Object.fromEntries((states.data ?? []).map((row) => [row.news_id, { isRead: row.is_read, isSaved: row.is_saved }])),
    saved: (saved.data ?? []).map((row) => ({ id: row.news_id, title: row.title, source: row.source, sourceUrl: row.source_url })),
  });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });

  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Geçersiz etkileşim verisi.' }, { status: 400 });
  const { newsId, action, news } = parsed.data;

  const now = new Date().toISOString();
  let change: Record<string, unknown>;
  if (action === 'mark_shared') {
    const previous = await access.supabase.from(TABLE).select('share_count').eq('user_id', access.userId).eq('news_id', newsId).maybeSingle();
    if (previous.error) return Response.json({ error: 'Haber durumu kaydedilemedi.' }, { status: 503 });
    change = { is_read: true, share_count: (previous.data?.share_count ?? 0) + 1, last_shared_at: now };
  } else if (action === 'mark_read' || action === 'mark_unread') {
    change = { is_read: action === 'mark_read' };
  } else {
    change = { is_saved: action === 'mark_saved' };
  }

  // Yalnızca gönderilen sütunlar değişir; okundu bilgisi kaydetmeyi, kaydetme okundu bilgisini bozmaz.
  const { data, error } = await access.supabase
    .from(TABLE)
    .upsert(
      {
        user_id: access.userId,
        news_id: newsId,
        ...change,
        ...(news && { title: news.title, source: news.source, source_url: news.sourceUrl }),
        updated_at: now,
      },
      { onConflict: 'user_id,news_id' },
    )
    .select('is_read, is_saved')
    .single();
  if (error || !data) return Response.json({ error: 'Haber durumu kaydedilemedi.' }, { status: 503 });
  return Response.json({ state: { newsId, isRead: data.is_read, isSaved: data.is_saved } });
}
