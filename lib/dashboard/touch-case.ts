import type { createAdminClient } from '@/utils/supabase/admin';

/**
 * Dosyaya not, belge, görev veya duruşma eklenince "Son güncelleme" ilerler; yoksa üstünde
 * çalışılan dosya "10 günden uzun süredir güncellenmeyen" listesinde kalır.
 * Asıl kayıt yapılmıştır; tarih yazılamazsa işlem başarısız sayılmaz.
 */
export async function touchCases(admin: ReturnType<typeof createAdminClient>, caseIds: string[]) {
  try {
    const result = await admin.from('cases').update({ updated_at: new Date().toISOString() }).in('id', caseIds);
    if (result.error) console.error('case_touch_failed', result.error.code);
  } catch {
    console.error('case_touch_failed');
  }
}
