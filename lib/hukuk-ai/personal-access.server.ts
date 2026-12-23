import { personalMember } from '@/lib/security/personal-member';
import { createClient } from '@/utils/supabase/server';

/** Bürosu olmayan bireysel üyenin oturumu. */
export async function personalAccess() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !personalMember(user)) return { ok: false as const, status: 401, message: 'Oturum bulunamadı.' };
  return {
    ok: true as const,
    userId: user.id,
    bureauId: user.id,
    supabase,
    nobleraiChoice: user.user_metadata?.noblerai_v1,
  };
}
