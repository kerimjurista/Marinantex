import { createClient } from '@/utils/supabase/server';
import { verifyAndRead } from '@/lib/security/early-read';
import type { UserRole } from '@/types';

export type InternalOfficeRole = Extract<UserRole, 'lawyer' | 'assistant'>;

export async function requireInternalOfficeUser() {
  const supabase = await createClient();

  const { user, error: userError, read } = await verifyAndRead(supabase.auth, (id) => supabase.from('profiles').select('role, bureau_id').eq('id', id).single());

  if (userError || !user) {
    return { ok: false as const, status: 401, message: 'Oturum doğrulanamadı.' };
  }

  const { data: profile, error: profileError } = await read();

  if (profileError || !profile) {
    return { ok: false as const, status: 403, message: 'Profil doğrulanamadı.' };
  }

  if (profile.role !== 'lawyer' && profile.role !== 'assistant') {
    return { ok: false as const, status: 403, message: 'Bu alan sadece ofis ekibine açıktır.' };
  }

  if (!profile.bureau_id) {
    return { ok: false as const, status: 403, message: 'Büro kapsamı doğrulanamadı.' };
  }

  return {
    ok: true as const,
    userId: user.id,
    role: profile.role as InternalOfficeRole,
    bureauId: profile.bureau_id,
    nobleraiChoice: user.user_metadata?.noblerai_v1,
    supabase,
  };
}
