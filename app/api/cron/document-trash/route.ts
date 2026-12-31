import { purgeExpired } from '@/lib/dashboard/document-trash';
import { purgeExpiredUdf } from '@/lib/udf/account-trash.server';
import { newsletterUpkeep } from '@/lib/site/newsletter.server';
import { createAdminClient } from '@/utils/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Vercel her gün çağırır (vercel.json). İstekten hiçbir değer okumaz ve yalnızca süresi zaten dolmuş belgeleri
 * siler, yarım kalmış e-bülten gönderimini sürdürür; başkası çağırsa da sonuç değişmez. CRON_SECRET tanımlanırsa Vercel'in gönderdiği anahtar da aranır.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Yetkisiz.' }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const [{ failed }, udfDone] = await Promise.all([purgeExpired(admin), purgeExpiredUdf(admin)]);
    // Belgeler önce temizlenir; bülten işi aksarsa onları etkilemez.
    const mailDone = await newsletterUpkeep(Date.now() + 25_000).catch(() => false);
    if (!mailDone) console.error('site_newsletter_upkeep_failed');
    if (!failed && udfDone) return Response.json({ ok: true });
    console.error('document_trash_purge_failed', failed);
  } catch {
    console.error('document_trash_purge_unavailable');
  }
  return Response.json({ ok: false }, { status: 503 });
}
