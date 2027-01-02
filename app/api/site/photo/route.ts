import { failure, reply } from '@/lib/personalization/access.server';
import { checkAvatar, maxImageBytes } from '@/lib/personalization/avatar-image';
import { PHOTO_ID } from '@/lib/site/draft';
import { dropUnusedPhotos, siteOwner } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

/** Taslaktaki fotoğrafı yalnız sahibi görür. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return new Response(null, { status: refuse.status });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return new Response(null, { status: 400 });
    const { data } = await owner.db.from('lawyer_site_photos').select('image').eq('owner', owner.id).eq('id', id).maybeSingle();
    if (!data) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(data.image as string, 'base64')), {
      headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400', Vary: 'Cookie' },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const kind = new URL(request.url).searchParams.get('tur') === 'giris' ? 'scene' : 'site';
    if (Number(request.headers.get('content-length')) > maxImageBytes(kind)) return reply({ error: 'Fotoğraf çok büyük.' }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!checkAvatar(bytes, kind)) return reply({ error: 'Bu fotoğraf kullanılamıyor. Başka bir fotoğraf seçin.' }, 400);
    const { data, error } = await owner.db
      .from('lawyer_site_photos')
      .insert({ owner: owner.id, image: Buffer.from(bytes).toString('base64') })
      .select('id')
      .single();
    if (error) return failure(error, 'Fotoğraf kaydedilemedi.');
    await dropUnusedPhotos(owner, [data.id as string]).catch(() => {});
    return reply({ id: data.id });
  } catch {
    return reply({ error: 'Fotoğraf kaydedilemedi.' }, 503);
  }
}
