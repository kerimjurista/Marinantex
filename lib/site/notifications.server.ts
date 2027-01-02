import type { OfficeNotification } from '@/lib/office/notifications';
import type { createAdminClient } from '@/utils/supabase/admin';

type Row = { owner: string; request: { name?: string; bar?: string } | null; sent_at: string | null; note: string | null; approved_at: string | null };
const COLUMNS = 'owner, request, sent_at, note, approved_at';

/** Baro kaydı onayının iki tarafı (yöneticiye bekleyen istekler, avukata sonuç) ve sitedeki formdan gelen okunmamış mesajlar. */
export async function siteNotifications(db: ReturnType<typeof createAdminClient>, user: string, since: string): Promise<OfficeNotification[]> {
  const checks = () => db.from('lawyer_site_checks').select(COLUMNS);
  const [own, admin] = await Promise.all([checks().eq('owner', user).maybeSingle(), db.from('lawyer_site_admins').select('owner').eq('owner', user).maybeSingle()]);
  const items: OfficeNotification[] = [];
  const mine = own.data as Row | null;
  const add = (id: string, title: string, detail: string, actionUrl: string, createdAt: string) => items.push({ id, category: 'tasks', title, detail, actionUrl, createdAt });
  if (mine?.approved_at && mine.approved_at >= since && !mine.note && !mine.request) add(`site-onay-${mine.approved_at}`, 'Baro kaydınız onaylandı', 'Sitenizi artık yayınlayabilirsiniz.', '/dashboard/site?adim=onizleme', mine.approved_at);
  if (mine?.note && mine.sent_at && mine.sent_at >= since) add(`site-ret-${mine.sent_at}`, 'Siteniz onaylanmadı', mine.note, '/dashboard/site?adim=onizleme', mine.sent_at);
  // Mesajlar okunamasa da öteki bildirimler gelir.
  const letters = await db.from('lawyer_site_messages').select('id, name, created_at').eq('owner', user).is('read_at', null).order('created_at', { ascending: false }).limit(20);
  for (const letter of (letters.data ?? []) as { id: string; name: string; created_at: string }[])
    if (letter.created_at >= since) add(`site-mesaj-${letter.id}`, 'Sitenizden yeni mesaj', letter.name, '/dashboard/site/mesajlar', letter.created_at);
  if (admin.data) {
    // Bekleyen istek eskise de listeden düşmez.
    const { data } = await checks().not('request', 'is', null).order('sent_at', { ascending: false }).limit(20);
    for (const row of (data ?? []) as Row[])
      if (row.sent_at) add(`site-istek-${row.owner}-${row.sent_at}`, 'Site onayı bekliyor', [row.request?.name, row.request?.bar].filter(Boolean).join(', '), '/dashboard/site/onaylar', row.sent_at);
  }
  return items;
}
