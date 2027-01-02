import { failure, otherAccount, profileOwner, reply } from '@/lib/personalization/access.server';
import { SOCIAL_OPEN } from '@/lib/page-routes';
import { canSeeMember } from '@/lib/social/members';
import { checkAvatar, MAX_AVATAR_BYTES, type ImageKind } from '@/lib/personalization/avatar-image';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const imageKind = (request: Request): ImageKind =>
  new URL(request.url).searchParams.get('kind') === 'cover' ? 'cover' : 'photo';

/** Kişi kendi fotoğrafını, büro çalışanı ayrıca bürosundaki ekibin ve LexWoow'daki avukatların fotoğrafını görür. Kapağı yalnızca sahibi görür. */
export async function GET(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return new Response(null, { status: owner.status });
    const kind = imageKind(request);
    const target = (kind === 'photo' && new URL(request.url).searchParams.get('user')) || owner.id;
    if (!UUID.test(target)) return new Response(null, { status: 400 });
    if (target !== owner.id) {
      const { data: member } = await owner.db.from('profiles').select('id, role, bureau_id, is_private').eq('id', target).maybeSingle();
      const viewer = { id: owner.id, role: owner.role, bureau_id: owner.bureau };
      const outside = member?.bureau_id !== owner.bureau;
      if (!member || !canSeeMember(viewer, member) || (outside && (!SOCIAL_OPEN || member.is_private)))
        return new Response(null, { status: 404 });
    }
    const { data } = await owner.db.from('user_avatars').select('image').eq('owner', target).eq('kind', kind).maybeSingle();
    if (!data) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(data.image as string, 'base64')), {
      headers: {
        'Content-Type': 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        // Adres her yeni fotoğrafta değişir.
        'Cache-Control': 'private, max-age=86400',
        Vary: 'Cookie',
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const changed = otherAccount(request, owner.id);
    if (changed) return changed;
    if (Number(request.headers.get('content-length')) > MAX_AVATAR_BYTES) return reply({ error: 'Fotoğraf çok büyük.' }, 413);
    const kind = imageKind(request);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!checkAvatar(bytes, kind)) return reply({ error: 'Bu fotoğraf kullanılamıyor. Başka bir fotoğraf seçin.' }, 400);
    const version = crypto.randomUUID();
    const { error } = await owner.db.from('user_avatars').upsert({
      owner: owner.id,
      kind,
      version,
      image: Buffer.from(bytes).toString('base64'),
      updated_at: new Date().toISOString(),
    });
    return error ? failure(error, 'Fotoğraf kaydedilemedi.') : reply({ version });
  } catch {
    return reply({ error: 'Fotoğraf kaydedilemedi.' }, 503);
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const changed = otherAccount(request, owner.id);
    if (changed) return changed;
    const { error } = await owner.db.from('user_avatars').delete().eq('owner', owner.id).eq('kind', imageKind(request));
    return error ? failure(error, 'Fotoğraf kaldırılamadı.') : reply({ ok: true });
  } catch {
    return reply({ error: 'Fotoğraf kaldırılamadı.' }, 503);
  }
}
