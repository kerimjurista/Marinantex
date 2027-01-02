import { createAdminClient } from '@/utils/supabase/admin';
import { PHOTO_ID } from './draft';
import type { LiveSite } from './live.server';
import { readCard, type Person } from './team';

type Row = { member: string; slug: string; shown: unknown; shown_photo: string | null };
/** Sitede görünen kişiler. Bürodan ayrılanın kaydı silinmese de sitede kalmaz. */
export async function livePeople(owner: string, photoPath = '/foto/'): Promise<{ people: Person[]; ownerCard: boolean }> {
  const db = createAdminClient();
  const { data, error } = await db.from('lawyer_site_team').select('member, slug, shown, shown_photo').eq('owner', owner).order('position', { ascending: true });
  if (error) throw error;
  const rows = (data as Row[]).filter((row) => row.shown);
  if (!rows.length) return { people: [], ownerCard: false };
  const inside = await officeMates(owner, rows.map((row) => row.member));
  const shown = rows.filter((row) => row.member === owner || inside.has(row.member));
  return {
    people: shown.flatMap((row) => {
      const card = readCard(row.shown);
      return card ? [{ slug: row.slug, card, photo: card.photo && row.shown_photo ? photoPath + row.shown_photo : null }] : [];
    }),
    ownerCard: shown.some((row) => row.member === owner),
  };
}
/** Verilenlerden, site sahibiyle bugün aynı büroda olanlar. */
export async function officeMates(owner: string, members: string[]): Promise<Set<string>> {
  const { data, error } = await createAdminClient().from('profiles').select('id, bureau_id, role').in('id', [...new Set([owner, ...members])]);
  if (error) throw error;
  const rows = data as { id: string; bureau_id: string | null; role: string }[];
  const office = rows.find((row) => row.id === owner)?.bureau_id;
  return new Set(office ? rows.filter((row) => row.bureau_id === office && row.role !== 'client').map((row) => row.id) : []);
}

/** Yalnız sitede görünen kişinin fotoğrafı verilir. */
export async function livePersonPhoto({ owner }: Pick<LiveSite, 'owner'>, id: string): Promise<Uint8Array | null> {
  if (!PHOTO_ID.test(id)) return null;
  const { data, error } = await createAdminClient().from('lawyer_site_team').select('member, shown, shown_image').eq('owner', owner).eq('shown_photo', id).maybeSingle();
  if (error) throw error;
  if (!data?.shown_image || !readCard(data.shown)?.photo) return null;
  if (data.member !== owner && !(await officeMates(owner, [data.member as string])).has(data.member as string)) return null;
  return new Uint8Array(Buffer.from(data.shown_image as string, 'base64'));
}
