import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { personalMember } from '@/lib/security/personal-member';

export type ProfileRole = 'lawyer' | 'assistant' | 'client';

export const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Tablolar henüz kurulmamışsa tercihler yalnızca tarayıcıda kalır. */
export function storageMissing(error: { code?: string } | null): boolean {
  return ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error?.code ?? '');
}

export function failure(error: { code?: string }, message: string): Response {
  return storageMissing(error)
    ? reply({ error: 'Hesapta saklama henüz açık değil.', code: 'STORAGE_OFF' }, 503)
    : reply({ error: message }, 500);
}

/** Sayfa açıkken başka hesaba geçildiyse eski sekme yeni hesaba yazamaz. */
export function otherAccount(request: Request, id: string): Response | null {
  const expected = new URL(request.url).searchParams.get('owner');
  return expected && expected !== id ? reply({ error: 'Başka bir hesaba geçildi. Sayfayı yenileyin.', code: 'OWNER_CHANGED' }, 409) : null;
}

/** Oturumdaki kullanıcı; büro üyesi, müvekkil veya bürosuz kişisel üye olabilir. */
export async function profileOwner() {
  const client = await createClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) return { ok: false as const, status: 401 };
  const profile = await client.from('profiles').select('full_name, role, bureau_id').eq('id', user.id).maybeSingle();
  if (profile.error) return { ok: false as const, status: 503 };
  if (!profile.data && !personalMember(user)) return { ok: false as const, status: 403 };
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const metaName = [meta?.full_name, meta?.name].find((value): value is string => typeof value === 'string');
  return {
    ok: true as const,
    id: user.id,
    email: user.email ?? null,
    since: user.created_at ?? null,
    name: ((profile.data?.full_name as string | undefined) ?? metaName ?? '').trim().slice(0, 120),
    role: (profile.data?.role as ProfileRole | undefined) ?? null,
    bureau: (profile.data?.bureau_id as string | null | undefined) ?? null,
    db: createAdminClient(),
  };
}
