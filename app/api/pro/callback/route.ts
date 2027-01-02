import { findCheckout, settle } from '@/lib/pro-pay.server';
import { PHOTO_ID } from '@/lib/site/draft';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Ödeme hizmeti ziyaretçiyi buraya formla geri gönderir; başka siteden gelen formda oturum çerezi bulunmaz.
 * Gelen hiçbir değere güvenilmez: sonuç, girişimin kendi kaydıyla hizmetten okunur. Sayfada kişisel bilgi yoktur.
 */
async function finish(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  let result = 'hata';
  try {
    const checkout = PHOTO_ID.test(id) ? await findCheckout(id) : null;
    if (checkout) result = (checkout.kind === 'kart' ? 'kart-' : '') + (await settle(checkout));
  } catch {
    result = 'bekliyor';
  }
  return Response.redirect(new URL('/dashboard/pro?odeme=' + result, request.url), 303);
}
export const POST = finish;
export const GET = finish;
