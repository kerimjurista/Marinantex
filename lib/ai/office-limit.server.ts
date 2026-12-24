import { checkDistributedRateLimit } from '@/lib/security/rate-limit';

/** Dilekçe ve görev yardımcıları Noblerai ile aynı ücretsiz model hakkını kullanır; tek kişi hakkın tamamını tüketemesin. */
export async function allowOfficeAi(userId: string): Promise<boolean> {
  return (await checkDistributedRateLimit({ key: 'office-ai:' + userId, limit: 20, windowMs: 60 * 60 * 1000 })).allowed;
}
