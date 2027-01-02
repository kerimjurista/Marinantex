import type { Lang } from './words';

/** Bildirim nedenleri; yönetici ekranında Türkçesi görünür. */
export const REASONS = {
  hak: { tr: 'Kişisel verim veya kişilik hakkım ihlal ediliyor', en: 'It violates my personal data or personal rights' },
  kimlik: { tr: 'Site, adı geçen avukata ait değil', en: 'The site does not belong to the named attorney' },
  yanlis: { tr: 'Yanıltıcı veya hukuka aykırı içerik var', en: 'It has misleading or unlawful content' },
  diger: { tr: 'Diğer', en: 'Other' },
} satisfies Record<string, Record<Lang, string>>;
export type Reason = keyof typeof REASONS;
export const MAX_REPORT = 2000;
/** Kapanan bildirim, sonradan sorulabileceği için bu kadar gün saklanır. */
export const REPORT_DAYS = 365;
export type SiteReport = { id: string; owner: string; address: string; reason: Reason; message: string; email: string | null; created_at: string };
export type ReportError = 'message' | 'email' | 'reason' | 'often';
