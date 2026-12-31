import { createAdminClient } from '@/utils/supabase/admin';
import { todayKey } from '@/lib/date';
import type { SitePost } from './content';
import { PHOTO_ID } from './draft';
import type { LiveSite } from './live.server';
import type { Lang } from './words';
import { cleanBody, bodyImages, type Body } from './post-body';
import { areaIn, matches, postsIn, readPost, searchWords, toSitePost, type PostDraft, type PostQuery } from './post';

type LiveRow = { slug: string; live: unknown };
const toLive = (rows: LiveRow[]): SitePost[] =>
  rows.flatMap(({ slug, live }) => {
    const post = readPost(live);
    return post ? [toSitePost(slug, post, '/foto/')] : [];
  });

/** Günü gelmiş yazılar, yeniden eskiye. İleri tarihli yazı günü gelince kendiliğinden listeye girer; ayrıca çalışan bir görev yoktur. */
export async function livePosts({ owner, pro }: Pick<LiveSite, 'owner' | 'pro'>, words: string[] = []): Promise<SitePost[]> {
  if (!pro) return [];
  let query = createAdminClient().from('lawyer_site_posts').select('slug, live').eq('owner', owner).lte('live_date', todayKey());
  // Sözcükler yalnız harf ve rakamdır; arama kalıbının özel işaretleri giremez.
  for (const word of words) query = query.ilike('live_text', `%${word}%`);
  const { data, error } = await query.order('live_date', { ascending: false });
  if (error) throw error;
  return toLive(data as LiveRow[]);
}
export async function findPosts(site: LiveSite, query: PostQuery, lang: Lang = 'tr'): Promise<{ all: SitePost[]; found: SitePost[] }> {
  const words = searchWords(query.q);
  const read = async (some?: string[]) => postsIn(await livePosts(site, some), lang, site.draft.areas);
  const [all, hits] = await Promise.all([read(), words.length ? read(words) : null]);
  // Yalnız noktalama işareti yazılmışsa sonuç da olmaz.
  const base = query.q && !words.length ? [] : (hits ?? all);
  return { all, found: base.filter((post) => matches(post, query)) };
}

export type LivePost = { post: PostDraft; body: Body };
export async function livePost({ owner, draft, pro }: LiveSite, slug: string, lang: Lang = 'tr'): Promise<LivePost | null> {
  if (!pro) return null;
  const { data, error } = await createAdminClient().from('lawyer_site_posts').select('live, live_body').eq('owner', owner).eq('slug', slug).lte('live_date', todayKey()).maybeSingle();
  if (error) throw error;
  const post = readPost(data?.live);
  // Yazı yalnız kendi dilindeki adresten açılır; aynı metin iki adreste durmaz.
  return post && data && post.lang === lang ? { post: { ...post, area: areaIn(post.area, lang, draft.areas) }, body: cleanBody(data.live_body) } : null;
}

const bytes = (image: unknown) => new Uint8Array(Buffer.from(String(image), 'base64'));
/** Yalnız yayındaki ve günü gelmiş yazıda kullanılan görsel verilir; taslaktaki görsel istenemez. */
export async function livePostImage({ owner, pro }: Pick<LiveSite, 'owner' | 'pro'>, id: string): Promise<Uint8Array | null> {
  if (!pro || !PHOTO_ID.test(id)) return null;
  const db = createAdminClient();
  const image = await db.from('lawyer_site_post_images').select('post, image').eq('owner', owner).eq('id', id).maybeSingle();
  if (image.error) throw image.error;
  if (!image.data) return null;
  const row = await db.from('lawyer_site_posts').select('live, live_body').eq('owner', owner).eq('id', image.data.post).lte('live_date', todayKey()).maybeSingle();
  if (row.error) throw row.error;
  if (!row.data) return null;
  return readPost(row.data.live)?.cover === id || bodyImages(cleanBody(row.data.live_body)).includes(id) ? bytes(image.data.image) : null;
}

/** PDF'e konacak görseller, base64. */
export async function postImages({ owner }: Pick<LiveSite, 'owner'>, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data, error } = await createAdminClient().from('lawyer_site_post_images').select('id, image').eq('owner', owner).in('id', ids);
  if (error) throw error;
  return new Map((data as { id: string; image: string }[]).map(({ id, image }) => [id, image]));
}
