import { otherAccount, profileOwner, reply } from '@/lib/personalization/access.server';
import { readPersonalization } from '@/lib/personalization/settings';
import { PHOTO_ID, type ProfileSource } from './draft';

type Owner = Extract<Awaited<ReturnType<typeof profileOwner>>, { ok: true }>;

/** Site avukatın kendisinindir: müvekkil ve asistan hesabı site açamaz. Bürosuz üye de avukat olabilir. */
export async function siteOwner(request: Request): Promise<{ owner: Owner; refuse?: undefined } | { refuse: Response; owner?: undefined }> {
  const owner = await profileOwner();
  if (!owner.ok) return { refuse: reply({ error: 'Oturum doğrulanamadı.' }, owner.status) };
  if (owner.role === 'client' || owner.role === 'assistant') return { refuse: reply({ error: 'Web sitesini avukat hesabı hazırlar.' }, 403) };
  const changed = otherAccount(request, owner.id);
  return changed ? { refuse: changed } : { owner };
}

export async function profileSource(owner: Owner): Promise<ProfileSource> {
  const [saved, photo, office] = await Promise.all([
    owner.db.from('user_personalization').select('settings').eq('owner', owner.id).maybeSingle(),
    owner.db.from('user_avatars').select('version').eq('owner', owner.id).eq('kind', 'photo').maybeSingle(),
    owner.bureau ? owner.db.from('bureaus').select('name').eq('id', owner.bureau).maybeSingle() : null,
  ]);
  const { title, about, card } = readPersonalization(saved.data?.settings);
  return { name: owner.name, email: owner.email, title, about, card, office: String(office?.data?.name ?? ''), hasPhoto: Boolean(photo.data) };
}

/** Ne taslakta ne de kayıtlı bir sürümde kullanılan fotoğraflar silinir. Yarım kalırsa bir sonraki kayıtta yeniden denenir. */
export async function dropUnusedPhotos({ db, id }: Owner, keep: string[]) {
  const [site, versions, photos] = await Promise.all([
    db.from('lawyer_sites').select('photo:draft->>photo').eq('owner', id).maybeSingle(),
    db.from('lawyer_site_versions').select('photo:site->>photo').eq('owner', id),
    db.from('lawyer_site_photos').select('id').eq('owner', id),
  ]);
  // Kullanılanlar okunamadıysa hiçbir şey silinmez.
  if (site.error || versions.error || photos.error) return;
  const used = new Set<unknown>([...keep, (site.data as { photo?: string } | null)?.photo, ...(versions.data as { photo?: string }[]).map((row) => row.photo)]);
  const unused = (photos.data as { id: string }[]).map((row) => row.id).filter((photo) => PHOTO_ID.test(photo) && !used.has(photo));
  if (unused.length) await db.from('lawyer_site_photos').delete().eq('owner', id).in('id', unused);
}
