import { failure, profileOwner, reply } from '@/lib/personalization/access.server';

/** Yönetici, veritabanındaki listede olandır. Diğer herkese ekranın var olduğu da söylenmez. */
export async function siteAdmin() {
  const owner = await profileOwner();
  if (!owner.ok) return { refuse: reply({ error: 'Oturum doğrulanamadı.' }, owner.status) };
  const { data, error } = await owner.db.from('lawyer_site_admins').select('owner').eq('owner', owner.id).maybeSingle();
  if (error) return { refuse: failure(error, 'Yetki doğrulanamadı.') };
  return data ? { owner } : { refuse: reply({ error: 'Sayfa bulunamadı.' }, 404) };
}
