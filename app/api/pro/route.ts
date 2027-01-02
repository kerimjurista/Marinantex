import { failure, otherAccount, profileOwner, reply, storageMissing } from '@/lib/personalization/access.server';
import { proUntil, type ProState } from '@/lib/pro';
import { activePlan, cancelPro, mayBuy, payTest, seller, settleOpen, syncMember } from '@/lib/pro-pay.server';
import { proRow } from '@/lib/pro.server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Owner = Extract<Awaited<ReturnType<typeof profileOwner>>, { ok: true }>;
const CLOSED: ProState = { open: false, test: false, pro: false, until: null, gift: false, plan: null, status: null, paidUntil: null, waiting: false, payments: [], refund: null, seller: null, mail: '' };

async function overview({ id, email, db }: Owner, waiting = false): Promise<ProState> {
  const [row, open, paid, refunds] = await Promise.all([
    proRow(id), mayBuy(id),
    db.from('pro_payments').select('id, plan, amount, starts_at, ends_at, invoiced_at').eq('owner', id).order('starts_at', { ascending: false }),
    db.from('pro_refunds').select('amount, asked_at, done_at').eq('owner', id).order('asked_at', { ascending: false }),
  ]);
  const error = paid.error ?? refunds.error;
  if (error) throw error;
  const until = proUntil(row);
  const paidUntil = row?.paid_until ?? null;
  const refund = refunds.data?.[0];
  return {
    open, test: open && payTest(), pro: until !== null, until, plan: row?.plan ?? null, status: row?.status ?? null, paidUntil, waiting,
    gift: Boolean(until && row?.gift_until && Date.parse(row.gift_until) === Date.parse(until)),
    payments: (paid.data ?? []).slice(0, 24).map((item) => ({ id: item.id, plan: item.plan, amount: Number(item.amount), from: item.starts_at, to: item.ends_at, invoiced: Boolean(item.invoiced_at) })),
    refund: refund ? { amount: Number(refund.amount), done: Boolean(refund.done_at) } : null,
    seller: open ? seller() : null, mail: email ?? '',
  };
}

/** Üyenin Pro durumu. `sozlesme`: onayladığı sözleşmenin metni. */
export async function GET(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    if (owner.role === 'client') return reply(CLOSED);
    if (new URL(request.url).searchParams.has('sozlesme')) {
      const { data, error } = await owner.db.from('pro_checkouts').select('terms, created_at').eq('owner', owner.id).eq('result', 'tamam').eq('kind', 'satin').order('created_at', { ascending: false });
      if (error) return failure(error, 'Sözleşme alınamadı.');
      const terms = data[0]?.terms as string | undefined;
      return terms ? new Response(terms, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="lexlieu-pro-sozlesme.txt"', 'Cache-Control': 'private, no-store' } }) : reply({ error: 'Sözleşme bulunamadı.' }, 404);
    }
    const waiting = await settleOpen(owner.id);
    const row = await proRow(owner.id);
    // Yenileme günü geçtiyse sonuç bildirimi beklenmeden okunur.
    if (row && row.status !== 'iptal' && row.paid_until && Date.parse(row.paid_until) < Date.now()) await syncMember(row).catch(() => {});
    return reply(await overview(owner, waiting));
  } catch (error) {
    return storageMissing(error as { code?: string }) ? reply(CLOSED) : reply({ error: 'Üyelik bilgisi alınamadı.' }, 503);
  }
}

/** Üyeliği bitirir. `hemen`: Pro o an kapanır, kullanılmayan günler iade edilir. */
export async function DELETE(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const changed = otherAccount(request, owner.id);
    if (changed) return changed;
    const row = await proRow(owner.id);
    if (!row?.subscription || row.ended_at || !activePlan(row)) return reply({ error: 'Bitirilecek bir üyelik yok.' }, 409);
    await cancelPro(row, new URL(request.url).searchParams.get('hemen') === '1');
    return reply(await overview(owner));
  } catch {
    return reply({ error: 'Üyelik bitirilemedi. Biraz sonra yeniden deneyin; bu sırada kartınızdan çekim yapılırsa kullanılmayan günler iade edilir.' }, 503);
  }
}

