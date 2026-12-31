import { otherAccount, profileOwner, reply } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { formatDateTR } from '@/lib/date';
import { billingSchema, PLANS, type Plan } from '@/lib/pro';
import { activePlan, mayBuy, seller, settleOpen, startCard, startCheckout } from '@/lib/pro-pay.server';
import { proTerms, termsText } from '@/lib/pro-terms';
import { proRow } from '@/lib/pro.server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** `plan`: satın alma. `kart`: kayıtlı kartı değiştirme. İkisi de ödeme hizmetinin formunu hazırlar, para burada çekilmez. */
export async function POST(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    if (owner.role === 'client') return reply({ error: 'Pro üyelik avukat ve büro çalışanları içindir.' }, 403);
    const changed = otherAccount(request, owner.id);
    if (changed) return changed;
    if (!(await mayBuy(owner.id))) return reply({ error: 'Pro henüz satışta değil.' }, 403);
    if (!owner.email) return reply({ error: 'Hesabınızda e-posta adresi yok.' }, 409);
    const body = (await request.json().catch(() => null)) as { plan?: unknown; billing?: unknown; accept?: unknown; kart?: unknown } | null;
    const rate = await checkDistributedRateLimit({ key: 'pro-odeme:' + owner.id, limit: 10, windowMs: 3_600_000 });
    if (!rate.allowed) return reply({ error: 'Çok sık denediniz. Bir saat sonra yeniden deneyin.' }, 429);
    const { origin } = new URL(request.url);
    if (body?.kart === true) {
      const row = await proRow(owner.id);
      if (!row?.subscription || !row.customer || row.status === 'iptal') return reply({ error: 'Kartı değiştirilecek bir üyelik yok.' }, 409);
      const card = await startCard(row, origin);
      return typeof card === 'string' ? reply({ error: 'Kart sayfası açılamadı. Biraz sonra yeniden deneyin.' }, 502) : reply(card);
    }
    const plan = String(body?.plan) as Plan;
    if (!Object.hasOwn(PLANS, plan)) return reply({ error: 'Üyelik türünü seçin.' }, 400);
    const billing = billingSchema.safeParse(body?.billing);
    if (!billing.success) return reply({ error: billing.error.issues[0].message, field: billing.error.issues[0].path[0] }, 400);
    if (body?.accept !== true) return reply({ error: 'Devam etmek için sözleşmeyi onaylayın.', field: 'accept' }, 400);
    // Az önce ödenmiş ama sonucu henüz okunmamış bir girişim varsa ikinci kez ödetilmez.
    await settleOpen(owner.id);
    if (activePlan(await proRow(owner.id))) return reply({ error: 'Pro üyeliğiniz zaten sürüyor. Sayfayı yenileyin.' }, 409);
    const buyer = { ...billing.data, email: owner.email };
    const terms = termsText(proTerms({ seller: seller()!, buyer, plan, date: formatDateTR(new Date().toISOString()) }));
    const started = await startCheckout(owner.id, plan, buyer, terms, origin);
    if (started === 'price') return reply({ error: 'Fiyat bilgisi doğrulanamadı, bu yüzden ödeme açılmadı. Biraz sonra yeniden deneyin.' }, 503);
    return started === 'refused' ? reply({ error: 'Ödeme sayfası açılamadı. Bilgilerinizi kontrol edip yeniden deneyin.' }, 502) : reply(started);
  } catch {
    return reply({ error: 'Ödeme hizmetine ulaşılamadı. Kartınızdan para çekilmedi, biraz sonra yeniden deneyin.' }, 503);
  }
}
