import type { createAdminClient } from '@/utils/supabase/admin';
import { readPersonalization, type AvatarColor } from './settings';

export type TeamCard = { title: string; about: string; avatarColor: AvatarColor; avatarVersion: string | null };

/** Ekip listesindeki fotoğraf ve kısa tanıtımlar. Alınamazsa liste fotoğrafsız gösterilir. */
export async function teamCards(db: ReturnType<typeof createAdminClient>, ids: string[]): Promise<Map<string, TeamCard>> {
  const cards = new Map<string, TeamCard>();
  if (!ids.length) return cards;
  const [settings, photos] = await Promise.all([
    db.from('user_personalization').select('owner, settings').in('owner', ids),
    db.from('user_avatars').select('owner, version').in('owner', ids),
  ]);
  const versions = new Map((photos.data ?? []).map((row) => [row.owner as string, row.version as string]));
  const saved = new Map((settings.data ?? []).map((row) => [row.owner as string, row.settings as unknown]));
  for (const id of ids) {
    const { title, about, avatarColor } = readPersonalization(saved.get(id));
    cards.set(id, { title, about, avatarColor, avatarVersion: versions.get(id) ?? null });
  }
  return cards;
}
