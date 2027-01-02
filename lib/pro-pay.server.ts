import { createHmac, randomUUID } from 'node:crypto';
import { createAdminClient } from '@/utils/supabase/admin';
import { mailOpen, sendMails } from '@/lib/site/mail.server';
import { PLANS, proUntil, unusedAmount, type Billing, type Plan, type ProRow, type Seller } from './pro';
import { PRO_COLUMNS, proRow } from './pro.server';

/** Ödeme hizmeti (iyzico abonelik). Anahtar, iki plan ve satıcı bilgisi eksiksiz değilse satış hiçbir yerde açılmaz. */
const env = (name: string) => process.env[name]?.trim() ?? '';
export function seller(): Seller | null {
  const [name, address, tax, phone, email] = ['NAME', 'ADDRESS', 'TAX', 'PHONE', 'EMAIL'].map((key) => env('PRO_SELLER_' + key));
  return name && address && tax && phone && email ? { name, address, tax, phone, email } : null;
}
function settings() {
  const [key, secret, api] = [env('PRO_PAY_KEY'), env('PRO_PAY_SECRET'), env('PRO_PAY_API')];
  const plans = { aylik: env('PRO_PLAN_MONTHLY'), yillik: env('PRO_PLAN_YEARLY') };
  return key && secret && api && plans.aylik && plans.yillik ? { key, secret, api, plans } : null;
}
export const payOpen = () => settings() !== null && seller() !== null;
/** Yalnız gerçek ödeme adresi deneme sayılmaz; yanlış yazılmış adres satışı açmasın. */
export const payTest = () => settings()?.api !== 'https://api.iyzipay.com';
/** Deneme ortamında herkese açık deneme kartlarıyla Pro alınabilir; bu yüzden yalnız yönetici satın alabilir. */
export async function mayBuy(owner: string): Promise<boolean> {
  if (!payOpen()) return false;
  if (!payTest()) return true;
  const { data, error } = await createAdminClient().from('lawyer_site_admins').select('owner').eq('owner', owner).maybeSingle();
  return !error && Boolean(data);
}

type Answer = { status?: string; errorCode?: string; token?: string; checkoutFormContent?: string; data?: Record<string, unknown> };
/** Yanıt gelmediyse hata verir. Hizmetin reddi `status: failure` olarak döner. */
async function call(method: 'GET' | 'POST', path: string, body?: object): Promise<Answer> {
  const service = settings();
  if (!service) throw new Error('pro_pay_closed');
  const text = body ? JSON.stringify(body) : '';
  const random = Date.now() + randomUUID().replace(/-/g, '');
  const signature = createHmac('sha256', service.secret).update(random + path + text).digest('hex');
  const response = await fetch(service.api + path, {
    method, cache: 'no-store', signal: AbortSignal.timeout(15_000), body: text || undefined,
    headers: { Authorization: 'IYZWSv2 ' + Buffer.from(`apiKey:${service.key}&randomKey:${random}&signature:${signature}`).toString('base64'), 'x-iyzi-rnd': random, 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  const answer = (await response.json().catch(() => null)) as Answer | null;
  if (!answer || response.status >= 500 || [401, 403, 429].includes(response.status)) throw new Error(`pro_pay_${response.status}`);
  if (answer.status !== 'success') console.error('pro_pay_refused', method, path.replace(/[0-9a-f-]{30,}/g, '…'), answer.errorCode);
  return answer;
}
const V2 = '/v2/subscription';

const members = () => createAdminClient().from('pro_members');
const checkouts = () => createAdminClient().from('pro_checkouts');
const done = <T extends { error: { code?: string } | null }>(result: T, allow = ''): T => {
  if (result.error && result.error.code !== allow) throw result.error;
  return result;
};

export type Checkout = { id: string; owner: string | null; kind: 'satin' | 'kart'; plan: Plan; amount: number; token: string; form: string | null; billing: (Billing & { email: string }) | null; terms: string | null; created_at: string; settled_at: string | null; result: 'tamam' | 'hata' | 'cift' | null };
const CHECKOUT = 'id, owner, kind, plan, amount, token, form, billing, terms, created_at, settled_at, result';

/** Ödeme hizmetindeki plan ekranda yazan fiyatla aynı değilse satış yapılmaz. */
async function planMatches(plan: Plan): Promise<boolean> {
  const { data, status } = await call('GET', `${V2}/pricing-plans/${settings()!.plans[plan]}`);
  return status === 'success' && Number(data?.price) === PLANS[plan].price && data?.currencyCode === 'TRY' && data?.paymentInterval === (plan === 'aylik' ? 'MONTHLY' : 'YEARLY') && Number(data?.paymentIntervalCount ?? 1) === 1 && !Number(data?.trialPeriodDays);
}
export type Started = { id: string } | 'price' | 'refused';
export async function startCheckout(owner: string, plan: Plan, billing: Billing & { email: string }, terms: string, origin: string): Promise<Started> {
  if (!(await planMatches(plan))) {
    console.error('pro_plan_mismatch', plan);
    return 'price';
  }
  const id = randomUUID();
  const name = `${billing.name} ${billing.surname}`;
  const made = await call('POST', `${V2}/checkoutform/initialize`, {
    locale: 'tr', conversationId: id, callbackUrl: `${origin}/api/pro/callback?id=${id}`, pricingPlanReferenceCode: settings()!.plans[plan], subscriptionInitialStatus: 'ACTIVE',
    customer: {
      name: billing.name, surname: billing.surname, email: billing.email, gsmNumber: '+90' + billing.phone, identityNumber: billing.tax,
      billingAddress: { contactName: billing.company || name, address: billing.address, city: billing.city, country: 'Türkiye' },
    },
  });
  if (made.status !== 'success' || !made.token || !made.checkoutFormContent) return 'refused';
  done(await checkouts().insert({ id, owner, kind: 'satin', plan, amount: PLANS[plan].price, token: made.token, form: made.checkoutFormContent, billing, terms }));
  return { id };
}
/** Kart yenileme formu. Kart bilgisi yalnız ödeme hizmetine gider. */
export async function startCard(row: ProRow, origin: string): Promise<Started> {
  const id = randomUUID();
  const made = await call('POST', `${V2}/card-update/checkoutform/initialize`, { locale: 'tr', conversationId: id, callbackUrl: `${origin}/api/pro/callback?id=${id}`, customerReferenceCode: row.customer, subscriptionReferenceCode: row.subscription });
  if (made.status !== 'success' || !made.token || !made.checkoutFormContent) return 'refused';
  done(await checkouts().insert({ id, owner: row.owner, kind: 'kart', plan: row.plan, amount: 1, token: made.token, form: made.checkoutFormContent, billing: null, terms: null }));
  return { id };
}
export async function findCheckout(id: string): Promise<Checkout | null> {
  return done(await checkouts().select(CHECKOUT).eq('id', id).maybeSingle()).data as Checkout | null;
}

type Order = { referenceCode: string; price: number; startPeriod: number; endPeriod: number; orderStatus: string };
type Subscription = { subscriptionStatus: string; customerReferenceCode?: string; orders?: Order[] };
async function read(subscription: string): Promise<Subscription | null> {
  const { status, data } = await call('GET', `${V2}/subscriptions/${encodeURIComponent(subscription)}`);
  if (status !== 'success' || !data) return null;
  return ((data.items as Subscription[] | undefined)?.[0] ?? data) as Subscription;
}
const iso = (time: number) => new Date(Number(time)).toISOString();

/** Aboneliğin gerçek durumunu ödeme hizmetinden okur. Bildirimin içeriğine değil, yalnız buradan okunana güvenilir. */
export async function syncMember(row: ProRow, billing?: Checkout['billing']): Promise<ProRow> {
  if (!row.subscription || !row.plan || row.ended_at) return row;
  const found = await read(row.subscription);
  if (!found) return row;
  const paid = (found.orders ?? []).filter((order) => order.orderStatus === 'SUCCESS');
  if (paid.length) {
    const db = createAdminClient();
    const known = done(await db.from('pro_payments').select('order_ref, billing').eq('subscription', row.subscription)).data as { order_ref: string; billing: unknown }[];
    for (const order of paid.filter(({ referenceCode }) => !known.some((item) => item.order_ref === referenceCode)))
      done(await db.from('pro_payments').insert({
        owner: row.owner, subscription: row.subscription, order_ref: order.referenceCode, plan: row.plan, amount: order.price, starts_at: iso(order.startPeriod), ends_at: iso(order.endPeriod),
        billing: billing ?? known.find((item) => item.billing)?.billing ?? null,
      }), '23505');
  }
  // Bildirim, dönüş sayfasından önce geldiyse ilk ödeme fatura bilgisi olmadan yazılmış olabilir.
  if (billing) done(await createAdminClient().from('pro_payments').update({ billing }).eq('subscription', row.subscription).is('billing', null));
  const last = Math.max(0, ...paid.map((order) => Number(order.endPeriod)));
  const failed = (found.orders ?? []).filter((order) => order.orderStatus === 'FAILED' && Number(order.startPeriod) >= last - 86_400_000).sort((a, b) => Number(b.startPeriod) - Number(a.startPeriod))[0];
  const status = ({ ACTIVE: 'aktif', UNPAID: 'odenmedi', CANCELED: 'iptal', EXPIRED: 'iptal' } as const)[found.subscriptionStatus] ?? row.status;
  const patch = {
    status: status === 'aktif' && failed ? ('odenmedi' as const) : status, failed_order: failed?.referenceCode ?? null, paid_until: last ? iso(last) : row.paid_until,
    ...(status === 'iptal' && !row.cancelled_at && { cancelled_at: new Date().toISOString() }),
  };
  done(await members().update(patch).eq('id', row.id).eq('subscription', row.subscription).is('ended_at', null));
  return { ...row, ...patch };
}

async function stop(subscription: string) {
  const { status } = await call('POST', `${V2}/subscriptions/${encodeURIComponent(subscription)}/cancel`, { subscriptionReferenceCode: subscription });
  if (status === 'success') return;
  // Yanıtı yolda kalan ilk istek aboneliği zaten bitirmiş olabilir.
  const found = await read(subscription);
  if (!found || !['CANCELED', 'EXPIRED'].includes(found.subscriptionStatus)) throw new Error('pro_pay_cancel');
}

export type Settled = 'tamam' | 'hata' | 'cift' | 'bekliyor';
/** Kart formunun sonucunu işler. Dönüş sayfası, ekran ve günlük iş aynı anda çağırsa da sonuç bir kez yazılır. */
export async function settle(checkout: Checkout): Promise<Settled> {
  if (checkout.result) return checkout.result;
  const close = async (result: 'tamam' | 'hata' | 'cift') => {
    done(await checkouts().update({ result, form: null, settled_at: new Date().toISOString() }).eq('id', checkout.id));
    return result;
  };
  if (checkout.kind === 'kart') {
    const row = checkout.owner ? await proRow(checkout.owner) : null;
    if (!row) return close('hata');
    const fresh = await syncMember(row);
    if (fresh.failed_order) {
      // Yeni kartla bekleyen ödeme yeniden denenir; alınamazsa durum "ödenmedi" kalır.
      await call('POST', `${V2}/operation/retry`, { referenceCode: fresh.failed_order });
      await syncMember(fresh);
    }
    return close('tamam');
  }
  const { status, data } = await call('GET', `${V2}/checkoutform/${encodeURIComponent(checkout.token)}`);
  const subscription = String(data?.referenceCode ?? '');
  // Form doldurulmadan da yanıt gelir; süresi dolana kadar beklenir.
  if (status !== 'success' || !subscription || data?.subscriptionStatus !== 'ACTIVE') return Date.now() - Date.parse(checkout.created_at) > 3_600_000 ? close('hata') : 'bekliyor';
  const customer = String(data.customerReferenceCode ?? '');
  if (!checkout.owner) {
    await stop(subscription);
    return close('hata');
  }
  done(await members().insert({ owner: checkout.owner }), '23505');
  const row = (await proRow(checkout.owner))!;
  if (row.subscription !== subscription) {
    const fresh = { plan: checkout.plan, status: 'aktif', subscription, customer, paid_until: null, failed_order: null, cancelled_at: null, ended_at: null };
    let taken = Boolean(row.subscription) && row.status !== 'iptal';
    if (!taken) {
      const mine = members().update(fresh).eq('id', row.id);
      taken = !done(await (row.subscription ? mine.eq('subscription', row.subscription) : mine.is('subscription', null)).select('id')).data?.length;
      // Aynı ödemeyi aynı anda işleyen öteki istek yazmış olabilir.
      if (taken) taken = (await proRow(checkout.owner))?.subscription !== subscription;
    }
    if (taken) {
      // İki sekmede iki kez ödenmiş: ikincisi durdurulur, tutarı iade listesine yazılır.
      await stop(subscription);
      done(await createAdminClient().from('pro_refunds').insert({ owner: checkout.owner, subscription, amount: checkout.amount, reason: 'cift', billing: checkout.billing }), '23505');
      return close('cift');
    }
  }
  const mine = await syncMember((await proRow(checkout.owner))!, checkout.billing);
  // Ödeme alındı ama dönem bilgisi henüz oluşmadıysa bir sonraki denetim tamamlar.
  if (!mine.paid_until) return 'bekliyor';
  const result = await close('tamam');
  if (mailOpen() && checkout.billing && checkout.terms) await sendMails([receipt(checkout)], { sender: 'Lexlieu', key: 'pro-' + checkout.id }).catch(() => {});
  return result;
}
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
function receipt({ billing, terms, plan }: Checkout) {
  const intro = `Lexlieu Pro ${PLANS[plan].label.toLocaleLowerCase('tr')} üyeliğiniz başladı. Onayladığınız sözleşmenin örneği aşağıdadır. Üyeliği istediğiniz an uygulamadaki Pro sayfasından bitirebilirsiniz.`;
  return { to: billing!.email, subject: 'Lexlieu Pro üyeliğiniz başladı', text: `${intro}\n\n${terms}`, html: `<!DOCTYPE html><html lang="tr"><body style="font:16px/1.6 Arial,sans-serif;color:#1c1c1c"><p>${intro}</p><pre style="white-space:pre-wrap;font:16px/1.6 Arial,sans-serif">${escape(terms!)}</pre></body></html>` };
}

/** Bekleyen ödeme girişimlerini sonuçlandırır; hâlâ bekleyen varsa true. */
export async function settleOpen(owner: string): Promise<boolean> {
  const rows = done(await checkouts().select(CHECKOUT).eq('owner', owner).is('result', null).order('created_at', { ascending: false })).data as Checkout[];
  let waiting = false;
  for (const row of rows.slice(0, 5)) waiting = (await settle(row).catch(() => 'bekliyor')) === 'bekliyor' || waiting;
  return waiting;
}

/** `now`: Pro hemen biter ve kullanılmayan günlerin tutarı iade listesine yazılır. Değilse dönem sonuna kadar sürer. */
export async function cancelPro(row: ProRow, now: boolean): Promise<void> {
  const db = createAdminClient();
  if (row.status !== 'iptal') {
    await stop(row.subscription!);
    done(await members().update({ status: 'iptal', cancelled_at: new Date().toISOString(), failed_order: null }).eq('id', row.id));
  }
  if (!now) return;
  const paid = done(await db.from('pro_payments').select('amount, starts_at, ends_at, billing').eq('subscription', row.subscription!).order('starts_at', { ascending: false })).data as { amount: number; starts_at: string; ends_at: string; billing: unknown }[];
  const amount = Math.round(paid.reduce((total, item) => total + unusedAmount(Number(item.amount), item.starts_at, item.ends_at), 0) * 100) / 100;
  // Önce iade kaydı yazılır: üyelik kapanıp iade unutulmasın.
  if (amount > 0) done(await db.from('pro_refunds').insert({ owner: row.owner, subscription: row.subscription!, amount, reason: 'hemen', billing: paid[0]?.billing ?? null }), '23505');
  const at = new Date().toISOString();
  done(await members().update({ paid_until: at, ended_at: at }).eq('id', row.id));
}

/** Günlük bakım: yenilenen dönemleri okur, silinen hesabın aboneliğini bitirir, yarım kalan girişimleri temizler. */
export async function proUpkeep(until: number): Promise<boolean> {
  if (!settings()) return true;
  const found = await members().select(PRO_COLUMNS).in('status', ['aktif', 'odenmedi']).order('paid_until', { ascending: true });
  if (found.error) return ['42P01', 'PGRST205'].includes(found.error.code);
  let ok = true;
  const run = async (work: () => Promise<unknown>) => {
    if (Date.now() < until) await work().catch(() => { ok = false; });
  };
  const open = await checkouts().select(CHECKOUT).is('result', null).order('created_at', { ascending: true });
  if (open.error) return false;
  for (const checkout of open.data as Checkout[]) await run(() => settle(checkout));
  for (const row of found.data as ProRow[]) {
    if (!row.owner) await run(() => cancelPro(row, false));
    else if (!row.paid_until || Date.parse(row.paid_until) < Date.now() + 86_400_000) await run(() => syncMember(row));
  }
  // Ödemeye dönüşmeyen girişimdeki kimlik ve adres bilgisi saklanmaz.
  const old = await checkouts().delete().eq('result', 'hata').lt('created_at', new Date(Date.now() - 2 * 86_400_000).toISOString());
  return ok && !old.error;
}
export const activePlan = (row: ProRow | null) => Boolean(row?.subscription && row.status !== 'iptal') || (row?.status === 'iptal' && proUntil({ ...row, gift_until: null }) !== null);
