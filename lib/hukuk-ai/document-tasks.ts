// Onaylanan belge için hazır işlemler. Soru metni sabittir; sunucu işlemi bu metinden tanır,
// böylece "Yeniden oluştur" ve sohbet geçmişi de aynı kurallarla çalışır.
export const documentTasks = [
  { id: 'summary', label: 'Özetle', question: 'Bu belgeyi özetle.', mode: 'Belge özetle', title: 'Belge özeti' },
  { id: 'chronology', label: 'Kronoloji çıkar', question: 'Bu belgeden kronoloji çıkar.', mode: 'Önemli tarihleri çıkar', title: 'Kronoloji' },
  { id: 'parties', label: 'Tarafları ve talepleri listele', question: 'Bu belgedeki tarafları ve talepleri listele.', mode: 'Tarafların yükümlülüklerini çıkar', title: 'Taraflar ve talepler' },
  { id: 'objection', label: 'İtiraz dilekçesi yaz', question: 'Bu belgeye karşı itiraz dilekçesi yaz.', mode: 'Dilekçe hazırla', title: 'İtiraz dilekçesi taslağı' },
  { id: 'response', label: 'Cevap dilekçesi yaz', question: 'Bu belgeye karşı cevap dilekçesi yaz.', mode: 'Dilekçe hazırla', title: 'Cevap dilekçesi taslağı' },
  { id: 'risk', label: 'Riskleri işaretle', question: 'Bu belgedeki riskleri işaretle.', mode: 'Hukuki riskleri değerlendir', title: 'Risk incelemesi' },
  { id: 'evidence', label: 'Eksik delilleri listele', question: 'Bu belgeye göre eksik delilleri listele.', mode: 'Belge hakkında soru sor', title: 'Eksik delil listesi' },
] as const;
export type DocumentTask = (typeof documentTasks)[number]['id'];

const lower = (text: string) => text.toLocaleLowerCase('tr-TR').trim();
/** Hazır işlem veya belgeye karşı yazılan itiraz/cevap dilekçesi isteği. */
export function documentTask(question: string): DocumentTask | null {
  const text = lower(question);
  const fixed = documentTasks.find((task) => lower(task.question) === text);
  if (fixed) return fixed.id;
  if (/itiraz dilekçesi(?: taslağı)? (?:hazırla|yaz|oluştur)/u.test(text)) return 'objection';
  if (/cevap dilekçesi(?: taslağı)? (?:hazırla|yaz|oluştur)/u.test(text)) return 'response';
  return null;
}
