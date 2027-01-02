import { z } from 'zod';
import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import { siteAdmin } from '@/lib/site/admin.server';

export const dynamic = 'force-dynamic';

/** Yöneticinin elle yapacağı işler: iadeler, kesilecek faturalar ve verilen ücretsiz süreler. */
export async function GET() {
  try {
    const { owner, refuse } = await siteAdmin();
    if (refuse) return refuse;
    const [refunds, payments, gifts] = await Promise.all([
      owner.db.from('pro_refunds').select('id, amount, reason, billing, subscription, asked_at').is('done_at', null).order('asked_at', { ascending: true }),
      owner.db.from('pro_payments').select('id, plan, amount, billing, starts_at').is('invoiced_at', null).order('starts_at', { ascending: true }),
      owner.db.from('pro_members').select('owner, gift_until'),
    ]);
    const error = refunds.error ?? payments.error ?? gifts.error;
    if (error) return storageMissing(error) ? reply({ refunds: [], payments: [], gifts: {} }) : reply({ error: 'Pro listesi alınamadı.' }, 503);
    return reply({ refunds: refunds.data, payments: payments.data, gifts: Object.fromEntries((gifts.data ?? []).filter((row) => row.owner && row.gift_until).map((row) => [row.owner, row.gift_until])) });
  } catch {
    return reply({ error: 'Pro listesi alınamadı.' }, 503);
  }
}

const id = z.string().uuid();
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('gift'), id, months: z.number().int().min(0).max(12) }),
  z.object({ action: z.literal('refunded'), id }),
  z.object({ action: z.literal('invoiced'), id }),
]);
export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteAdmin();
    if (refuse) return refuse;
    const input = action.safeParse(await request.json().catch(() => null));
    if (!input.success) return reply({ error: 'İşlem tanınmadı.' }, 400);
    const { db } = owner;
    const now = new Date();
    if (input.data.action === 'gift') {
      // Yalnız baro kaydı onaylanmış avukata verilir. Sıfır ay, verilen süreyi geri alır; ödenmiş üyeliğe dokunmaz.
      const known = await db.from('lawyer_site_checks').select('approved').eq('owner', input.data.id).maybeSingle();
      if (known.error) return failure(known.error, 'Kaydedilemedi.');
      if (!known.data?.approved) return reply({ error: 'Pro yalnız onaylı avukata verilir.' }, 409);
      const until = new Date(now);
      until.setMonth(until.getMonth() + input.data.months);
      const { error } = await db.from('pro_members').upsert({ owner: input.data.id, gift_until: input.data.months ? until.toISOString() : null }, { onConflict: 'owner' });
      return error ? failure(error, 'Kaydedilemedi.') : reply({ ok: true });
    }
    const [table, column] = input.data.action === 'refunded' ? (['pro_refunds', 'done_at'] as const) : (['pro_payments', 'invoiced_at'] as const);
    const { error } = await db.from(table).update({ [column]: now.toISOString() }).eq('id', input.data.id).is(column, null);
    return error ? failure(error, 'Kaydedilemedi.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Kaydedilemedi.' }, 503);
  }
}
