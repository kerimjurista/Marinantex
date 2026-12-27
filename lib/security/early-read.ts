import type { SupabaseClient, User } from '@supabase/supabase-js';

/** Oturum anahtarındaki kullanıcı kimliği. İmzası denetlenmez; tek başına yetki vermez. */
export function tokenUserId(token: string | undefined): string | null {
  try {
    const part = token?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(part ?? '')) as { sub?: unknown };
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
}

type Result = { error: unknown };

/**
 * Oturum doğrulaması ile kullanıcının profilini aynı anda ister; arka arkaya beklemez.
 * Kararı yine doğrulama verir: `read` yalnız doğrulanan kullanıcının kaydını döndürür, kimlik tutmazsa yeniden okur.
 */
export async function verifyAndRead<Row extends Result>(
  auth: Pick<SupabaseClient['auth'], 'getSession' | 'getUser'>,
  query: (userId: string) => PromiseLike<Row>,
): Promise<{ user: User | null; error: unknown; read: () => Promise<Row> }> {
  const { data } = await auth.getSession();
  const expected = tokenUserId(data.session?.access_token);
  const early = expected ? Promise.resolve(query(expected)).catch(() => null) : null;
  const { data: verified, error } = await auth.getUser();
  const { user } = verified;
  return {
    user,
    error,
    read: async () => {
      if (!user) throw new Error('Oturum doğrulanmadan kayıt okunamaz.');
      const found = expected === user.id ? await early : null;
      return found && !found.error ? found : query(user.id);
    },
  };
}
