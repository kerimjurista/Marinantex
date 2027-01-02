import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import type { SiteMessage } from '@/lib/site/contact';
import { PHOTO_ID } from '@/lib/site/draft';
import { siteOwner } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';
type Row = Omit<SiteMessage, 'at' | 'read'> & { created_at: string; read_at: string | null };

/** Mesajları yalnız sitenin sahibi okur. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const { data, error } = await owner.db.from('lawyer_site_messages').select('id, name, email, phone, message, created_at, read_at').eq('owner', owner.id).order('created_at', { ascending: false }).limit(300);
    if (storageMissing(error)) return reply({ storage: false, messages: [] });
    if (error) return failure(error, 'Mesajlar alınamadı.');
    return reply({ storage: true, messages: (data as Row[]).map(({ created_at, read_at, ...row }) => ({ id: row.id, name: row.name, email: row.email, phone: row.phone, message: row.message, at: created_at, read: Boolean(read_at) })) });
  } catch {
    return reply({ error: 'Mesajlar alınamadı.' }, 503);
  }
}

const target = (request: Request) => {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  return PHOTO_ID.test(id) ? id : null;
};
/** Mesajı okundu veya okunmadı yapar. */
export async function PATCH(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = target(request);
    const read = ((await request.json().catch(() => null)) as { read?: unknown } | null)?.read;
    if (!id || typeof read !== 'boolean') return reply({ error: 'Mesaj bulunamadı.' }, 400);
    const { error } = await owner.db.from('lawyer_site_messages').update({ read_at: read ? new Date().toISOString() : null }).eq('owner', owner.id).eq('id', id);
    return error ? failure(error, 'Mesaj güncellenemedi.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Mesaj güncellenemedi.' }, 503);
  }
}

export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = target(request);
    if (!id) return reply({ error: 'Mesaj bulunamadı.' }, 400);
    const { error } = await owner.db.from('lawyer_site_messages').delete().eq('owner', owner.id).eq('id', id);
    return error ? failure(error, 'Mesaj silinemedi.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Mesaj silinemedi.' }, 503);
  }
}
