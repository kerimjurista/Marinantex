import { failure, reply } from '@/lib/personalization/access.server';
import { draftProblems, MAX_VERSIONS, PHOTO_ID, readDraft, shows } from '@/lib/site/draft';
import { identityOf, sameIdentity } from '@/lib/site/address';
import { dropUnusedPhotos, openFor, siteOwner, siteStatus } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

/** Kayıtlı bir sürümün içeriği; taslağa geri almak için. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return reply({ error: 'Sürüm bulunamadı.' }, 400);
    const { data, error } = await owner.db.from('lawyer_site_versions').select('site').eq('owner', owner.id).eq('id', id).maybeSingle();
    if (error) return failure(error, 'Sürüm alınamadı.');
    const site = readDraft(data?.site);
    return site ? reply({ site }) : reply({ error: 'Sürüm bulunamadı.' }, 404);
  } catch {
    return reply({ error: 'Sürüm alınamadı.' }, 503);
  }
}

/** Kaydedilmiş taslağın o anki hâlini yeni sürüm yapar. Ekranda görülenle aynı olsun diye sürüm numarası denetlenir. */
export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const { db, id } = owner;
    const body = (await request.json().catch(() => null)) as { revision?: unknown; address?: unknown } | null;
    const revision = Number(body?.revision);
    const current = await db.from('lawyer_sites').select('draft, revision, address').eq('owner', id).maybeSingle();
    if (current.error) return failure(current.error, 'Sürüm kaydedilemedi.');
    const draft = readDraft(current.data?.draft);
    if (!draft || current.data?.revision !== revision) return reply({ error: 'Taslak başka bir sekmede değişti.', code: 'STALE' }, 409);
    const problems = draftProblems(draft);
    if (problems.length) return reply({ error: problems[0].text }, 400);

    // Siteler açılmadan kaydedilen sürüm yayına çıkmaz; açıldığında avukatın yeniden "Yayınla" demesi gerekir.
    let place: { online: boolean; address?: string } = { online: false };
    if (openFor(owner.email)) {
      const status = await siteStatus(owner);
      if (status.blocked !== null) return reply({ error: 'Siteniz yönetici tarafından kapatıldı.', code: 'BLOCKED' }, 403);
      if (!status.approved || !sameIdentity(status.approved, identityOf(draft))) return reply({ error: 'Bu bilgilerle yayınlamak için baro kaydı onayı gerekir.', code: 'CHECK' }, 403);
      const address = String(body?.address ?? status.address ?? '');
      if (address !== status.address && !status.choices.includes(address)) return reply({ error: 'Bu adres kullanılamıyor. Listeden başka bir adres seçin.', code: 'ADDRESS' }, 409);
      place = { online: true, address };
    }

    let photo = shows(draft, 'photo') ? draft.photo : null;
    if (photo === 'profil') {
      // Profil fotoğrafı sonradan değişse de kaydedilen sürüm aynı kalır.
      const avatar = await db.from('user_avatars').select('image').eq('owner', id).eq('kind', 'photo').maybeSingle();
      if (avatar.error) return failure(avatar.error, 'Sürüm kaydedilemedi.');
      photo = null;
      if (avatar.data) {
        const copy = await db.from('lawyer_site_photos').insert({ owner: id, image: avatar.data.image }).select('id').single();
        if (copy.error) return failure(copy.error, 'Sürüm kaydedilemedi.');
        photo = copy.data.id as string;
      }
    }
    const version = await db.from('lawyer_site_versions').insert({ owner: id, site: { ...draft, photo, ...(draft.photo === 'profil' && { fromProfile: true }) } }).select('id, created_at').single();
    if (version.error) return failure(version.error, 'Sürüm kaydedilemedi.');
    const done = await db.from('lawyer_sites').update({ published: version.data.id, ...place }).eq('owner', id);
    if (done.error) {
      await db.from('lawyer_site_versions').delete().eq('owner', id).eq('id', version.data.id);
      if (done.error.code === '23505') return reply({ error: 'Bu adres az önce alındı. Listeden başka bir adres seçin.', code: 'ADDRESS' }, 409);
      return failure(done.error, 'Sürüm kaydedilemedi.');
    }
    const left = current.data.address as string | null;
    if (place.address && left && left !== place.address) {
      const old = db.from('lawyer_site_old_addresses');
      const kept = await old.upsert({ address: left, owner: id }, { onConflict: 'address' });
      if (kept.error) console.error('site_old_address_failed', kept.error.code);
    }
    const all = await db.from('lawyer_site_versions').select('id, created_at').eq('owner', id).order('created_at', { ascending: false });
    const rows = (all.data ?? [version.data]) as { id: string; created_at: string }[];
    const old = rows.slice(MAX_VERSIONS).map((row) => row.id);
    if (old.length) await db.from('lawyer_site_versions').delete().eq('owner', id).in('id', old);
    await dropUnusedPhotos(owner, []).catch(() => {});
    return reply({ status: await siteStatus(owner), published: version.data.id, versions: rows.slice(0, MAX_VERSIONS).map((row) => ({ id: row.id, at: row.created_at })) });
  } catch {
    return reply({ error: 'Sürüm kaydedilemedi.' }, 503);
  }
}

/** Siteyi yayından kaldırır. Taslak, sürümler ve adres avukatta kalır. */
export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const { error } = await owner.db.from('lawyer_sites').update({ online: false }).eq('owner', owner.id);
    return error ? failure(error, 'Site yayından kaldırılamadı.') : reply({ status: await siteStatus(owner) });
  } catch {
    return reply({ error: 'Site yayından kaldırılamadı.' }, 503);
  }
}
