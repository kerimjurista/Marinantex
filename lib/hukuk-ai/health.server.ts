import type { SupabaseClient } from '@supabase/supabase-js';
import type { Health } from './providers';

/** Sağlayıcı durumunu yazar; kota dolduğunda sonraki istekler beklemeden sıradaki modele gider. */
export const saveHealth = (db: SupabaseClient, updates: Health[]) =>
  Promise.all(updates.map(({ provider, cooldown, reason, remaining, last_ok }) =>
    db.from('hai_health').update({ cooldown, reason, remaining, last_ok, updated_at: new Date().toISOString() }).eq('provider', provider)));
