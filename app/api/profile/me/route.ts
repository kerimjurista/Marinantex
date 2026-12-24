import { failure, otherAccount, profileOwner, reply, storageMissing } from '@/lib/personalization/access.server';
import { personalizationPatch } from '@/lib/personalization/settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (request.headers.get('x-lexlieu-local') === 'anonymous') return reply({ member: false });
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const [saved, photo] = await Promise.all([
      owner.db.from('user_personalization').select('settings').eq('owner', owner.id).maybeSingle(),
      owner.db.from('user_avatars').select('kind, version').eq('owner', owner.id),
    ]);
    const off = storageMissing(saved.error);
    // Geçici bir hatada varsayılanlar dönerse kayıtlı tercihlerin üzerine yazılabilir.
    if (saved.error && !off) return reply({ error: 'Tercihler alınamadı.' }, 503);
    const version = (kind: string) => photo.data?.find((row) => row.kind === kind)?.version ?? null;
    return reply({
      member: true,
      id: owner.id,
      name: owner.name,
      email: owner.email,
      role: owner.role,
      settings: saved.data?.settings ?? null,
      avatarVersion: version('photo'),
      coverVersion: version('cover'),
      since: owner.since,
      storage: !off,
    });
  } catch {
    return reply({ error: 'Profil alınamadı.' }, 503);
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const changed = otherAccount(request, owner.id);
    if (changed) return changed;
    const text = await request.text();
    if (text.length > 12_000) return reply({ error: 'Tercihler çok büyük.' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return reply({ error: 'Geçersiz tercih.' }, 400);
    }
    const patch = personalizationPatch.safeParse(body);
    if (!patch.success) return reply({ error: 'Geçersiz tercih.' }, 400);
    const { error } = await owner.db.rpc('save_personalization', { p_owner: owner.id, p_patch: patch.data });
    return error ? failure(error, 'Tercihler kaydedilemedi.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Tercihler kaydedilemedi.' }, 503);
  }
}
