import { randomUUID } from 'node:crypto';
import { failure, otherAccount, profileOwner, reply } from '@/lib/personalization/access.server';
import { checkAvatar, MAX_AVATAR_BYTES } from '@/lib/personalization/avatar-image';
import { betaAllowed, betaRefusal } from '@/lib/site/beta.server';
import { PHOTO_ID } from '@/lib/site/draft';

export const dynamic = 'force-dynamic';

/** Kart fotoğrafını yalnız üyenin kendisi ve onu davet eden site sahibi görür. */
export async function GET(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return new Response(null, { status: owner.status });
    if (!(await betaAllowed(owner.id))) return new Response(null, { status: 403 });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return new Response(null, { status: 400 });
    const find = async (column: 'photo' | 'shown_photo', image: 'image' | 'shown_image') => {
      const { data } = await owner.db.from('lawyer_site_team').select(`owner, member, ${image}`).eq(column, id).maybeSingle();
      const row = data as Record<string, string | null> | null;
      return row && (row.owner === owner.id || row.member === owner.id) ? row[image] : null;
    };
    const image = (await find('photo', 'image')) ?? (await find('shown_photo', 'shown_image'));
    if (!image) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(image, 'base64')), {
      headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', Vary: 'Cookie' },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

/** Üye kendi fotoğrafını yükler. Kartı kaydedene kadar sitede görünmez, site sahibi de "Siteye ekle" demeden yayınlanmaz. */
export async function PUT(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    if (owner.role === 'client') return reply({ error: 'Bu ekran büro üyeleri içindir.' }, 403);
    const refuse = otherAccount(request, owner.id) ?? (await betaRefusal(owner.id));
    if (refuse) return refuse;
    const site = new URL(request.url).searchParams.get('site') ?? '';
    if (!PHOTO_ID.test(site)) return reply({ error: 'Davet bulunamadı.' }, 400);
    if (Number(request.headers.get('content-length')) > MAX_AVATAR_BYTES) return reply({ error: 'Fotoğraf çok büyük.' }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!checkAvatar(bytes, 'site')) return reply({ error: 'Bu fotoğraf kullanılamıyor. Başka bir fotoğraf seçin.' }, 400);
    const { db, id } = owner;
    if (site === id && owner.role !== 'assistant') {
      const made = await db.from('lawyer_site_team').insert({ owner: id, member: id, position: -1 });
      if (made.error && made.error.code !== '23505') return failure(made.error, 'Fotoğraf kaydedilemedi.');
    }
    const photo = randomUUID();
    const { data, error } = await db.from('lawyer_site_team').update({ photo, image: Buffer.from(bytes).toString('base64') }).eq('owner', site).eq('member', id).select('id');
    if (error) return failure(error, 'Fotoğraf kaydedilemedi.');
    return data.length ? reply({ photo: `/api/site/team/photo?id=${photo}` }) : reply({ error: 'Bu davet geri çekilmiş.' }, 404);
  } catch {
    return reply({ error: 'Fotoğraf kaydedilemedi.' }, 503);
  }
}
