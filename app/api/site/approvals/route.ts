import { z } from 'zod';
import { failure, reply } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { tellResult } from '@/lib/site/check-mail.server';
import { siteAdmin } from '@/lib/site/admin.server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { owner, refuse } = await siteAdmin();
    if (refuse) return refuse;
    const [checks, sites, reports] = await Promise.all([
      owner.db.from('lawyer_site_checks').select('owner, request, sent_at, approved, blocked_at, block_note').order('sent_at', { ascending: true }),
      owner.db.from('lawyer_sites').select('owner, address, online'),
      owner.db.from('lawyer_site_reports').select('id, owner, address, reason, message, email, created_at').is('closed_at', null).order('created_at', { ascending: true }),
    ]);
    if (checks.error || sites.error) return reply({ error: 'Liste alınamadı.' }, 503);
    const places = new Map(sites.data.map((row) => [row.owner as string, row]));
    // Kod listeye konmaz: yönetici onu avukattan duymak zorundadır.
    return reply({
      // Bildirimler okunamazsa ekranın kalanı açılır ama bu söylenir.
      reports: reports.error ? null : reports.data,
      items: checks.data.map((row) => ({
        id: row.owner, request: row.request, sentAt: row.sent_at, approved: row.approved, blocked: row.blocked_at ? (row.block_note ?? '') : null,
        address: places.get(row.owner as string)?.address ?? null, online: Boolean(places.get(row.owner as string)?.online),
      })),
    });
  } catch {
    return reply({ error: 'Liste alınamadı.' }, 503);
  }
}

const id = z.string().uuid();
const note = z.string().trim().min(5).max(300);
const decision = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve'), id, code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal('reject'), id, note, sentAt: z.string() }),
  z.object({ action: z.literal('block'), id, note }),
  z.object({ action: z.literal('unblock'), id }),
  /** `id`: bildirimin kimliği. */
  z.object({ action: z.literal('reviewed'), id }),
]);

export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteAdmin();
    if (refuse) return refuse;
    const parsed = decision.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ error: 'Kod altı rakam, neden en az beş harf olmalı.' }, 400);
    const input = parsed.data;
    const table = () => owner.db.from('lawyer_site_checks');
    const now = new Date().toISOString();
    // İşlem kaydedildikten sonra çalışır; adres okunamazsa işlem başarısız sayılmaz.
    const mailOf = async () => {
      try {
        return (await owner.db.auth.admin.getUserById(input.id)).data.user?.email;
      } catch {
        return null;
      }
    };
    if (input.action === 'reviewed') {
      const { error } = await owner.db.from('lawyer_site_reports').update({ closed_at: now, closed_by: owner.id }).eq('id', input.id).is('closed_at', null);
      return error ? failure(error, 'Kaydedilemedi.') : reply({ ok: true });
    }
    if (input.action === 'approve') {
      const rate = await checkDistributedRateLimit({ key: 'site-approve:' + input.id, limit: 10, windowMs: 3_600_000 });
      if (!rate.allowed) return reply({ error: 'Bu istek için çok fazla kod denendi. Bir saat sonra yeniden deneyin.' }, 429);
      const row = await table().select('request, code').eq('owner', input.id).maybeSingle();
      if (row.error) return failure(row.error, 'Onaylanamadı.');
      if (!row.data?.request) return reply({ error: 'Bu istek artık beklemiyor. Listeyi yenileyin.' }, 409);
      // Kod her istekte değişir: siz bakarken bilgiler değiştiyse eski kod eşleşmez.
      if (row.data.code !== input.code) return reply({ error: 'Kod eşleşmiyor. Avukat bilgilerini değiştirdiyse listeyi yenileyin.' }, 409);
      const done = await table().update({ approved: row.data.request, approved_at: now, approved_by: owner.id, request: null, code: null, note: null }).eq('owner', input.id).eq('code', input.code).select('owner');
      if (done.error) return failure(done.error, 'Onaylanamadı.');
      if (!done.data.length) return reply({ error: 'Bu istek az önce değişti. Listeyi yenileyin.' }, 409);
      await tellResult('approve', input.id, await mailOf(), now);
      return reply({ ok: true });
    }
    const change =
      input.action === 'reject' ? { request: null, code: null, note: input.note }
      : input.action === 'block' ? { blocked_at: now, block_note: input.note }
      : { blocked_at: null, block_note: null };
    let query = table().update(change).eq('owner', input.id);
    if (input.action === 'reject') query = query.eq('sent_at', input.sentAt);
    const { data, error } = await query.select('owner');
    if (error) return failure(error, 'İşlem yapılamadı.');
    if (!data.length) return reply({ error: 'Bu istek az önce değişti. Listeyi yenileyin.' }, 409);
    // Kapatılan site, engel kalkınca kendiliğinden açılmaz; avukat yeniden yayınlar.
    if (input.action === 'block') {
      const closed = await owner.db.from('lawyer_sites').update({ online: false }).eq('owner', input.id);
      if (closed.error) return failure(closed.error, 'Site kapatıldı ama kaydı güncellenemedi.');
    }
    if (input.action !== 'unblock') await tellResult(input.action, input.id, await mailOf(), now, input.note);
    return reply({ ok: true });
  } catch {
    return reply({ error: 'İşlem yapılamadı.' }, 503);
  }
}
