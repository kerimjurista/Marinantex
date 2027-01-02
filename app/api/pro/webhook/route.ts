import { createAdminClient } from '@/utils/supabase/admin';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import type { ProRow } from '@/lib/pro';
import { payOpen, syncMember } from '@/lib/pro-pay.server';
import { PRO_COLUMNS } from '@/lib/pro.server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Yenileme bildirimi. Yalnız "bu aboneliğe yeniden bak" demektir; durum ve tutar hizmetten okunur, bu yüzden sahte bildirim hiçbir şeyi değiştiremez. */
export async function POST(request: Request) {
  if (!payOpen() || Number(request.headers.get('content-length')) > 10_000) return new Response(null, { status: 404 });
  try {
    const subscription = String(((await request.json().catch(() => null)) as { subscriptionReferenceCode?: unknown } | null)?.subscriptionReferenceCode ?? '');
    if (!/^[\w-]{8,80}$/.test(subscription)) return new Response(null, { status: 400 });
    const { data, error } = await createAdminClient().from('pro_members').select(PRO_COLUMNS).eq('subscription', subscription).maybeSingle();
    if (error) throw error;
    // Tanınmayan abonelik: ilk ödeme, dönüş sayfasında veya günlük işte yazılır.
    if (!data) return Response.json({ ok: true });
    if (!(await checkDistributedRateLimit({ key: 'pro-bildirim:' + subscription, limit: 30, windowMs: 3_600_000 })).allowed) return new Response(null, { status: 429 });
    await syncMember(data as ProRow);
    return Response.json({ ok: true });
  } catch {
    // Hizmet, 2xx almadığı bildirimi yeniden gönderir.
    return new Response(null, { status: 503 });
  }
}
