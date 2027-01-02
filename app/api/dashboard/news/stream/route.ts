import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { gazetteDateAllowed, loadGazetteDay, loadGazetteExcerpts, loadGazetteSummaries, prepareGazette } from '@/lib/news/gazette';
import { buildDashboardNewsPayload, getPreparedNewsSnapshot, isShareable } from '@/lib/news/live-stream';
import type { DashboardCaseLite } from '@/lib/news/types';
import { createClient } from '@/utils/supabase/server';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

const querySchema = z.object({
  limit: z.coerce.number().int().min(10).max(200).default(80),
});

export const dynamic = 'force-dynamic';
export const revalidate = 0;
// Resmî Gazete özetinin ilk hazırlanışı belgeleri okuduğu için uzun sürer.
export const maxDuration = 60;

const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
// Kaynak taraması birkaç saniye sürer. Sonuç sunucular arasında paylaşılır: 5 dakikayı geçince
// eldeki akış hemen gösterilir, yenisi arka planda hazırlanır. İçinde kullanıcı verisi yoktur.
const sharedSnapshot = unstable_cache(
  async () => {
    const snapshot = await getPreparedNewsSnapshot();
    // Hata, eldeki eski akışın korunmasını sağlar.
    if (!isShareable(snapshot)) throw new Error('incomplete news snapshot');
    return snapshot;
  },
  ['dashboard-news-snapshot-v2'],
  { revalidate: 300 },
);
async function loadSnapshot() {
  const snapshot = await sharedSnapshot().catch(() => null);
  return snapshot && Date.now() - Date.parse(snapshot.generatedAt) < SNAPSHOT_MAX_AGE_MS ? snapshot : null;
}

function normalizeCaseTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter((entry) => entry.length > 0);
}

async function loadActiveCasesForCurrentUser(supabase: Awaited<ReturnType<typeof createClient>>): Promise<DashboardCaseLite[]> {
  try {
    const result = await supabase
      .from('cases')
      .select('id, title, file_no, client_display_name, tags, status, updated_at')
      .in('status', ['open', 'in_progress'])
      .order('updated_at', { ascending: false })
      .limit(180);

    if (result.error || !result.data) {
      return [];
    }

    return result.data
      .map((row) => ({
        id: row.id,
        title: row.title,
        fileNo: row.file_no ?? null,
        clientDisplayName: row.client_display_name ?? null,
        tags: normalizeCaseTags(row.tags),
        status: row.status as DashboardCaseLite['status'],
      }))
      .filter((row) => row.id.length > 0 && row.title.length > 0);
  } catch {
    return [];
  }
}

const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

/** Haber akışının Resmî Gazete bölümü: ?gazete=son veya ?gazete=2027-01-02, içerik: liste, alinti, ozet. Sabah görevi: hazirla. */
async function gazetteResponse(params: URLSearchParams) {
  const date = params.get('gazete');
  const part = params.get('icerik') ?? 'liste';
  if (!date || (date !== 'son' && !gazetteDateAllowed(date)) || !['liste', 'alinti', 'ozet', 'hazirla'].includes(part)) {
    return Response.json({ error: 'Bu tarihin Resmî Gazetesi burada açılamıyor.' }, { status: 400 });
  }
  try {
    if (part === 'hazirla') {
      await prepareGazette();
      return Response.json({ ok: true }, NO_STORE);
    }
    const day = await loadGazetteDay(date === 'son' ? null : date);
    if (part === 'liste') return Response.json({ day }, NO_STORE);
    return Response.json({ notes: !day ? {} : part === 'alinti' ? await loadGazetteExcerpts(day) : await loadGazetteSummaries(day) }, NO_STORE);
  } catch {
    return Response.json({ error: 'Resmî Gazete sitesine şu anda ulaşılamıyor.' }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const access = request.headers.get("x-lexlieu-local") ? null : await requireInternalOfficeUser();
  if (access && !access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  try {
    const url = new URL(request.url);
    if (url.searchParams.has('gazete')) return await gazetteResponse(url.searchParams);
    const parsed = querySchema.safeParse({
      limit: url.searchParams.get('limit') ?? undefined,
    });

    if (!parsed.success) {
      return Response.json({ error: 'Geçersiz sorgu parametresi.' }, { status: 400 });
    }

    const [activeCases, snapshot] = await Promise.all([
      access ? loadActiveCasesForCurrentUser(access.supabase) : [],
      loadSnapshot(),
    ]);
    const payload = await buildDashboardNewsPayload({
      activeCases,
      limit: parsed.data.limit,
      snapshot,
    });

    if (!payload.items.length && !payload.sources.some(source => source.success)) {
      return Response.json({ error: 'Haber kaynaklarına şu anda ulaşılamıyor. Lütfen tekrar deneyin.' }, { status: 503 });
    }
    return Response.json(payload, {headers:{'Cache-Control':'private, no-store'}});
  } catch {
    const message = 'Haber akışı oluşturulamadı. Lütfen tekrar deneyin.';
    return Response.json({ error: message }, { status: 500 });
  }
}
