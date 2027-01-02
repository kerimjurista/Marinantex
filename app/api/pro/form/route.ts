import { profileOwner } from '@/lib/personalization/access.server';
import { lira, PLANS } from '@/lib/pro';
import { findCheckout, payTest } from '@/lib/pro-pay.server';
import { PHOTO_ID } from '@/lib/site/draft';

export const dynamic = 'force-dynamic';

const back = (request: Request) => Response.redirect(new URL('/dashboard/pro?odeme=suresi-doldu', request.url), 303);
/** Ödeme hizmetinin kart formu. Uygulamanın kodu ve verisi bu sayfada yoktur; kart bilgisi doğrudan hizmete gider. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const owner = await profileOwner();
  if (!owner.ok) return Response.redirect(new URL('/login', request.url), 303);
  const checkout = PHOTO_ID.test(id) ? await findCheckout(id).catch(() => null) : null;
  // Formun süresi yarım saattir; geri düğmesiyle dönülen eski form yeniden ödetmez.
  if (!checkout?.form || checkout.owner !== owner.id || checkout.result || Date.now() - Date.parse(checkout.created_at) > 1_800_000) return back(request);
  const { label, per } = PLANS[checkout.plan];
  const title = checkout.kind === 'kart' ? 'Kartınızı değiştirin' : `Lexlieu Pro, ${label.toLocaleLowerCase('tr')}`;
  const note = checkout.kind === 'kart' ? 'Kartı doğrulamak için 1 ₺ çekilir ve hemen iade edilir.' : `${lira(Number(checkout.amount))}, KDV dahil. Her ${per} aynı gün yenilenir, istediğiniz an bitirirsiniz.`;
  return new Response(
    `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{margin:0;background:#f5f4f0;color:#101c38;font:16px/1.5 system-ui,sans-serif}main{max-width:560px;margin:0 auto;padding:32px 16px}h1{font-size:26px;line-height:1.25;margin:0 0 8px}p{margin:0 0 20px}a{color:inherit}.t{border-left:4px solid #b3541e;padding-left:12px}</style></head><body><main><h1>${title}</h1><p>${note}</p>${payTest() ? '<p class="t">Deneme ortamı. Gerçek ödeme alınmaz.</p>' : ''}<div id="iyzipay-checkout-form" class="responsive"></div>${checkout.form}<p style="margin-top:24px"><a href="/dashboard/pro">Vazgeç, Pro sayfasına dön</a></p></main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'strict-origin-when-cross-origin' } },
  );
}
