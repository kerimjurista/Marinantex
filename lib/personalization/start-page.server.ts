import { createAdminClient } from '@/utils/supabase/admin';
import { readPersonalization } from './settings';

/** Girişte açılacak sayfa. Okunamazsa giriş gecikmez, genel bakış açılır. */
export async function startPage(userId: string): Promise<string> {
  try {
    const { data } = await createAdminClient()
      .from('user_personalization')
      .select('settings')
      .eq('owner', userId)
      .abortSignal(AbortSignal.timeout(2000))
      .maybeSingle();
    return readPersonalization(data?.settings).startPage;
  } catch {
    return '/dashboard';
  }
}
