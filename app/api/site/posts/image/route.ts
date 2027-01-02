import { failure, reply } from '@/lib/personalization/access.server';
import { checkAvatar, checkPicture, MAX_PICTURE_BYTES } from '@/lib/personalization/avatar-image';
import { PHOTO_ID } from '@/lib/site/draft';
import { MAX_IMAGES } from '@/lib/site/post-body';
import { siteOwner } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

/** Silinip yeniden eklenenlerle birlikte bir yazı için saklanan en çok görsel. */
const MAX_STORED = MAX_IMAGES * 3;
/** Bir avukatın bütün yazılarında saklanan en çok görsel; tek hesap veritabanını dolduramasın. */
const MAX_ALL = 500;

/** Yazının görselini burada yalnız sahibi görür. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return new Response(null, { status: refuse.status });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return new Response(null, { status: 400 });
    const { data } = await owner.db.from('lawyer_site_post_images').select('image').eq('owner', owner.id).eq('id', id).maybeSingle();
    if (!data) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(data.image as string, 'base64')), {
      headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400', Vary: 'Cookie' },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

/** `tur=kapak` sabit boyutlu kapağı, yoksa metnin içindeki görseli kaydeder. Yazının kendisi önceden kaydedilmiş olmalıdır. */
export async function PUT(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    if (Number(request.headers.get('content-length')) > MAX_PICTURE_BYTES) return reply({ error: 'Görsel çok büyük.' }, 413);
    const params = new URL(request.url).searchParams;
    const post = params.get('yazi') ?? '';
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!PHOTO_ID.test(post) || !(params.get('tur') === 'kapak' ? checkAvatar(bytes, 'post') : checkPicture(bytes))) return reply({ error: 'Bu görsel kullanılamıyor. Başka bir görsel seçin.' }, 400);
    const table = () => owner.db.from('lawyer_site_post_images');
    const stored = await table().select('id').eq('owner', owner.id).eq('post', post);
    if (stored.error) return failure(stored.error, 'Görsel kaydedilemedi.');
    if (stored.data.length >= MAX_STORED) return reply({ error: 'Bu yazıya daha fazla görsel eklenemez.' }, 409);
    const all = await table().select('id', { count: 'exact', head: true }).eq('owner', owner.id);
    if (all.error) return failure(all.error, 'Görsel kaydedilemedi.');
    if ((all.count ?? 0) >= MAX_ALL) return reply({ error: `Bütün yazılarınızda en çok ${MAX_ALL} görsel saklanabilir. Eski yazılardan birini silin.` }, 409);
    const { data, error } = await table().insert({ owner: owner.id, post, image: Buffer.from(bytes).toString('base64') }).select('id').single();
    if (error?.code === '23503') return reply({ error: 'Yazı bulunamadı.' }, 404);
    return error ? failure(error, 'Görsel kaydedilemedi.') : reply({ id: data.id });
  } catch {
    return reply({ error: 'Görsel kaydedilemedi.' }, 503);
  }
}
