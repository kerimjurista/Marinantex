import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import { PHOTO_ID } from '@/lib/site/draft';
import { MAX_POSTS, postDraftSchema, readPost, type PostRow } from '@/lib/site/post';
import { cleanBody, MAX_BODY_LENGTH } from '@/lib/site/post-body';
import { siteOwner } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

const COLUMNS = 'id, slug, draft, live, revision, live_revision, updated_at';
type Row = { id: string; slug: string | null; draft: unknown; live: unknown; revision: number; live_revision: number | null; updated_at: string };
const toRow = (row: Row): PostRow[] => {
  const draft = readPost(row.draft);
  return draft ? [{ id: row.id, slug: row.slug, draft, live: readPost(row.live), changed: row.revision !== row.live_revision, updatedAt: row.updated_at }] : [];
};

/** `id` yoksa yazıların listesi, varsa o yazının metniyle birlikte kendisi. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = new URL(request.url).searchParams.get('id');
    if (id === null) {
      const { data, error } = await owner.db.from('lawyer_site_posts').select(COLUMNS).eq('owner', owner.id).order('updated_at', { ascending: false });
      if (storageMissing(error)) return reply({ storage: false, posts: [] });
      return error ? reply({ error: 'Yazılar alınamadı.' }, 503) : reply({ storage: true, posts: (data as Row[]).flatMap(toRow) });
    }
    if (!PHOTO_ID.test(id)) return reply({ error: 'Yazı bulunamadı.' }, 400);
    const { data, error } = await owner.db.from('lawyer_site_posts').select(`${COLUMNS}, draft_body`).eq('owner', owner.id).eq('id', id).maybeSingle();
    if (error) return failure(error, 'Yazı alınamadı.');
    const [post] = data ? toRow(data as Row) : [];
    return post ? reply({ post, body: cleanBody((data as { draft_body: unknown }).draft_body), revision: (data as Row).revision }) : reply({ error: 'Yazı bulunamadı.' }, 404);
  } catch {
    return reply({ error: 'Yazılar alınamadı.' }, 503);
  }
}

/** Taslağı kaydeder; yayındaki kopyaya dokunmaz. Başka sekmede değişmişse 409 döner. */
export async function PUT(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const text = await request.text();
    if (text.length > MAX_BODY_LENGTH) return reply({ error: 'Yazı çok uzun. İki ayrı yazıya bölün.', code: 'TOO_LARGE' }, 413);
    let input: { id?: unknown; post?: unknown; body?: unknown; revision?: unknown; editor?: unknown } | null;
    try {
      input = JSON.parse(text);
    } catch {
      return reply({ error: 'Yazı okunamadı.' }, 400);
    }
    const post = postDraftSchema.safeParse(input?.post);
    const [id, editor, revision] = [String(input?.id), String(input?.editor), Number(input?.revision)];
    if (!post.success || !PHOTO_ID.test(id) || !PHOTO_ID.test(editor) || !Number.isInteger(revision) || revision < 0) return reply({ error: 'Yazı bilgileri geçersiz.' }, 400);
    const value = { draft: post.data, draft_body: cleanBody(input?.body), editor };
    const table = () => owner.db.from('lawyer_site_posts');
    const conflict = () => reply({ error: 'Yazı başka bir sekmede değişti veya silindi.', code: 'STALE' }, 409);
    const current = await table().select('revision, editor').eq('owner', owner.id).eq('id', id).maybeSingle();
    if (current.error) return failure(current.error, 'Yazı kaydedilemedi.');
    if (!current.data) {
      if (revision !== 0) return conflict();
      const all = await table().select('id').eq('owner', owner.id);
      if (all.error) return failure(all.error, 'Yazı kaydedilemedi.');
      if (all.data.length >= MAX_POSTS) return reply({ error: `En çok ${MAX_POSTS} yazı saklanabilir.`, code: 'FULL' }, 409);
      const { error } = await table().insert({ id, owner: owner.id, ...value });
      if (error?.code === '23505') return conflict();
      return error ? failure(error, 'Yazı kaydedilemedi.') : reply({ revision: 1 });
    }
    // Aynı sekmenin yanıtı yolda kalan kaydı çakışma sayılmaz.
    if (current.data.revision !== revision && current.data.editor !== editor) return conflict();
    const next = (current.data.revision as number) + 1;
    const { data, error } = await table().update({ ...value, revision: next, updated_at: new Date().toISOString() }).eq('owner', owner.id).eq('id', id).eq('revision', current.data.revision).select('revision');
    if (error) return failure(error, 'Yazı kaydedilemedi.');
    return data.length ? reply({ revision: next }) : conflict();
  } catch {
    return reply({ error: 'Yazı kaydedilemedi.' }, 503);
  }
}

/** Yazıyı görselleriyle birlikte siler; yayındaysa ziyaretçiye de kapanır. */
export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return reply({ error: 'Yazı bulunamadı.' }, 400);
    const { error } = await owner.db.from('lawyer_site_posts').delete().eq('owner', owner.id).eq('id', id);
    return error ? failure(error, 'Yazı silinemedi.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Yazı silinemedi.' }, 503);
  }
}
