import { readPersonalization } from '@/lib/personalization/settings';
import { createAdminClient } from '@/utils/supabase/admin';
import { canSeeMember, PRIVATE_NAME, sharedDetails, type SharedDetail, type SocialMember } from './members';

const COLUMNS = 'id, full_name, username, avatar_url, role, bureau_id, is_private';
type Row = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  role: string | null;
  bureau_id: string | null;
  is_private: boolean | null;
};
type Admin = ReturnType<typeof createAdminClient>;

async function toMembers(db: Admin, viewer: Row, rows: Row[]): Promise<Map<string, SocialMember>> {
  const visible = rows.filter((row) => canSeeMember(viewer, row));
  const members = new Map<string, SocialMember>();
  if (!visible.length) return members;
  const photos = await db
    .from('user_avatars')
    .select('owner, version')
    .in(
      'owner',
      visible.map((row) => row.id),
    )
    .eq('kind', 'photo');
  const versions = new Map((photos.data ?? []).map((photo) => [photo.owner as string, photo.version as string]));
  for (const row of visible) {
    const version = versions.get(row.id);
    members.set(
      row.id,
      hidden(viewer, row)
        ? { id: row.id, full_name: PRIVATE_NAME, username: null, avatar_url: null }
        : {
            id: row.id,
            full_name: row.full_name ?? 'İsimsiz üye',
            username: row.username,
            avatar_url: version ? `/api/profile/avatar?user=${row.id}&v=${version}` : row.avatar_url,
          },
    );
  }
  return members;
}

/** Hesabını gizleyen üyeyi yalnızca kendi bürosu adıyla görür. */
const hidden = (viewer: Row, row: Row) =>
  Boolean(row.is_private) && row.id !== viewer.id && row.bureau_id !== viewer.bureau_id;

async function findViewer(db: Admin, viewerId: string): Promise<Row | null> {
  const { data } = await db.from('profiles').select(COLUMNS).eq('id', viewerId).maybeSingle();
  return data as Row | null;
}

/** Profil satırında telefon ve adres de durduğu için satır açılmaz; ad ve fotoğraf sunucudan verilir. */
export async function socialMembers(
  viewerId: string,
  ids: (string | null | undefined)[],
): Promise<Map<string, SocialMember>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].slice(0, 200);
  if (!wanted.length) return new Map();
  const db = createAdminClient();
  const [viewer, rows] = await Promise.all([
    findViewer(db, viewerId),
    db.from('profiles').select(COLUMNS).in('id', wanted),
  ]);
  return viewer ? toMembers(db, viewer, (rows.data ?? []) as Row[]) : new Map();
}

export async function searchSocialMembers(viewerId: string, query: string, limit = 10): Promise<SocialMember[]> {
  // Süzgeç dilinin özel karakterleri aramaya karışmasın.
  const text = query.replace(/[%_*,.()"\\:]/g, ' ').trim();
  if (text.length < 2) return [];
  const db = createAdminClient();
  const viewer = await findViewer(db, viewerId);
  if (!viewer?.bureau_id) return [];
  const { data } = await db
    .from('profiles')
    .select(COLUMNS)
    .in('role', ['lawyer', 'assistant'])
    .or(`username.ilike.%${text}%,full_name.ilike.%${text}%`)
    .or(`role.eq.lawyer,bureau_id.eq.${viewer.bureau_id}`)
    .neq('id', viewerId)
    .limit(limit * 2);
  const rows = ((data ?? []) as Row[]).filter((row) => !hidden(viewer, row));
  return [...(await toMembers(db, viewer, rows)).values()].slice(0, limit);
}

export type MemberProfile = SocialMember & {
  details: SharedDetail[];
  /** Paylaşımlarını yalnızca onayladığı takipçilere açtı. */
  postsPrivate: boolean;
};

export async function memberProfile(viewerId: string, memberId: string): Promise<MemberProfile | null> {
  const member = (await socialMembers(viewerId, [memberId])).get(memberId);
  if (!member) return null;
  const db = createAdminClient();
  const [saved, privacy] = await Promise.all([
    db.from('user_personalization').select('settings').eq('owner', memberId).maybeSingle(),
    db.from('profiles').select('is_social_private').eq('id', memberId).maybeSingle(),
  ]);
  const settings = readPersonalization(saved.data?.settings);
  const profile = { ...member, details: [], postsPrivate: privacy.data?.is_social_private === true };
  if (member.full_name === PRIVATE_NAME || !settings.shared.length) return profile;
  // Hesap e-postası yalnızca kişi e-postasını açtıysa ve karta başka adres yazmadıysa okunur.
  const account =
    settings.shared.includes('email') && !settings.card.email ? await db.auth.admin.getUserById(memberId) : null;
  return { ...profile, details: sharedDetails(settings, account?.data.user?.email ?? null) };
}
