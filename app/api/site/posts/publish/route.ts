import { failure, reply } from '@/lib/personalization/access.server';
import { PHOTO_ID } from '@/lib/site/draft';
import { postProblems, postSlug, readPost, searchText } from '@/lib/site/post';
import { bodyImages, cleanBody } from '@/lib/site/post-body';
import { siteOwner } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

/** Geri alınabilsin diye yeni eklenmiş görsel, metinde geçmese de bir gün daha durur. */
const KEEP_MS = 24 * 60 * 60 * 1000;

/** Kaydedilmiş taslağı yayındaki kopya yapar. Ekranda görülenle aynı olsun diye sürüm numarası denetlenir. */
export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const input = (await request.json().catch(() => null)) as { id?: unknown; revision?: unknown } | null;
    const id = String(input?.id);
    if (!PHOTO_ID.test(id)) return reply({ error: 'Yazı bulunamadı.' }, 400);
    const table = () => owner.db.from('lawyer_site_posts');
    const current = await table().select('slug, draft, draft_body, revision').eq('owner', owner.id).eq('id', id).maybeSingle();
    if (current.error) return failure(current.error, 'Yazı yayınlanamadı.');
    const post = readPost(current.data?.draft);
    if (!post || !current.data || current.data.revision !== Number(input?.revision)) return reply({ error: 'Yazı başka bir sekmede değişti veya silindi.', code: 'STALE' }, 409);
    const body = cleanBody(current.data.draft_body);
    const [problem] = postProblems(post, body);
    if (problem) return reply({ error: problem.text }, 400);

    let slug = current.data.slug as string | null;
    for (let attempt = 0; ; attempt++) {
      if (!current.data.slug) {
        const used = await table().select('slug').eq('owner', owner.id);
        if (used.error) return failure(used.error, 'Yazı yayınlanamadı.');
        slug = postSlug(post.title, new Set((used.data as { slug: string | null }[]).map((row) => row.slug ?? '')));
      }
      const { data, error } = await table()
        .update({ slug, live: post, live_body: body, live_text: searchText(post, body), live_date: post.date, live_revision: current.data.revision })
        .eq('owner', owner.id).eq('id', id).eq('revision', current.data.revision).select('id');
      // Aynı başlıklı iki yazı aynı anda yayınlanırsa ikincisine yeni adres üretilir.
      if (error?.code === '23505' && attempt < 3) continue;
      if (error) return failure(error, 'Yazı yayınlanamadı.');
      if (!data.length) return reply({ error: 'Yazı başka bir sekmede değişti veya silindi.', code: 'STALE' }, 409);
      break;
    }
    const used = new Set([...bodyImages(body), post.cover]);
    const images = await owner.db.from('lawyer_site_post_images').select('id, created_at').eq('owner', owner.id).eq('post', id);
    const unused = ((images.data ?? []) as { id: string; created_at: string }[]).filter((image) => !used.has(image.id) && Date.now() - Date.parse(image.created_at) > KEEP_MS).map((image) => image.id);
    if (unused.length) await owner.db.from('lawyer_site_post_images').delete().eq('owner', owner.id).in('id', unused);
    return reply({ slug, live: post });
  } catch {
    return reply({ error: 'Yazı yayınlanamadı.' }, 503);
  }
}

/** Yazıyı yayından kaldırır; taslak ve adresi avukatta kalır. */
export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return reply({ error: 'Yazı bulunamadı.' }, 400);
    const { error } = await owner.db.from('lawyer_site_posts').update({ live: null, live_body: null, live_text: null, live_date: null, live_revision: null }).eq('owner', owner.id).eq('id', id);
    return error ? failure(error, 'Yazı yayından kaldırılamadı.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Yazı yayından kaldırılamadı.' }, 503);
  }
}
