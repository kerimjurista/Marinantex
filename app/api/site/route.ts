import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import { liveCopy, PHOTO_ID, readDraft, siteDraftSchema } from '@/lib/site/draft';
import { profileSource, siteOwner, siteStatus } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const [source, site, versions, status] = await Promise.all([
      profileSource(owner),
      owner.db.from('lawyer_sites').select('draft, revision, published').eq('owner', owner.id).maybeSingle(),
      owner.db.from('lawyer_site_versions').select('id, created_at').eq('owner', owner.id).order('created_at', { ascending: false }),
      siteStatus(owner).catch(() => null),
    ]);
    if (storageMissing(site.error)) return reply({ storage: false, source, draft: null, revision: 0, published: null, versions: [], status: null });
    // Boş taslak dönerse kayıtlı taslağın üzerine yazılabilir.
    if (site.error || versions.error || !status) return reply({ error: 'Siteniz alınamadı.' }, 503);
    // Taslakla karşılaştırılır: yayınlanmamış değişiklik varsa ekran söyler. Okunamazsa yalnız o uyarı çıkmaz.
    const live = site.data?.published ? await owner.db.from('lawyer_site_versions').select('site').eq('owner', owner.id).eq('id', site.data.published).maybeSingle() : null;
    return reply({
      storage: true,
      source,
      draft: readDraft(site.data?.draft),
      revision: site.data?.revision ?? 0,
      published: site.data?.published ?? null,
      live: liveCopy(live?.data?.site),
      status,
      versions: versions.data.map((row) => ({ id: row.id as string, at: row.created_at as string })),
    });
  } catch {
    return reply({ error: 'Siteniz alınamadı.' }, 503);
  }
}

/** Yalnız son hâli gören sekme yazar. Başka sekmede değişmişse taslak ezilmez, 409 döner. */
export async function PUT(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const text = await request.text();
    if (text.length > 160_000) return reply({ error: 'Site bilgileri çok uzun.' }, 413);
    let body: { draft?: unknown; revision?: unknown; editor?: unknown } | null;
    try {
      body = JSON.parse(text);
    } catch {
      return reply({ error: 'Site bilgileri okunamadı.' }, 400);
    }
    const draft = siteDraftSchema.safeParse(body?.draft);
    const revision = Number(body?.revision);
    const editor = String(body?.editor);
    if (!draft.success || !Number.isInteger(revision) || revision < 0 || !PHOTO_ID.test(editor)) return reply({ error: 'Site bilgileri geçersiz.' }, 400);
    const { db, id } = owner;
    const current = await db.from('lawyer_sites').select('revision, editor').eq('owner', id).maybeSingle();
    if (current.error) return failure(current.error, 'Taslak kaydedilemedi.');
    const conflict = () => reply({ error: 'Taslak başka bir sekmede değişti.', code: 'STALE' }, 409);
    if (!current.data) {
      if (revision !== 0) return conflict();
      const { error } = await db.from('lawyer_sites').insert({ owner: id, draft: draft.data, editor });
      if (error?.code === '23505') return conflict();
      return error ? failure(error, 'Taslak kaydedilemedi.') : reply({ revision: 1 });
    }
    // Aynı sekmenin yanıtı yolda kalan kaydı çakışma sayılmaz.
    if (current.data.revision !== revision && current.data.editor !== editor) return conflict();
    const next = (current.data.revision as number) + 1;
    const { data, error } = await db
      .from('lawyer_sites')
      .update({ draft: draft.data, revision: next, editor, updated_at: new Date().toISOString() })
      .eq('owner', id)
      .eq('revision', current.data.revision)
      .select('revision');
    if (error) return failure(error, 'Taslak kaydedilemedi.');
    return data.length ? reply({ revision: next }) : conflict();
  } catch {
    return reply({ error: 'Taslak kaydedilemedi.' }, 503);
  }
}
