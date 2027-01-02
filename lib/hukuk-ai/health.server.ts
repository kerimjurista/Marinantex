import type { SupabaseClient } from '@supabase/supabase-js';
import type { Health } from './providers';

/** Sağlayıcı durumunu yazar; kota dolduğunda sonraki istekler beklemeden sıradaki modele gider. */
export const saveHealth = (db: SupabaseClient, updates: Health[]) =>
  // Aynı model bir soruda birden çok kez denenebilir; eşzamanlı yazımlar karışmasın diye yalnız son durumu yazılır.
  Promise.all([...new Map(updates.map((item) => [item.provider, item])).values()].map(({ provider, cooldown, reason, remaining, last_ok }) =>
    db.from('hai_health').update({ cooldown, reason, remaining, last_ok, updated_at: new Date().toISOString() }).eq('provider', provider)));
