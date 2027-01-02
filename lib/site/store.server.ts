import { otherAccount, profileOwner, reply } from '@/lib/personalization/access.server';
import { readPersonalization } from '@/lib/personalization/settings';
import { isPro } from '@/lib/pro.server';
import { betaRefusal } from './beta.server';
import { addressBases, addressChoices, siteUrl, type Identity, type SiteStatus } from './address';
import { PHOTO_ID, type ProfileSource } from './draft';
import { liveDomain, siteOpen } from './live.server';

type Owner = Extract<Awaited<ReturnType<typeof profileOwner>>, { ok: true }>;

/** Site avukatın kendisinindir: müvekkil ve asistan hesabı site açamaz. Bürosuz üye de avukat olabilir. */
export async function siteOwner(request: Request): Promise<{ owner: Owner; refuse?: undefined } | { refuse: Response; owner?: undefined }> {
  const owner = await profileOwner();
  if (!owner.ok) return { refuse: reply({ error: 'Oturum doğrulanamadı.' }, owner.status) };
  if (owner.role === 'client' || owner.role === 'assistant') return { refuse: reply({ error: 'Web sitesini avukat hesabı hazırlar.' }, 403) };
  const refuse = otherAccount(request, owner.id) ?? (await betaRefusal(owner.id));
  return refuse ? { refuse } : { owner };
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
    db.from('lawyer_sites').select('photo:draft->>photo, scene:draft->>scene, extras:draft->extras').eq('owner', id).maybeSingle(),
    db.from('lawyer_site_versions').select('photo:site->>photo, scene:site->>scene, extras:site->extras').eq('owner', id),
    db.from('lawyer_site_photos').select('id, created_at').eq('owner', id),
  ]);
  // Kullanılanlar okunamadıysa hiçbir şey silinmez.
  if (site.error || versions.error || photos.error) return;
  type Used = { photo?: string | null; scene?: string | null; extras?: { image?: string | null }[] | null };
  const used = new Set<unknown>([...keep, ...[site.data as Used | null, ...(versions.data as Used[])].flatMap((row) => [row?.photo, row?.scene, ...(Array.isArray(row?.extras) ? row.extras.map(({ image }) => image) : [])])]);
  // Az önce yüklenen fotoğraf, taslak henüz kaydedilmediği için kullanılmıyor görünebilir.
  const fresh = new Date(Date.now() - 3_600_000).toISOString();
  const unused = (photos.data as { id: string; created_at: string }[]).filter((row) => PHOTO_ID.test(row.id) && !used.has(row.id) && !(row.created_at > fresh)).map((row) => row.id);
  if (unused.length) await db.from('lawyer_site_photos').delete().eq('owner', id).in('id', unused);
}

export type CheckRow = { request: Identity | null; code: string | null; sent_at: string | null; note: string | null; approved: Identity | null; blocked_at: string | null; block_note: string | null };
export const CHECK_COLUMNS = 'request, code, sent_at, note, approved, blocked_at, block_note';

/** Deneme döneminde yalnız listedeki e-postalar site yayınlayabilir; diğerleri taslak hazırlar. Liste boşsa herkese açıktır. */
export function openFor(email: string | null | undefined): boolean {
  const invited = (process.env.LAWYER_SITES_TRIAL ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return siteOpen() && (!invited.length || invited.includes((email ?? '').trim().toLowerCase()));
}

/** Avukatın kendi ekranında gördüğü yayın durumu. */
export async function siteStatus({ db, id, email }: Owner): Promise<SiteStatus> {
  const [site, check, admin, domain, pro] = await Promise.all([
    db.from('lawyer_sites').select('address, online').eq('owner', id).maybeSingle(),
    db.from('lawyer_site_checks').select(CHECK_COLUMNS).eq('owner', id).maybeSingle(),
    db.from('lawyer_site_admins').select('owner').eq('owner', id).maybeSingle(),
    liveDomain(id),
    isPro(id),
  ]);
  const error = site.error ?? check.error ?? admin.error;
  if (error) throw error;
  const row = check.data as CheckRow | null;
  const address = (site.data?.address as string | null | undefined) ?? null;
  return {
    open: openFor(email),
    address,
    url: address && (domain && pro ? `https://${domain}` : siteUrl(address)),
    online: siteOpen() && Boolean(site.data?.online) && Boolean(row?.approved) && !row?.blocked_at,
    pending: row?.request ? { identity: row.request, code: row.code ?? '' } : null,
    note: row?.note ?? null,
    approved: row?.approved ?? null,
    blocked: row?.blocked_at ? (row.block_note ?? '') : null,
    choices: row?.approved ? await freeAddresses({ db, id }, row.approved) : [],
    admin: Boolean(admin.data),
    pro,
  };
}

export async function freeAddresses({ db, id }: Pick<Owner, 'db' | 'id'>, identity: Identity): Promise<string[]> {
  const bases = addressBases(identity);
  const wanted = bases.flatMap((base) => [base, ...Array.from({ length: 9 }, (_, n) => `${base}-${identity.registry}${n ? `-${n + 1}` : ''}`)]);
  const [now, old] = await Promise.all([
    db.from('lawyer_sites').select('owner, address').in('address', wanted),
    db.from('lawyer_site_old_addresses').select('owner, address').in('address', wanted),
  ]);
  if (now.error ?? old.error) throw now.error ?? old.error;
  return addressChoices(identity, new Set(([...now.data!, ...old.data!] as { owner: string; address: string }[]).filter((row) => row.owner !== id).map((row) => row.address)));
}
