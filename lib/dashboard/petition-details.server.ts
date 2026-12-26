import type { SupabaseClient } from '@supabase/supabase-js';
import { EMPTY_PETITION_DETAILS, readPetitionDetails, type PetitionDetails } from './petition-details';

/** Kayıt okunamazsa null döner; form o zaman bu alanları göstermez, dolu bilginin üzerine boş yazılmaz. */
export async function loadPetitionDetails(admin: SupabaseClient, caseId: string): Promise<PetitionDetails | null> {
  const result = await admin.from('case_petition_details').select('details').eq('case_id', caseId).maybeSingle();
  if (result.error) return null;
  return result.data ? readPetitionDetails(result.data.details) : EMPTY_PETITION_DETAILS;
}

export async function savePetitionDetails(admin: SupabaseClient, caseId: string, userId: string, details: PetitionDetails): Promise<boolean> {
  const { error } = await admin
    .from('case_petition_details')
    .upsert({ case_id: caseId, details, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'case_id' });
  return !error;
}
