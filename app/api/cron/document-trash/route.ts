import { purgeExpired } from '@/lib/dashboard/document-trash';
import { purgeExpiredUdf } from '@/lib/udf/account-trash.server';
import { domainUpkeep } from '@/lib/site/domain.server';
import { proUpkeep } from '@/lib/pro-pay.server';
import { newsletterUpkeep } from '@/lib/site/newsletter.server';
import { contactUpkeep } from '@/lib/site/contact.server';
import { reportUpkeep } from '@/lib/site/report.server';
import { createAdminClient } from '@/utils/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Vercel her gün çağırır (vercel.json). İstekten hiçbir değer okumaz ve yalnızca süresi zaten dolmuş belgeleri
 * siler, yarım kalmış e-bülten gönderimini sürdürür, bağlı av.tr adreslerini denetler; başkası çağırsa da sonuç değişmez. CRON_SECRET tanımlanırsa Vercel'in gönderdiği anahtar da aranır.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Yetkisiz.' }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const [{ failed }, udfDone] = await Promise.all([purgeExpired(admin), purgeExpiredUdf(admin)]);
    // Üyelik önce okunur: yenilenen avukatın sitesi ücretsiz hâline düşmesin.
    if (!(await proUpkeep(Date.now() + 12_000).catch(() => false))) console.error('pro_upkeep_failed');
    // Belgeler önce temizlenir; bülten işi aksarsa onları etkilemez.
    const mailDone = await newsletterUpkeep(Date.now() + 15_000).catch(() => false);
    if (!mailDone) console.error('site_newsletter_upkeep_failed');
    if (!(await domainUpkeep(Date.now() + 12_000).catch(() => false))) console.error('site_domain_upkeep_failed');
    if (!(await reportUpkeep().catch(() => false))) console.error('site_report_upkeep_failed');
    if (!(await contactUpkeep().catch(() => false))) console.error('site_message_upkeep_failed');
    if (!failed && udfDone) return Response.json({ ok: true });
    console.error('document_trash_purge_failed', failed);
  } catch {
    console.error('document_trash_purge_unavailable');
  }
  return Response.json({ ok: false }, { status: 503 });
}
